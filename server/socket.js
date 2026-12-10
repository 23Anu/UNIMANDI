import { Server } from "socket.io";
import { chatRepo, listingRepo, userRepo, dealRepo, safetyRepo } from "./repositories/index.js";
import { getCorsOrigins } from "./config/env.js";
import { AUTH_COOKIE_NAME, parseCookies, verifyJwtToken } from "./middleware/auth.js";
import { validateChatMessageText } from "./utils/textFilter.js";
import { sendPushToUser } from "./services/pushService.js";
import { sanitizeChatForBroadcast } from "./utils/dealPass.js";

let io = null;

// Per-user sliding-window WebSocket rate limiter (prevents bypassing HTTP limiters)
const socketWindows = new Map();
const allowSocketAction = (userId, action, limit, windowMs) => {
  const key = `${userId}:${action}`;
  const now = Date.now();
  const prev = (socketWindows.get(key) || []).filter((ts) => now - ts < windowMs);
  if (prev.length >= limit) {
    socketWindows.set(key, prev);
    return false;
  }
  prev.push(now);
  socketWindows.set(key, prev);
  return true;
};

const extractSocketToken = (socket) => {
  const authToken = socket.handshake.auth?.token;
  if (authToken && typeof authToken === "string") {
    return authToken.replace(/^Bearer\s+/i, "").trim();
  }
  const authHeader = socket.handshake.headers?.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(socket.handshake.headers?.cookie);
  if (cookies[AUTH_COOKIE_NAME]) {
    return cookies[AUTH_COOKIE_NAME];
  }
  return null;
};

const isParticipant = (chat, userId) =>
  Boolean(chat && (chat.buyerId === userId || chat.sellerId === userId));

export const initSocket = (httpServer) => {
  const allowedOrigins = getCorsOrigins();

  io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error("CORS origin not allowed"));
      },
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
      credentials: true,
    },
    pingTimeout: 60000,
  });

  // Authenticate every socket connection via JWT (cookie or handshake auth token)
  io.use(async (socket, next) => {
    const token = extractSocketToken(socket);
    if (!token) {
      return next(new Error("UNAUTHORIZED: Missing authentication token"));
    }
    try {
      const authUser = await verifyJwtToken(token);
      if (!authUser.exists) {
        return next(new Error("UNAUTHORIZED: Account not found"));
      }
      if (authUser.isVersionRevoked) {
        return next(new Error("UNAUTHORIZED: Session revoked"));
      }
      if (authUser.isBanned) {
        return next(new Error("FORBIDDEN: Account suspended"));
      }
      socket.user = { id: authUser.id, email: authUser.email, role: authUser.role };
      return next();
    } catch {
      return next(new Error("UNAUTHORIZED: Invalid or expired token"));
    }
  });

  io.on("connection", (socket) => {
    const authedUserId = socket.user.id;
    socket.userId = authedUserId;
    socket.join(`user_${authedUserId}`);

    socket.on("register_user", () => {
      socket.join(`user_${authedUserId}`);
    });

    socket.on("join_chat", async (chatId, ack) => {
      try {
        const chat = await chatRepo.findById(chatId);
        if (!chat || !isParticipant(chat, authedUserId)) {
          const errPayload = {
            code: "FORBIDDEN",
            message: "You are not authorized to join this chat room.",
          };
          socket.emit("error", errPayload);
          if (typeof ack === "function") ack({ ok: false, error: errPayload });
          return;
        }
        socket.join(`chat_${chat.id}`);
        if (typeof ack === "function") ack({ ok: true, chatId: chat.id });
      } catch {
        if (typeof ack === "function") {
          ack({ ok: false, error: { code: "INTERNAL_ERROR", message: "Failed to join chat." } });
        }
      }
    });

    socket.on("leave_chat", (chatId) => {
      if (chatId) {
        socket.leave(`chat_${chatId}`);
      }
    });

    // Real-time Message Send: validate -> persist FIRST -> emit
    socket.on(
      "send_message",
      async ({ id, clientId = null, chatId, text, type = "text", offerAmount = null }, ack) => {
        try {
          if (!allowSocketAction(authedUserId, "msg", 30, 60_000)) {
            const errPayload = {
              code: "RATE_LIMITED",
              message: "You are sending messages too fast. Please slow down.",
            };
            socket.emit("error", errPayload);
            if (typeof ack === "function") ack({ ok: false, error: errPayload });
            return;
          }

          const filterCheck = validateChatMessageText(text);
          if (!filterCheck.allowed) {
            const errPayload = { code: "MESSAGE_BLOCKED", message: filterCheck.reason };
            socket.emit("error", errPayload);
            if (typeof ack === "function") ack({ ok: false, error: errPayload });
            return;
          }

          if (!chatId) return;

          const senderId = authedUserId;
          const chat = await chatRepo.findById(chatId);
          if (!chat || !isParticipant(chat, senderId)) {
            const errPayload = { code: "FORBIDDEN", message: "Not authorized in this chat." };
            socket.emit("error", errPayload);
            if (typeof ack === "function") ack({ ok: false, error: errPayload });
            return;
          }

          const recipientId = chat.buyerId === senderId ? chat.sellerId : chat.buyerId;
          if (await safetyRepo.isBlockedBetween(senderId, recipientId)) {
            const errPayload = {
              code: "USER_BLOCKED",
              message: "Messaging is disabled because one of you has blocked the other.",
            };
            socket.emit("error", errPayload);
            if (typeof ack === "function") ack({ ok: false, error: errPayload });
            return;
          }
          const isRecipientOnline = io.sockets.adapter.rooms.has(`user_${recipientId}`);

          const result = await chatRepo.appendMessage(chat.id, {
            id,
            clientId: clientId || id || null,
            senderId,
            text,
            type: type === "offer" || type === "text" ? type : "text",
            offerAmount: offerAmount !== null ? Number(offerAmount) : null,
            status: isRecipientOnline ? "delivered" : "sent",
          });

          if (!result) return;
          if (typeof ack === "function") ack({ ok: true, message: result.message });
          if (result.deduplicated) return;

          io.to(`chat_${chat.id}`).emit("new_message", {
            chatId: chat.id,
            message: result.message,
            updatedAt: result.chat?.updatedAt || result.message.timestamp,
          });

          const [sender, listing] = await Promise.all([
            userRepo.findById(senderId),
            listingRepo.findById(chat.listingId),
          ]);

          io.to(`user_${recipientId}`).emit("chat_notification", {
            chatId: chat.id,
            senderId,
            senderName: sender?.name || "Campus Peer",
            senderAvatar: sender?.avatar,
            listingTitle: listing?.title || "Item Discussion",
            text: result.message.text,
            timestamp: result.message.timestamp,
          });

          void sendPushToUser(recipientId, {
            title: `💬 ${sender?.name || "Campus Peer"}`,
            body: result.message.text,
            chatId: chat.id,
          });
        } catch (err) {
          console.error("Socket send_message error:", err);
          if (typeof ack === "function") {
            ack({ ok: false, error: { code: "INTERNAL_ERROR", message: "Failed to send message." } });
          }
        }
      }
    );

    socket.on("mark_read", async ({ chatId }) => {
      try {
        const chat = await chatRepo.findById(chatId);
        if (!chat || !isParticipant(chat, authedUserId)) return;
        const result = await chatRepo.markMessagesRead(chat.id, authedUserId);
        if (result && result.updatedCount > 0) {
          io.to(`chat_${chat.id}`).emit("messages_read", {
            chatId: chat.id,
            readerId: authedUserId,
            readAt: result.readAt,
          });
        }
      } catch (err) {
        console.error("Socket mark_read error:", err);
      }
    });

    // Real-time "Make an Offer" — server offer rules enforced in chatRepo.createOffer
    socket.on("send_offer", async ({ chatId, amount, note = "", isFinalPrice = false }) => {
      try {
        if (!allowSocketAction(authedUserId, "offer", 20, 15 * 60_000)) {
          socket.emit("error", {
            code: "RATE_LIMITED",
            message: "Too many offer actions. Please wait before sending another offer.",
          });
          return;
        }

        const numAmount = Number(amount);
        if (!Number.isFinite(numAmount) || numAmount < 1 || numAmount > 500000) {
          socket.emit("error", {
            code: "INVALID_OFFER_AMOUNT",
            message: "Offer amount must be between ₹1 and ₹5,00,000.",
          });
          return;
        }

        const offeredBy = authedUserId;
        const chat = await chatRepo.findById(chatId);
        if (!chat || !isParticipant(chat, offeredBy)) {
          socket.emit("error", { code: "FORBIDDEN", message: "Not authorized in this chat." });
          return;
        }
        const peerId = chat.buyerId === offeredBy ? chat.sellerId : chat.buyerId;
        if (await safetyRepo.isBlockedBetween(offeredBy, peerId)) {
          socket.emit("error", {
            code: "USER_BLOCKED",
            message: "Offers are disabled because one of you has blocked the other.",
          });
          return;
        }

        const safeNote = typeof note === "string" ? note.trim().slice(0, 300) : "";
        const result = await chatRepo.createOffer(chat.id, {
          offeredBy,
          amount: Number(amount),
          note: safeNote,
          isFinalPrice,
        });

        const [sender, listing] = await Promise.all([
          userRepo.findById(offeredBy),
          listingRepo.findById(chat.listingId),
        ]);
        const recipientId = chat.buyerId === offeredBy ? chat.sellerId : chat.buyerId;

        io.to(`chat_${chat.id}`).emit("offer_updated", {
          chatId: chat.id,
          activeOffer: result.activeOffer,
          message: result.message,
          chat: sanitizeChatForBroadcast(result.chat),
        });

        io.to(`user_${recipientId}`).emit("offer_notification", {
          chatId: chat.id,
          type: "new_offer",
          senderName: sender?.name || "Campus Peer",
          amount: Number(amount),
          isFinalPrice: !!isFinalPrice,
          listingTitle: listing?.title || "Item",
          timestamp: new Date().toISOString(),
        });

        void sendPushToUser(recipientId, {
          title: `🤝 New Offer: ₹${Number(amount).toLocaleString("en-IN")}`,
          body: `${sender?.name || "Campus Peer"} made an offer on ${listing?.title || "your item"}`,
          chatId: chat.id,
        });
      } catch (err) {
        if (err?.status && err?.code) {
          socket.emit("error", { code: err.code, message: err.message });
          return;
        }
        console.error("Socket send_offer error:", err);
      }
    });

    // Real-time Offer Response — only the counterparty (non-proposer) can accept/decline/counter; 24h expiry enforced
    socket.on("respond_offer", async ({ chatId, action, counterAmount = null, note = "" }) => {
      try {
        const responderId = authedUserId;
        const chat = await chatRepo.findById(chatId);
        if (!chat || !isParticipant(chat, responderId)) {
          socket.emit("error", { code: "FORBIDDEN", message: "Not authorized in this chat." });
          return;
        }

        if (!["accept", "decline", "counter"].includes(action)) return;
        const respondPeerId = chat.buyerId === responderId ? chat.sellerId : chat.buyerId;
        if (await safetyRepo.isBlockedBetween(responderId, respondPeerId)) {
          socket.emit("error", {
            code: "USER_BLOCKED",
            message: "Offers are disabled because one of you has blocked the other.",
          });
          return;
        }
        if (
          action === "counter" &&
          (!Number.isFinite(Number(counterAmount)) ||
            Number(counterAmount) < 1 ||
            Number(counterAmount) > 500000)
        ) {
          socket.emit("error", {
            code: "INVALID_COUNTER_AMOUNT",
            message: "Counter amount must be between ₹1 and ₹5,00,000.",
          });
          return;
        }

        const safeNote = typeof note === "string" ? note.trim().slice(0, 300) : "";
        const [responder, listing] = await Promise.all([
          userRepo.findById(responderId),
          listingRepo.findById(chat.listingId),
        ]);

        const result = await chatRepo.respondOffer(chat.id, {
          responderId,
          responderName: responder?.name || "Seller",
          action,
          counterAmount,
          note: safeNote,
        });

        const recipientId = chat.buyerId === responderId ? chat.sellerId : chat.buyerId;

        io.to(`chat_${chat.id}`).emit("offer_updated", {
          chatId: chat.id,
          activeOffer: result.activeOffer,
          message: result.message,
          chat: sanitizeChatForBroadcast(result.chat),
          finalAmount: result.finalAmount,
        });

        io.to(`user_${recipientId}`).emit("offer_notification", {
          chatId: chat.id,
          type: `offer_${action}`,
          senderName: responder?.name || "Seller",
          amount: action === "counter" ? Number(counterAmount) : result.activeOffer.amount,
          listingTitle: listing?.title || "Item",
          actionText: result.message.text,
          timestamp: new Date().toISOString(),
        });

        void sendPushToUser(recipientId, {
          title: `Offer ${action === "accept" ? "Accepted" : action === "decline" ? "Declined" : "Countered"}`,
          body: result.message.text,
          chatId: chat.id,
        });
      } catch (err) {
        if (err?.status && err?.code) {
          socket.emit("error", { code: err.code, message: err.message });
          return;
        }
        console.error("Socket respond_offer error:", err);
      }
    });

    socket.on("confirm_deal", async ({ chatId, agreedPrice = null }) => {
      try {
        const chat = await chatRepo.findById(chatId);
        if (!chat || !isParticipant(chat, authedUserId)) {
          socket.emit("error", { code: "FORBIDDEN", message: "Not authorized in this chat." });
          return;
        }
        const dealPeerId = chat.buyerId === authedUserId ? chat.sellerId : chat.buyerId;
        if (await safetyRepo.isBlockedBetween(authedUserId, dealPeerId)) {
          socket.emit("error", {
            code: "USER_BLOCKED",
            message: "Deal confirmation is disabled because one of you has blocked the other.",
          });
          return;
        }

        const result = await dealRepo.confirmDeal({
          listingId: chat.listingId,
          chatId: chat.id,
          userId: authedUserId,
          agreedPrice:
            agreedPrice && Number(agreedPrice) > 0 && Number(agreedPrice) <= 500000
              ? Number(agreedPrice)
              : null,
        });

        io.to(`chat_${chat.id}`).emit("deal_status_updated", {
          chatId: chat.id,
          dealConfirmation: result.dealConfirmation,
          isBothConfirmed: result.isBothConfirmed,
          listingStatus: result.listingStatus,
          listing: result.listing,
          finalAmount: result.finalAmount,
        });

        if (result.isBothConfirmed) {
          io.emit("listing_updated", result.listing);
        }
      } catch (err) {
        if (err?.status && err?.code) {
          socket.emit("error", { code: err.code, message: err.message });
          return;
        }
        console.error("Socket confirm_deal error:", err);
      }
    });

    socket.on("typing", async ({ chatId }) => {
      const chat = await chatRepo.findById(chatId);
      if (!chat || !isParticipant(chat, authedUserId)) return;
      const user = await userRepo.findById(authedUserId);
      socket.to(`chat_${chat.id}`).emit("user_typing", {
        chatId: chat.id,
        userId: authedUserId,
        userName: user?.name || "Peer",
      });
    });

    socket.on("stop_typing", async ({ chatId }) => {
      const chat = await chatRepo.findById(chatId);
      if (!chat || !isParticipant(chat, authedUserId)) return;
      socket.to(`chat_${chat.id}`).emit("user_stop_typing", {
        chatId: chat.id,
        userId: authedUserId,
      });
    });

    socket.on("disconnect", () => {});
  });

  return io;
};

export const getIO = () => io;

export const broadcastNewListing = (listing) => {
  if (io) {
    io.emit("new_listing_posted", listing);
  }
};

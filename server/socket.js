import { Server } from "socket.io";
import { chatRepo, listingRepo, userRepo, dealRepo, safetyRepo } from "./repositories/index.js";
import { getCorsOrigins } from "./config/env.js";
import { AUTH_COOKIE_NAME, parseCookies, verifyJwtToken } from "./middleware/auth.js";
import { validateChatMessageText } from "./utils/textFilter.js";
import { sendPushToUser } from "./services/pushService.js";
import { sanitizeChatForBroadcast } from "./utils/dealPass.js";
import { sendMessageSchema, makeOfferSchema, respondOfferSchema } from "./validators/schemas.js";

let io = null;

// Per-user sliding-window WebSocket rate limiter with bounded memory pruning
const socketWindows = new Map();
const MAX_SOCKET_WINDOW_KEYS = 2000;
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

  if (socketWindows.size > MAX_SOCKET_WINDOW_KEYS) {
    for (const [k, timestamps] of socketWindows.entries()) {
      if (timestamps.length === 0 || now - timestamps[timestamps.length - 1] > 15 * 60_000) {
        socketWindows.delete(k);
      }
    }
  }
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
    allowRequest: (req, callback) => {
      const origin = req.headers?.origin;
      const host = req.headers?.host;
      if (origin) {
        const sameHost = host && (origin === `https://${host}` || origin === `http://${host}`);
        if (!allowedOrigins.includes(origin) && !sameHost) {
          return callback("Origin not allowed", false);
        }
        return callback(null, true);
      }

      const cookies = parseCookies(req.headers?.cookie);
      const hasCookieAuth = Boolean(cookies[AUTH_COOKIE_NAME]);
      const hasHeaderAuth = Boolean(req.headers?.authorization);
      if (process.env.NODE_ENV === "production" && hasCookieAuth && !hasHeaderAuth) {
        return callback("Origin required for authenticated WebSocket connection", false);
      }
      return callback(null, true);
    },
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
    socket.on("send_message", async (payload, ack) => {
      try {
        if (!payload || typeof payload !== "object") return;
        const { chatId, id, clientId = null, text, type = "text", offerAmount = null } = payload;
        if (typeof chatId !== "string" || !chatId.trim() || chatId.length > 120) return;

        const parsedMsg = sendMessageSchema.safeParse({
          id,
          clientId,
          text,
          type,
          offerAmount,
        });
        if (!parsedMsg.success) {
          const errPayload = {
            code: "VALIDATION_ERROR",
            message: parsedMsg.error.issues[0]?.message || "Invalid message payload.",
          };
          socket.emit("error", errPayload);
          if (typeof ack === "function") ack({ ok: false, error: errPayload });
          return;
        }

        if (!allowSocketAction(authedUserId, "msg", 30, 60_000)) {
          const errPayload = {
            code: "RATE_LIMITED",
            message: "You are sending messages too fast. Please slow down.",
          };
          socket.emit("error", errPayload);
          if (typeof ack === "function") ack({ ok: false, error: errPayload });
          return;
        }

        const cleanData = parsedMsg.data;
        const filterCheck = validateChatMessageText(cleanData.text);
        if (!filterCheck.allowed) {
          const errPayload = { code: "MESSAGE_BLOCKED", message: filterCheck.reason };
          socket.emit("error", errPayload);
          if (typeof ack === "function") ack({ ok: false, error: errPayload });
          return;
        }

        const senderId = authedUserId;
        const chat = await chatRepo.findById(chatId.trim());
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
          id: cleanData.id,
          clientId: cleanData.clientId || cleanData.id || null,
          senderId,
          text: cleanData.text,
          type: cleanData.type === "offer" || cleanData.type === "text" ? cleanData.type : "text",
          offerAmount: cleanData.offerAmount ?? null,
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
    });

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
    socket.on("send_offer", async (payload) => {
      try {
        if (!payload || typeof payload !== "object") return;
        const { chatId, amount, note = "", isFinalPrice = false } = payload;
        if (typeof chatId !== "string" || !chatId.trim() || chatId.length > 120) return;

        const parsedOffer = makeOfferSchema.safeParse({ amount, note, isFinalPrice });
        if (!parsedOffer.success) {
          socket.emit("error", {
            code: "INVALID_OFFER_AMOUNT",
            message: parsedOffer.error.issues[0]?.message || "Invalid offer payload.",
          });
          return;
        }

        if (!allowSocketAction(authedUserId, "offer", 20, 15 * 60_000)) {
          socket.emit("error", {
            code: "RATE_LIMITED",
            message: "Too many offer actions. Please wait before sending another offer.",
          });
          return;
        }

        const offeredBy = authedUserId;
        const chat = await chatRepo.findById(chatId.trim());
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

        const cleanOffer = parsedOffer.data;
        const result = await chatRepo.createOffer(chat.id, {
          offeredBy,
          amount: cleanOffer.amount,
          note: cleanOffer.note || "",
          isFinalPrice: cleanOffer.isFinalPrice,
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
          amount: cleanOffer.amount,
          isFinalPrice: !!cleanOffer.isFinalPrice,
          listingTitle: listing?.title || "Item",
          timestamp: new Date().toISOString(),
        });

        void sendPushToUser(recipientId, {
          title: `🤝 New Offer: ₹${Number(cleanOffer.amount).toLocaleString("en-IN")}`,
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
    socket.on("respond_offer", async (payload) => {
      try {
        if (!payload || typeof payload !== "object") return;
        const { chatId, action, counterAmount = null, note = "" } = payload;
        if (typeof chatId !== "string" || !chatId.trim() || chatId.length > 120) return;

        const parsedResponse = respondOfferSchema.safeParse({ action, counterAmount, note });
        if (!parsedResponse.success) {
          socket.emit("error", {
            code: "INVALID_COUNTER_AMOUNT",
            message: parsedResponse.error.issues[0]?.message || "Invalid offer response.",
          });
          return;
        }

        const responderId = authedUserId;
        const chat = await chatRepo.findById(chatId.trim());
        if (!chat || !isParticipant(chat, responderId)) {
          socket.emit("error", { code: "FORBIDDEN", message: "Not authorized in this chat." });
          return;
        }

        const respondPeerId = chat.buyerId === responderId ? chat.sellerId : chat.buyerId;
        if (await safetyRepo.isBlockedBetween(responderId, respondPeerId)) {
          socket.emit("error", {
            code: "USER_BLOCKED",
            message: "Offers are disabled because one of you has blocked the other.",
          });
          return;
        }

        const cleanResp = parsedResponse.data;
        const [responder, listing] = await Promise.all([
          userRepo.findById(responderId),
          listingRepo.findById(chat.listingId),
        ]);

        const result = await chatRepo.respondOffer(chat.id, {
          responderId,
          responderName: responder?.name || "Seller",
          action: cleanResp.action,
          counterAmount: cleanResp.counterAmount ?? null,
          note: cleanResp.note || "",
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
          type: `offer_${cleanResp.action}`,
          senderName: responder?.name || "Seller",
          amount:
            cleanResp.action === "counter"
              ? Number(cleanResp.counterAmount)
              : result.activeOffer.amount,
          listingTitle: listing?.title || "Item",
          actionText: result.message.text,
          timestamp: new Date().toISOString(),
        });

        void sendPushToUser(recipientId, {
          title: `Offer ${cleanResp.action === "accept" ? "Accepted" : cleanResp.action === "decline" ? "Declined" : "Countered"}`,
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

    socket.on("confirm_deal", async (payload) => {
      try {
        if (!payload || typeof payload !== "object") return;
        const { chatId } = payload;
        if (typeof chatId !== "string" || !chatId.trim() || chatId.length > 120) return;

        const chat = await chatRepo.findById(chatId.trim());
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
          agreedPrice: null,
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

    socket.on("typing", async (payload) => {
      try {
        const chatId = payload?.chatId;
        if (typeof chatId !== "string" || !chatId.trim()) return;
        if (!allowSocketAction(authedUserId, "typing", 20, 10_000)) return;
        const chat = await chatRepo.findById(chatId.trim());
        if (!chat || !isParticipant(chat, authedUserId)) return;
        if (!socket.userName) {
          const user = await userRepo.findById(authedUserId);
          socket.userName = user?.name || "Peer";
        }
        socket.to(`chat_${chat.id}`).emit("user_typing", {
          chatId: chat.id,
          userId: authedUserId,
          userName: socket.userName,
        });
      } catch {
        /* ignore typing error */
      }
    });

    socket.on("stop_typing", async (payload) => {
      try {
        const chatId = payload?.chatId;
        if (typeof chatId !== "string" || !chatId.trim()) return;
        if (!allowSocketAction(authedUserId, "stop_typing", 20, 10_000)) return;
        const chat = await chatRepo.findById(chatId.trim());
        if (!chat || !isParticipant(chat, authedUserId)) return;
        socket.to(`chat_${chat.id}`).emit("user_stop_typing", {
          chatId: chat.id,
          userId: authedUserId,
        });
      } catch {
        /* ignore stop_typing error */
      }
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

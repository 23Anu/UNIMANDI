import { Server } from "socket.io";
import { chatRepo, listingRepo, userRepo, dealRepo } from "./repositories/index.js";
import { getCorsOrigins } from "./config/env.js";
import { AUTH_COOKIE_NAME, parseCookies, verifyJwtToken } from "./middleware/auth.js";

let io = null;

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

    socket.on("send_message", async ({ id, chatId, text, type = "text", offerAmount = null }) => {
      try {
        if (!chatId || typeof text !== "string" || !text.trim() || text.trim().length > 2000) {
          return;
        }

        const senderId = authedUserId;
        const chat = await chatRepo.findById(chatId);
        if (!chat || !isParticipant(chat, senderId)) {
          socket.emit("error", { code: "FORBIDDEN", message: "Not authorized in this chat." });
          return;
        }

        const result = await chatRepo.appendMessage(chat.id, {
          id,
          senderId,
          text,
          type: type === "offer" || type === "text" ? type : "text",
          offerAmount: offerAmount !== null ? Number(offerAmount) : null,
        });

        if (!result || result.deduplicated) return;

        io.to(`chat_${chat.id}`).emit("new_message", {
          chatId: chat.id,
          message: result.message,
          chat: result.chat,
        });

        const recipientId = chat.buyerId === senderId ? chat.sellerId : chat.buyerId;
        const [sender, listing] = await Promise.all([
          userRepo.findById(senderId),
          listingRepo.findById(chat.listingId),
        ]);

        io.to(`user_${recipientId}`).emit("chat_notification", {
          chatId: chat.id,
          senderName: sender?.name || "Campus Peer",
          senderAvatar: sender?.avatar,
          listingTitle: listing?.title || "Item Discussion",
          text: result.message.text,
          timestamp: result.message.timestamp,
        });
      } catch (err) {
        console.error("Socket send_message error:", err);
      }
    });

    socket.on("send_offer", async ({ chatId, amount, note = "", isFinalPrice = false }) => {
      try {
        const offeredBy = authedUserId;
        const chat = await chatRepo.findById(chatId);
        if (!chat || !isParticipant(chat, offeredBy)) {
          socket.emit("error", { code: "FORBIDDEN", message: "Not authorized in this chat." });
          return;
        }

        const numAmount = Number(amount);
        if (!Number.isFinite(numAmount) || numAmount <= 0 || numAmount > 500000) {
          socket.emit("error", { code: "VALIDATION_ERROR", message: "Invalid offer amount." });
          return;
        }

        const listing = await listingRepo.findById(chat.listingId);
        if (listing && (listing.status === "Sold" || listing.status === "Rented Out")) {
          socket.emit("error", { code: "LISTING_CLOSED", message: "Listing is already closed." });
          return;
        }

        const safeNote = typeof note === "string" ? note.trim().slice(0, 300) : "";
        const result = await chatRepo.createOffer(chat.id, {
          offeredBy,
          amount: numAmount,
          note: safeNote,
          isFinalPrice,
        });

        const sender = await userRepo.findById(offeredBy);
        const recipientId = chat.buyerId === offeredBy ? chat.sellerId : chat.buyerId;

        io.to(`chat_${chat.id}`).emit("offer_updated", {
          chatId: chat.id,
          activeOffer: result.activeOffer,
          message: result.message,
          chat: result.chat,
        });

        io.to(`user_${recipientId}`).emit("offer_notification", {
          chatId: chat.id,
          type: "new_offer",
          senderName: sender?.name || "Campus Peer",
          amount: numAmount,
          isFinalPrice: !!isFinalPrice,
          listingTitle: listing?.title || "Item",
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        console.error("Socket send_offer error:", err);
      }
    });

    socket.on("respond_offer", async ({ chatId, action, counterAmount = null, note = "" }) => {
      try {
        const responderId = authedUserId;
        const chat = await chatRepo.findById(chatId);
        if (!chat || !chat.activeOffer || !isParticipant(chat, responderId)) {
          socket.emit("error", { code: "FORBIDDEN", message: "Not authorized in this chat." });
          return;
        }

        if (chat.activeOffer.status !== "pending" || chat.activeOffer.offeredBy === responderId) {
          socket.emit("error", { code: "FORBIDDEN", message: "Cannot respond to this offer." });
          return;
        }

        if (!["accept", "decline", "counter"].includes(action)) {
          return;
        }

        if (action === "counter") {
          const numCounter = Number(counterAmount);
          if (!Number.isFinite(numCounter) || numCounter <= 0 || numCounter > 500000) {
            socket.emit("error", { code: "VALIDATION_ERROR", message: "Invalid counter amount." });
            return;
          }
        }

        const safeNote = typeof note === "string" ? note.trim().slice(0, 300) : "";
        const [responder, listing] = await Promise.all([
          userRepo.findById(responderId),
          listingRepo.findById(chat.listingId),
        ]);

        const result = await chatRepo.respondOffer(chat.id, {
          responderId,
          responderName: responder?.name || "Peer",
          action,
          counterAmount,
          note: safeNote,
        });

        const recipientId = chat.buyerId === responderId ? chat.sellerId : chat.buyerId;

        io.to(`chat_${chat.id}`).emit("offer_updated", {
          chatId: chat.id,
          activeOffer: result.activeOffer,
          message: result.message,
          chat: result.chat,
          finalAmount: result.finalAmount,
        });

        io.to(`user_${recipientId}`).emit("offer_notification", {
          chatId: chat.id,
          type: `offer_${action}`,
          senderName: responder?.name || "Campus Peer",
          amount: action === "counter" ? Number(counterAmount) : result.activeOffer.amount,
          listingTitle: listing?.title || "Item",
          actionText: result.message.text,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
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

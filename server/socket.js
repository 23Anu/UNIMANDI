import { Server } from "socket.io";
import { chats, listings, users, saveDB } from "./data/store.js";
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
  io.use((socket, next) => {
    const token = extractSocketToken(socket);
    if (!token) {
      return next(new Error("UNAUTHORIZED: Missing authentication token"));
    }
    try {
      const authUser = verifyJwtToken(token);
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

    // Legacy register_user event: never allow joining another user's notification room
    socket.on("register_user", () => {
      socket.join(`user_${authedUserId}`);
    });

    // Join specific chat room — verified against chat participants
    socket.on("join_chat", (chatId, ack) => {
      const chat = chats.find((c) => c.id === chatId);
      if (!chat || !isParticipant(chat, authedUserId)) {
        const errPayload = {
          code: "FORBIDDEN",
          message: "You are not authorized to join this chat room.",
        };
        socket.emit("error", errPayload);
        if (typeof ack === "function") ack({ ok: false, error: errPayload });
        return;
      }
      socket.join(`chat_${chatId}`);
      if (typeof ack === "function") ack({ ok: true, chatId });
    });

    // Leave chat room
    socket.on("leave_chat", (chatId) => {
      if (chatId) {
        socket.leave(`chat_${chatId}`);
      }
    });

    // Real-time Message Send — senderId always derived from socket.user.id
    socket.on("send_message", ({ id, chatId, text, type = "text", offerAmount = null }) => {
      try {
        if (!chatId || typeof text !== "string" || !text.trim() || text.trim().length > 2000) {
          return;
        }

        const senderId = authedUserId;
        const chat = chats.find((c) => c.id === chatId);
        if (!chat || !isParticipant(chat, senderId)) {
          socket.emit("error", { code: "FORBIDDEN", message: "Not authorized in this chat." });
          return;
        }

        const cleanText = text.trim();
        const msgId = id || `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

        const isDuplicate = chat.messages.some(
          (m) =>
            m.id === msgId ||
            (m.senderId === senderId &&
              m.text === cleanText &&
              Math.abs(new Date(m.timestamp).getTime() - Date.now()) < 3000)
        );

        if (isDuplicate) return;

        const newMessage = {
          id: msgId,
          senderId,
          text: cleanText,
          type: type === "offer" || type === "text" ? type : "text",
          offerAmount: offerAmount !== null ? Number(offerAmount) : null,
          timestamp: new Date().toISOString(),
        };

        chat.messages.push(newMessage);
        chat.updatedAt = new Date().toISOString();
        saveDB();

        io.to(`chat_${chatId}`).emit("new_message", {
          chatId,
          message: newMessage,
          chat,
        });

        const recipientId = chat.buyerId === senderId ? chat.sellerId : chat.buyerId;
        const sender = users.find((u) => u.id === senderId);
        const listing = listings.find((l) => l.id === chat.listingId);

        io.to(`user_${recipientId}`).emit("chat_notification", {
          chatId,
          senderName: sender?.name || "Campus Peer",
          senderAvatar: sender?.avatar,
          listingTitle: listing?.title || "Item Discussion",
          text: newMessage.text,
          timestamp: newMessage.timestamp,
        });
      } catch (err) {
        console.error("Socket send_message error:", err);
      }
    });

    // Real-time "Make an Offer" — offeredBy derived from socket.user.id
    socket.on("send_offer", ({ chatId, amount, note = "", isFinalPrice = false }) => {
      try {
        const offeredBy = authedUserId;
        const chat = chats.find((c) => c.id === chatId);
        if (!chat || !isParticipant(chat, offeredBy)) {
          socket.emit("error", { code: "FORBIDDEN", message: "Not authorized in this chat." });
          return;
        }

        const numAmount = Number(amount);
        if (!Number.isFinite(numAmount) || numAmount <= 0 || numAmount > 500000) {
          socket.emit("error", { code: "VALIDATION_ERROR", message: "Invalid offer amount." });
          return;
        }

        const listing = listings.find((l) => l.id === chat.listingId);
        if (listing && (listing.status === "Sold" || listing.status === "Rented Out")) {
          socket.emit("error", { code: "LISTING_CLOSED", message: "Listing is already closed." });
          return;
        }

        const safeNote = typeof note === "string" ? note.trim().slice(0, 300) : "";
        const sender = users.find((u) => u.id === offeredBy);
        const recipientId = chat.buyerId === offeredBy ? chat.sellerId : chat.buyerId;

        chat.activeOffer = {
          amount: numAmount,
          offeredBy,
          status: "pending",
          counterAmount: null,
          isFinalPrice: !!isFinalPrice,
          note: safeNote,
        };

        const offerMsgText = safeNote
          ? `🤝 ${isFinalPrice ? "Set Final Deal Price" : "Proposed Offer"}: ₹${numAmount.toLocaleString("en-IN")} ("${safeNote}")`
          : `🤝 ${isFinalPrice ? "Set Final Deal Price" : "Proposed Offer"}: ₹${numAmount.toLocaleString("en-IN")}`;

        const offerMessage = {
          id: `msg_offer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          senderId: offeredBy,
          type: "offer",
          offerAmount: numAmount,
          isFinalPrice: !!isFinalPrice,
          note: safeNote,
          text: offerMsgText,
          timestamp: new Date().toISOString(),
        };

        chat.messages.push(offerMessage);
        chat.updatedAt = new Date().toISOString();
        saveDB();

        io.to(`chat_${chatId}`).emit("offer_updated", {
          chatId,
          activeOffer: chat.activeOffer,
          message: offerMessage,
          chat,
        });

        io.to(`user_${recipientId}`).emit("offer_notification", {
          chatId,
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

    // Real-time Offer Response — responderId derived from socket.user.id
    socket.on("respond_offer", ({ chatId, action, counterAmount = null, note = "" }) => {
      try {
        const responderId = authedUserId;
        const chat = chats.find((c) => c.id === chatId);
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

        const safeNote = typeof note === "string" ? note.trim().slice(0, 300) : "";
        const responder = users.find((u) => u.id === responderId);
        const recipientId = chat.buyerId === responderId ? chat.sellerId : chat.buyerId;
        const listing = listings.find((l) => l.id === chat.listingId);

        let systemMsgText = "";

        if (action === "accept") {
          chat.activeOffer.status = "accepted";
          chat.finalAmount = chat.activeOffer.amount;
          systemMsgText = `🎉 Final Price Agreed: ₹${chat.activeOffer.amount.toLocaleString("en-IN")} accepted by ${responder?.name || "Peer"}! Both parties can now Lock Deal.`;
        } else if (action === "decline") {
          chat.activeOffer.status = "declined";
          systemMsgText = `❌ Offer of ₹${chat.activeOffer.amount.toLocaleString("en-IN")} was declined.`;
        } else if (action === "counter") {
          const numCounter = Number(counterAmount);
          if (!Number.isFinite(numCounter) || numCounter <= 0 || numCounter > 500000) {
            socket.emit("error", { code: "VALIDATION_ERROR", message: "Invalid counter amount." });
            return;
          }
          chat.activeOffer.status = "pending";
          chat.activeOffer.amount = numCounter;
          chat.activeOffer.counterAmount = numCounter;
          chat.activeOffer.offeredBy = responderId;
          chat.activeOffer.note = safeNote;
          systemMsgText = `🔄 Counter-offer proposed: ₹${numCounter.toLocaleString("en-IN")} by ${responder?.name || "Peer"}${safeNote ? ` ("${safeNote}")` : ""}.`;
        }

        const responseMsg = {
          id: `msg_sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          senderId: "system",
          type: "system",
          text: systemMsgText,
          timestamp: new Date().toISOString(),
        };

        chat.messages.push(responseMsg);
        chat.updatedAt = new Date().toISOString();
        saveDB();

        io.to(`chat_${chatId}`).emit("offer_updated", {
          chatId,
          activeOffer: chat.activeOffer,
          message: responseMsg,
          chat,
          finalAmount: chat.finalAmount,
        });

        io.to(`user_${recipientId}`).emit("offer_notification", {
          chatId,
          type: `offer_${action}`,
          senderName: responder?.name || "Campus Peer",
          amount: action === "counter" ? Number(counterAmount) : chat.activeOffer.amount,
          listingTitle: listing?.title || "Item",
          actionText: systemMsgText,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        console.error("Socket respond_offer error:", err);
      }
    });

    // Real-time Two-Sided Deal Confirmation — userId derived from socket.user.id
    socket.on("confirm_deal", ({ chatId, agreedPrice = null }) => {
      try {
        const userId = authedUserId;
        const chat = chats.find((c) => c.id === chatId);
        if (!chat || !isParticipant(chat, userId)) {
          socket.emit("error", { code: "FORBIDDEN", message: "Not authorized in this chat." });
          return;
        }

        const listing = listings.find((l) => l.id === chat.listingId);
        if (!listing) return;

        if (chat.dealConfirmation?.buyerConfirmed && chat.dealConfirmation?.sellerConfirmed) {
          return;
        }
        if (listing.status === "Sold" || listing.status === "Rented Out") {
          return;
        }

        if (agreedPrice && Number(agreedPrice) > 0 && Number(agreedPrice) <= 500000) {
          chat.finalAmount = Number(agreedPrice);
        } else if (!chat.finalAmount && chat.activeOffer?.amount) {
          chat.finalAmount = chat.activeOffer.amount;
        } else if (!chat.finalAmount) {
          chat.finalAmount = listing.price;
        }

        if (!chat.dealConfirmation) {
          chat.dealConfirmation = {
            buyerConfirmed: false,
            sellerConfirmed: false,
            completedAt: null,
          };
        }

        if (chat.buyerId === userId) {
          chat.dealConfirmation.buyerConfirmed = true;
        } else if (chat.sellerId === userId) {
          chat.dealConfirmation.sellerConfirmed = true;
        }

        const isBothConfirmed =
          chat.dealConfirmation.buyerConfirmed && chat.dealConfirmation.sellerConfirmed;

        if (isBothConfirmed) {
          chat.dealConfirmation.completedAt = new Date().toISOString();
          listing.status = listing.type === "Rent" ? "Rented Out" : "Sold";

          const buyer = users.find((u) => u.id === chat.buyerId);
          const seller = users.find((u) => u.id === chat.sellerId);
          if (buyer) buyer.dealsCount = (buyer.dealsCount || 0) + 1;
          if (seller) seller.dealsCount = (seller.dealsCount || 0) + 1;

          const dealPriceFormatted = chat.finalAmount
            ? `₹${chat.finalAmount.toLocaleString("en-IN")}`
            : `₹${listing.price.toLocaleString("en-IN")}`;
          const sysMsg = {
            id: `msg_sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            senderId: "system",
            type: "system",
            text: `🎉 Deal Sealed at ${dealPriceFormatted}! Both parties verified the handoff. You can now view your digital deal receipt and leave campus ratings.`,
            timestamp: new Date().toISOString(),
          };
          chat.messages.push(sysMsg);
        } else {
          const confirmerName = users.find((u) => u.id === userId)?.name || "One party";
          const dealPriceFormatted = chat.finalAmount
            ? ` at ₹${chat.finalAmount.toLocaleString("en-IN")}`
            : "";
          const sysMsg = {
            id: `msg_sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            senderId: "system",
            type: "system",
            text: `⏳ ${confirmerName} confirmed & locked the deal${dealPriceFormatted}. Awaiting confirmation from the other party to seal the deal!`,
            timestamp: new Date().toISOString(),
          };
          chat.messages.push(sysMsg);
        }

        chat.updatedAt = new Date().toISOString();
        saveDB();

        io.to(`chat_${chatId}`).emit("deal_status_updated", {
          chatId,
          dealConfirmation: chat.dealConfirmation,
          isBothConfirmed,
          listingStatus: listing.status,
          listing,
          finalAmount: chat.finalAmount,
        });

        if (isBothConfirmed) {
          io.emit("listing_updated", listing);
        }
      } catch (err) {
        console.error("Socket confirm_deal error:", err);
      }
    });

    // Real-time Typing Indicators — verified chat participant, userId from socket.user.id
    socket.on("typing", ({ chatId }) => {
      const chat = chats.find((c) => c.id === chatId);
      if (!chat || !isParticipant(chat, authedUserId)) return;
      const user = users.find((u) => u.id === authedUserId);
      socket.to(`chat_${chatId}`).emit("user_typing", {
        chatId,
        userId: authedUserId,
        userName: user?.name || "Peer",
      });
    });

    socket.on("stop_typing", ({ chatId }) => {
      const chat = chats.find((c) => c.id === chatId);
      if (!chat || !isParticipant(chat, authedUserId)) return;
      socket.to(`chat_${chatId}`).emit("user_stop_typing", {
        chatId,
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

import { chatRepo, listingRepo, userRepo, safetyRepo } from "../repositories/index.js";
import { getIO } from "../socket.js";
import { sendError } from "../utils/errors.js";
import { validateChatMessageText } from "../utils/textFilter.js";
import { sendPushToUser } from "../services/pushService.js";
import { sanitizeDealForUser, sanitizeChatForBroadcast } from "../utils/dealPass.js";

const toPublicChatPeer = (user) =>
  user
    ? {
        id: user.id,
        name: user.name,
        branch: user.branch,
        year: user.year,
        isVerified: Boolean(user.isVerified),
        avatar: user.avatar,
        trustScore: user.trustScore,
      }
    : null;

const isChatParticipant = (chat, userId) =>
  chat.buyerId === userId || chat.sellerId === userId;

export const getChatsForUser = async (req, res) => {
  const enriched = await chatRepo.listForUser(req.user.id);
  return res.json({ chats: enriched });
};

export const startOrGetChat = async (req, res) => {
  const buyerId = req.user.id;
  const { listingId } = req.body;
  const listing = await listingRepo.findById(listingId);

  if (!listing) {
    return sendError(res, 404, "LISTING_NOT_FOUND", "Listing not found.");
  }

  if (listing.userId !== buyerId) {
    if (listing.isHidden || listing.isExpired || listing.seller?.isBanned) {
      return sendError(res, 404, "LISTING_NOT_FOUND", "Listing is no longer available.");
    }
    const blocked = await safetyRepo.isBlockedBetween(buyerId, listing.userId);
    if (blocked) {
      return sendError(
        res,
        403,
        "USER_BLOCKED",
        "Messaging is unavailable because one user has blocked the other."
      );
    }
  }

  if (listing.userId === buyerId) {
    const existing = await chatRepo.findExistingSellerInquiry(listing.id, buyerId);
    if (existing) {
      return res.json({
        success: true,
        chat: {
          ...existing,
          deal: sanitizeDealForUser(existing.deal, buyerId, existing),
          listing,
        },
      });
    }
    return sendError(
      res,
      400,
      "SELF_CHAT_NOT_ALLOWED",
      "You cannot start a buyer chat on your own listing."
    );
  }

  const sellerId = listing.userId;
  let chat = await chatRepo.findByListingAndParticipants(listing.id, buyerId, sellerId);
  let isNewChat = false;

  if (!chat) {
    chat = await chatRepo.createChat({
      listingId: listing.id,
      buyerId,
      sellerId,
      initialMessage: `Hi! I am interested in your "${listing.title}". Is it still available?`,
    });
    isNewChat = true;
  }

  const [otherUser, buyerUser] = await Promise.all([
    userRepo.findById(sellerId),
    userRepo.findById(buyerId),
  ]);

  const buyerChat = {
    ...chat,
    deal: sanitizeDealForUser(chat.deal, buyerId, chat),
    listing,
    otherUser: toPublicChatPeer(otherUser) || {
      id: sellerId,
      name: "Campus Student",
      branch: "Engineering",
      isVerified: true,
      trustScore: 4.8,
    },
  };

  if (isNewChat) {
    const io = getIO();
    if (io) {
      io.to(`user_${sellerId}`).emit("chat_created", {
        chat: {
          ...chat,
          deal: sanitizeDealForUser(chat.deal, sellerId, chat),
          listing,
          otherUser: toPublicChatPeer(buyerUser) || {
            id: buyerId,
            name: "Campus Student",
            branch: "Engineering",
            isVerified: true,
            trustScore: 4.8,
          },
          unreadCount: 1,
          lastMessage: chat.messages?.[chat.messages.length - 1] || null,
        },
      });
    }
  }

  return res.json({
    success: true,
    chat: buyerChat,
  });
};

export const getMessages = async (req, res) => {
  const { id } = req.params;
  const chat = await chatRepo.findById(id);

  if (!chat) {
    return sendError(res, 404, "CHAT_NOT_FOUND", "Chat not found.");
  }

  if (!isChatParticipant(chat, req.user.id) && req.user.role !== "admin") {
    return sendError(res, 403, "FORBIDDEN", "You are not a participant of this chat.");
  }

  const queryParams = req.validated?.query || req.query;
  const page = await chatRepo.getMessagesPaginated(chat.id, {
    ...queryParams,
    forUserId: req.user.id,
  });
  return res.json(page);
};

export const sendMessage = async (req, res) => {
  const { id } = req.params;
  const senderId = req.user.id;
  const { id: msgId, clientId = null, text, type = "text", offerAmount = null } = req.body;

  const filterCheck = validateChatMessageText(text);
  if (!filterCheck.allowed) {
    return sendError(res, 400, "MESSAGE_BLOCKED", filterCheck.reason);
  }

  const chat = await chatRepo.findById(id);
  if (!chat) {
    return sendError(res, 404, "CHAT_NOT_FOUND", "Chat not found.");
  }

  if (!isChatParticipant(chat, senderId)) {
    return sendError(res, 403, "FORBIDDEN", "You are not a participant of this chat.");
  }

  const recipientId = chat.buyerId === senderId ? chat.sellerId : chat.buyerId;
  if (await safetyRepo.isBlockedBetween(senderId, recipientId)) {
    return sendError(
      res,
      403,
      "USER_BLOCKED",
      "Messaging is disabled because one of you has blocked the other."
    );
  }
  const io = getIO();
  const isRecipientOnline = Boolean(io?.sockets?.adapter?.rooms?.has(`user_${recipientId}`));

  // 1. Persist to DB FIRST
  const result = await chatRepo.appendMessage(chat.id, {
    id: msgId,
    clientId: clientId || msgId || null,
    senderId,
    text,
    type,
    offerAmount,
    status: isRecipientOnline ? "delivered" : "sent",
  });

  const senderChat = {
    ...result.chat,
    deal: sanitizeDealForUser(result.chat?.deal, senderId, result.chat),
  };

  if (result.deduplicated) {
    return res.json({ success: true, message: result.message, chat: senderChat });
  }

  // 2. Emit AFTER DB persistence
  const [sender, listing] = await Promise.all([
    userRepo.findById(senderId),
    listingRepo.findById(chat.listingId),
  ]);

  if (io) {
    io.to(`chat_${chat.id}`).emit("new_message", {
      chatId: chat.id,
      message: result.message,
      updatedAt: result.chat?.updatedAt || result.message.timestamp,
    });
    io.to(`user_${recipientId}`).emit("chat_notification", {
      chatId: chat.id,
      senderId,
      senderName: sender?.name || "Campus Peer",
      senderAvatar: sender?.avatar,
      listingTitle: listing?.title || "Item Discussion",
      text: result.message.text,
      timestamp: result.message.timestamp,
    });
  }

  void sendPushToUser(recipientId, {
    title: `💬 ${sender?.name || "Campus Peer"}`,
    body: result.message.text,
    chatId: chat.id,
  });

  return res.status(201).json({ success: true, message: result.message, chat: senderChat });
};

export const markChatRead = async (req, res) => {
  const { id } = req.params;
  const readerId = req.user.id;
  const chat = await chatRepo.findById(id);
  if (!chat) {
    return sendError(res, 404, "CHAT_NOT_FOUND", "Chat not found.");
  }
  if (!isChatParticipant(chat, readerId)) {
    return sendError(res, 403, "FORBIDDEN", "You are not a participant of this chat.");
  }

  const result = await chatRepo.markMessagesRead(chat.id, readerId);
  const io = getIO();
  if (io && result.updatedCount > 0) {
    io.to(`chat_${chat.id}`).emit("messages_read", {
      chatId: chat.id,
      readerId,
      readAt: result.readAt,
    });
  }

  return res.json({ success: true, ...result });
};

export const makeOffer = async (req, res) => {
  try {
    const { id } = req.params;
    const offeredBy = req.user.id;
    const { amount, note, isFinalPrice = false } = req.body;

    const chat = await chatRepo.findById(id);
    if (!chat) {
      return sendError(res, 404, "CHAT_NOT_FOUND", "Chat not found.");
    }

    if (!isChatParticipant(chat, offeredBy)) {
      return sendError(res, 403, "FORBIDDEN", "You are not a participant of this chat.");
    }

    const peerId = chat.buyerId === offeredBy ? chat.sellerId : chat.buyerId;
    if (await safetyRepo.isBlockedBetween(offeredBy, peerId)) {
      return sendError(
        res,
        403,
        "USER_BLOCKED",
        "Offers are disabled because one of you has blocked the other."
      );
    }

    const result = await chatRepo.createOffer(chat.id, {
      offeredBy,
      amount,
      note,
      isFinalPrice,
    });

    const [sender, listing] = await Promise.all([
      userRepo.findById(offeredBy),
      listingRepo.findById(chat.listingId),
    ]);
    const recipientId = chat.buyerId === offeredBy ? chat.sellerId : chat.buyerId;

    const io = getIO();
    if (io) {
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
        note: note || "",
        timestamp: new Date().toISOString(),
      });
    }

    void sendPushToUser(recipientId, {
      title: `🤝 New Offer: ₹${Number(amount).toLocaleString("en-IN")}`,
      body: `${sender?.name || "Campus Peer"} made an offer on ${listing?.title || "your item"}`,
      chatId: chat.id,
    });

    return res.json({ success: true, activeOffer: result.activeOffer, message: result.message });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    console.error("Make offer error:", err);
    return sendError(res, 500, "OFFER_ERROR", "Failed to submit offer.");
  }
};

export const respondOffer = async (req, res) => {
  try {
    const { id } = req.params;
    const responderId = req.user.id;
    const { action, counterAmount, note } = req.body;

    const chat = await chatRepo.findById(id);
    if (!chat || !chat.activeOffer) {
      return sendError(res, 404, "OFFER_NOT_FOUND", "Chat or active offer not found.");
    }

    if (!isChatParticipant(chat, responderId)) {
      return sendError(res, 403, "FORBIDDEN", "You are not a participant of this chat.");
    }

    const responder = await userRepo.findById(responderId);
    const result = await chatRepo.respondOffer(chat.id, {
      responderId,
      responderName: responder?.name || "Seller",
      action,
      counterAmount,
      note,
    });

    const recipientId = chat.buyerId === responderId ? chat.sellerId : chat.buyerId;
    const io = getIO();
    if (io) {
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
        actionText: result.message.text,
        timestamp: new Date().toISOString(),
      });
    }

    void sendPushToUser(recipientId, {
      title: `Offer ${action === "accept" ? "Accepted" : action === "decline" ? "Declined" : "Countered"}`,
      body: result.message.text,
      chatId: chat.id,
    });

    return res.json({
      success: true,
      activeOffer: result.activeOffer,
      message: result.message,
      finalAmount: result.finalAmount,
    });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    console.error("Respond offer error:", err);
    return sendError(res, 500, "OFFER_RESPONSE_ERROR", "Failed to respond to offer.");
  }
};

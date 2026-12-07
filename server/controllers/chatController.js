import { chatRepo, listingRepo, userRepo } from "../repositories/index.js";
import { getIO } from "../socket.js";
import { sendError } from "../utils/errors.js";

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

  if (listing.userId === buyerId) {
    const existing = await chatRepo.findExistingSellerInquiry(listing.id, buyerId);
    if (existing) {
      return res.json({
        success: true,
        chat: {
          ...existing,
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

  if (!chat) {
    chat = await chatRepo.createChat({
      listingId: listing.id,
      buyerId,
      sellerId,
      initialMessage: `Hi! I am interested in your "${listing.title}". Is it still available?`,
    });
  }

  const otherUser = await userRepo.findById(sellerId);

  return res.json({
    success: true,
    chat: {
      ...chat,
      listing,
      otherUser: toPublicChatPeer(otherUser) || {
        id: sellerId,
        name: "Campus Student",
        branch: "Engineering",
        isVerified: true,
        trustScore: 4.8,
      },
    },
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
  const page = await chatRepo.getMessagesPaginated(chat.id, queryParams);
  return res.json(page);
};

export const sendMessage = async (req, res) => {
  const { id } = req.params;
  const senderId = req.user.id;
  const { text, type = "text", offerAmount = null } = req.body;

  const chat = await chatRepo.findById(id);
  if (!chat) {
    return sendError(res, 404, "CHAT_NOT_FOUND", "Chat not found.");
  }

  if (!isChatParticipant(chat, senderId)) {
    return sendError(res, 403, "FORBIDDEN", "You are not a participant of this chat.");
  }

  const result = await chatRepo.appendMessage(chat.id, {
    id: req.body.id,
    senderId,
    text,
    type,
    offerAmount,
  });

  if (result.deduplicated) {
    return res.json({ success: true, message: result.message, chat: result.chat });
  }

  const io = getIO();
  if (io) {
    io.to(`chat_${chat.id}`).emit("new_message", {
      chatId: chat.id,
      message: result.message,
      chat: result.chat,
    });
    const recipientId = chat.buyerId === senderId ? chat.sellerId : chat.buyerId;
    io.to(`user_${recipientId}`).emit("chat_notification", {
      chatId: chat.id,
      text: result.message.text,
      timestamp: result.message.timestamp,
    });
  }

  return res.status(201).json({ success: true, message: result.message, chat: result.chat });
};

export const makeOffer = async (req, res) => {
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

  const listing = await listingRepo.findById(chat.listingId);
  if (listing && (listing.status === "Sold" || listing.status === "Rented Out")) {
    return sendError(res, 400, "LISTING_CLOSED", "Cannot make an offer on a completed listing.");
  }

  const result = await chatRepo.createOffer(chat.id, {
    offeredBy,
    amount,
    note,
    isFinalPrice,
  });

  const io = getIO();
  if (io) {
    io.to(`chat_${chat.id}`).emit("offer_updated", {
      chatId: chat.id,
      activeOffer: result.activeOffer,
      message: result.message,
      chat: result.chat,
    });
    const recipientId = chat.buyerId === offeredBy ? chat.sellerId : chat.buyerId;
    io.to(`user_${recipientId}`).emit("offer_notification", {
      chatId: chat.id,
      type: "new_offer",
      amount: Number(amount),
      isFinalPrice: !!isFinalPrice,
      note: note || "",
      timestamp: new Date().toISOString(),
    });
  }

  return res.json({ success: true, activeOffer: result.activeOffer, message: result.message });
};

export const respondOffer = async (req, res) => {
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

  if (chat.activeOffer.status !== "pending") {
    return sendError(res, 400, "OFFER_NOT_PENDING", "This offer has already been resolved.");
  }

  if (chat.activeOffer.offeredBy === responderId) {
    return sendError(res, 403, "FORBIDDEN", "You cannot respond to your own offer.");
  }

  const responder = await userRepo.findById(responderId);
  const result = await chatRepo.respondOffer(chat.id, {
    responderId,
    responderName: responder?.name || "Peer",
    action,
    counterAmount,
    note,
  });

  const io = getIO();
  if (io) {
    io.to(`chat_${chat.id}`).emit("offer_updated", {
      chatId: chat.id,
      activeOffer: result.activeOffer,
      message: result.message,
      chat: result.chat,
      finalAmount: result.finalAmount,
    });
  }

  return res.json({
    success: true,
    activeOffer: result.activeOffer,
    message: result.message,
    finalAmount: result.finalAmount,
  });
};

import { chats, listings, users, saveDB } from "../data/store.js";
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

export const getChatsForUser = (req, res) => {
  const userId = req.user.id;
  const userChats = chats.filter((c) => isChatParticipant(c, userId));

  const enriched = userChats.map((c) => {
    const listing = listings.find((l) => l.id === c.listingId);
    const otherUserId = c.buyerId === userId ? c.sellerId : c.buyerId;
    const otherUser = users.find((u) => u.id === otherUserId);

    return {
      ...c,
      listing: listing || null,
      otherUser: toPublicChatPeer(otherUser),
      lastMessage: c.messages[c.messages.length - 1] || null,
    };
  });

  enriched.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));

  return res.json({ chats: enriched });
};

export const startOrGetChat = (req, res) => {
  const buyerId = req.user.id;
  const { listingId } = req.body;
  const listing = listings.find((l) => l.id === listingId);

  if (!listing) {
    return sendError(res, 404, "LISTING_NOT_FOUND", "Listing not found.");
  }

  if (listing.userId === buyerId) {
    // Allow seller to retrieve an existing inquiry on their listing if one exists, otherwise reject self-chat
    const existing = chats.find((c) => c.listingId === listingId && c.sellerId === buyerId);
    if (existing) {
      const otherUser = users.find((u) => u.id === existing.buyerId);
      return res.json({
        success: true,
        chat: {
          ...existing,
          listing,
          otherUser: toPublicChatPeer(otherUser),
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

  let chat = chats.find(
    (c) =>
      c.listingId === listingId &&
      c.buyerId === buyerId &&
      c.sellerId === sellerId
  );

  if (!chat) {
    chat = {
      id: `chat_${Date.now()}`,
      listingId,
      buyerId,
      sellerId,
      activeOffer: null,
      dealConfirmation: {
        buyerConfirmed: false,
        sellerConfirmed: false,
        completedAt: null,
      },
      messages: [
        {
          id: `msg_${Date.now()}`,
          senderId: buyerId,
          type: "text",
          text: `Hi! I am interested in your "${listing.title}". Is it still available?`,
          timestamp: new Date().toISOString(),
        },
      ],
      updatedAt: new Date().toISOString(),
    };
    chats.unshift(chat);
    saveDB();
  }

  const otherUser = users.find((u) => u.id === sellerId);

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

export const getMessages = (req, res) => {
  const { id } = req.params;
  const chat = chats.find((c) => c.id === id);

  if (!chat) {
    return sendError(res, 404, "CHAT_NOT_FOUND", "Chat not found.");
  }

  if (!isChatParticipant(chat, req.user.id) && req.user.role !== "admin") {
    return sendError(res, 403, "FORBIDDEN", "You are not a participant of this chat.");
  }

  const listing = listings.find((l) => l.id === chat.listingId);
  const buyer = users.find((u) => u.id === chat.buyerId);
  const seller = users.find((u) => u.id === chat.sellerId);

  return res.json({
    chat,
    listing,
    buyer: toPublicChatPeer(buyer),
    seller: toPublicChatPeer(seller),
    messages: chat.messages,
  });
};

export const sendMessage = (req, res) => {
  const { id } = req.params;
  const senderId = req.user.id;
  const { text, type = "text", offerAmount = null } = req.body;

  const chat = chats.find((c) => c.id === id);
  if (!chat) {
    return sendError(res, 404, "CHAT_NOT_FOUND", "Chat not found.");
  }

  if (!isChatParticipant(chat, senderId)) {
    return sendError(res, 403, "FORBIDDEN", "You are not a participant of this chat.");
  }

  const cleanText = text.trim();
  const existingRecent = chat.messages.find(
    (m) =>
      m.senderId === senderId &&
      m.text === cleanText &&
      Math.abs(new Date(m.timestamp).getTime() - Date.now()) < 3000
  );

  if (existingRecent) {
    return res.json({ success: true, message: existingRecent, chat });
  }

  const newMessage = {
    id: req.body.id || `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    senderId,
    type,
    offerAmount,
    text: cleanText,
    timestamp: new Date().toISOString(),
  };

  chat.messages.push(newMessage);
  chat.updatedAt = new Date().toISOString();
  saveDB();

  const io = getIO();
  if (io) {
    io.to(`chat_${id}`).emit("new_message", { chatId: id, message: newMessage, chat });
    const recipientId = chat.buyerId === senderId ? chat.sellerId : chat.buyerId;
    io.to(`user_${recipientId}`).emit("chat_notification", {
      chatId: id,
      text: newMessage.text,
      timestamp: newMessage.timestamp,
    });
  }

  return res.status(201).json({ success: true, message: newMessage, chat });
};

export const makeOffer = (req, res) => {
  const { id } = req.params;
  const offeredBy = req.user.id;
  const { amount, note, isFinalPrice = false } = req.body;

  const chat = chats.find((c) => c.id === id);
  if (!chat) {
    return sendError(res, 404, "CHAT_NOT_FOUND", "Chat not found.");
  }

  if (!isChatParticipant(chat, offeredBy)) {
    return sendError(res, 403, "FORBIDDEN", "You are not a participant of this chat.");
  }

  const listing = listings.find((l) => l.id === chat.listingId);
  if (listing && (listing.status === "Sold" || listing.status === "Rented Out")) {
    return sendError(res, 400, "LISTING_CLOSED", "Cannot make an offer on a completed listing.");
  }

  const numAmount = Number(amount);
  chat.activeOffer = {
    amount: numAmount,
    offeredBy,
    status: "pending",
    counterAmount: null,
    isFinalPrice: !!isFinalPrice,
    note: note || "",
  };

  const offerMessage = {
    id: `msg_offer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    senderId: offeredBy,
    type: "offer",
    offerAmount: numAmount,
    isFinalPrice: !!isFinalPrice,
    note: note || "",
    text: note
      ? `🤝 ${isFinalPrice ? "Set Final Deal Price" : "Proposed Offer"}: ₹${numAmount.toLocaleString("en-IN")} ("${note}")`
      : `🤝 ${isFinalPrice ? "Set Final Deal Price" : "Proposed Offer"}: ₹${numAmount.toLocaleString("en-IN")}`,
    timestamp: new Date().toISOString(),
  };

  chat.messages.push(offerMessage);
  chat.updatedAt = new Date().toISOString();
  saveDB();

  const io = getIO();
  if (io) {
    io.to(`chat_${id}`).emit("offer_updated", {
      chatId: id,
      activeOffer: chat.activeOffer,
      message: offerMessage,
      chat,
    });
    const recipientId = chat.buyerId === offeredBy ? chat.sellerId : chat.buyerId;
    io.to(`user_${recipientId}`).emit("offer_notification", {
      chatId: id,
      type: "new_offer",
      amount: numAmount,
      isFinalPrice: !!isFinalPrice,
      note: note || "",
      timestamp: new Date().toISOString(),
    });
  }

  return res.json({ success: true, activeOffer: chat.activeOffer, message: offerMessage });
};

export const respondOffer = (req, res) => {
  const { id } = req.params;
  const responderId = req.user.id;
  const { action, counterAmount, note } = req.body;

  const chat = chats.find((c) => c.id === id);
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

  const responder = users.find((u) => u.id === responderId);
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
    chat.activeOffer.status = "pending";
    chat.activeOffer.amount = numCounter;
    chat.activeOffer.counterAmount = numCounter;
    chat.activeOffer.offeredBy = responderId;
    chat.activeOffer.note = note || "";
    systemMsgText = `🔄 Counter-offer proposed: ₹${numCounter.toLocaleString("en-IN")} by ${responder?.name || "Peer"}${note ? ` ("${note}")` : ""}.`;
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

  const io = getIO();
  if (io) {
    io.to(`chat_${id}`).emit("offer_updated", {
      chatId: id,
      activeOffer: chat.activeOffer,
      message: responseMsg,
      chat,
      finalAmount: chat.finalAmount,
    });
  }

  return res.json({
    success: true,
    activeOffer: chat.activeOffer,
    message: responseMsg,
    finalAmount: chat.finalAmount,
  });
};

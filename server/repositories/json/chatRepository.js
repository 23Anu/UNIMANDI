import { chats, listings, users, saveDB } from "../../data/store.js";
import { encodeCursor, decodeCursor } from "../../utils/pagination.js";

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

export const chatRepo = {
  async listForUser(userId) {
    const userChats = chats.filter((c) => c.buyerId === userId || c.sellerId === userId);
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
    return enriched;
  },

  async findById(id) {
    return chats.find((c) => c.id === id) || null;
  },

  async findByListingAndParticipants(listingId, buyerId, sellerId) {
    return (
      chats.find(
        (c) => c.listingId === listingId && c.buyerId === buyerId && c.sellerId === sellerId
      ) || null
    );
  },

  async findExistingSellerInquiry(listingId, sellerId) {
    const existing = chats.find((c) => c.listingId === listingId && c.sellerId === sellerId);
    if (!existing) return null;
    const listing = listings.find((l) => l.id === listingId) || null;
    const otherUser = users.find((u) => u.id === existing.buyerId);
    return {
      ...existing,
      listing,
      otherUser: toPublicChatPeer(otherUser),
    };
  },

  async createChat({ listingId, buyerId, sellerId, initialMessage }) {
    const chat = {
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
          text: initialMessage,
          timestamp: new Date().toISOString(),
        },
      ],
      updatedAt: new Date().toISOString(),
    };
    chats.unshift(chat);
    saveDB();
    return chat;
  },

  async getMessagesPaginated(chatId, { cursor, limit = 50 } = {}) {
    const chat = chats.find((c) => c.id === chatId);
    if (!chat) return null;

    const listing = listings.find((l) => l.id === chat.listingId) || null;
    const buyer = users.find((u) => u.id === chat.buyerId);
    const seller = users.find((u) => u.id === chat.sellerId);

    const allMessages = chat.messages || [];
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const decoded = decodeCursor(cursor);

    // Cursor points to the oldest loaded message (loads older messages before cursor)
    let sliceEnd = allMessages.length;
    if (decoded) {
      const idx = allMessages.findIndex((m) => m.id === decoded.id);
      if (idx !== -1) {
        sliceEnd = idx;
      } else if (decoded.timestamp) {
        sliceEnd = allMessages.filter(
          (m) => new Date(m.timestamp).getTime() < new Date(decoded.timestamp).getTime()
        ).length;
      }
    }

    const sliceStart = Math.max(0, sliceEnd - safeLimit);
    const pageMessages = allMessages.slice(sliceStart, sliceEnd);
    const hasMore = sliceStart > 0;
    const oldest = pageMessages[0];
    const nextCursor =
      hasMore && oldest
        ? encodeCursor({ id: oldest.id, timestamp: oldest.timestamp })
        : null;

    return {
      chat,
      listing,
      buyer: toPublicChatPeer(buyer),
      seller: toPublicChatPeer(seller),
      messages: pageMessages,
      nextCursor,
      hasMore,
    };
  },

  async appendMessage(chatId, { id, senderId, text, type = "text", offerAmount = null }) {
    const chat = chats.find((c) => c.id === chatId);
    if (!chat) return null;

    const cleanText = text.trim();
    const existingRecent = chat.messages.find(
      (m) =>
        (id && m.id === id) ||
        (m.senderId === senderId &&
          m.text === cleanText &&
          Math.abs(new Date(m.timestamp).getTime() - Date.now()) < 3000)
    );

    if (existingRecent) {
      return { deduplicated: true, message: existingRecent, chat };
    }

    const newMessage = {
      id: id || `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderId,
      type,
      offerAmount,
      text: cleanText,
      timestamp: new Date().toISOString(),
    };

    chat.messages.push(newMessage);
    chat.updatedAt = new Date().toISOString();
    saveDB();
    return { deduplicated: false, message: newMessage, chat };
  },

  async createOffer(chatId, { offeredBy, amount, note = "", isFinalPrice = false }) {
    const chat = chats.find((c) => c.id === chatId);
    if (!chat) return null;

    const numAmount = Number(amount);
    chat.activeOffer = {
      amount: numAmount,
      offeredBy,
      status: "pending",
      counterAmount: null,
      isFinalPrice: !!isFinalPrice,
      note: note || "",
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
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

    return { activeOffer: chat.activeOffer, message: offerMessage, chat };
  },

  async respondOffer(chatId, { responderId, responderName, action, counterAmount, note = "" }) {
    const chat = chats.find((c) => c.id === chatId);
    if (!chat || !chat.activeOffer) return null;

    let systemMsgText = "";
    if (action === "accept") {
      chat.activeOffer.status = "accepted";
      chat.finalAmount = chat.activeOffer.amount;
      systemMsgText = `🎉 Final Price Agreed: ₹${chat.activeOffer.amount.toLocaleString("en-IN")} accepted by ${responderName || "Peer"}! Both parties can now Lock Deal.`;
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
      chat.activeOffer.expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      systemMsgText = `🔄 Counter-offer proposed: ₹${numCounter.toLocaleString("en-IN")} by ${responderName || "Peer"}${note ? ` ("${note}")` : ""}.`;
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

    return {
      activeOffer: chat.activeOffer,
      message: responseMsg,
      chat,
      finalAmount: chat.finalAmount,
    };
  },
};

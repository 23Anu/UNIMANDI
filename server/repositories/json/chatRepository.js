import crypto from "crypto";
import { chats, listings, users, saveDB } from "../../data/store.js";
import { encodeCursor, decodeCursor } from "../../utils/pagination.js";
import { sanitizeDealForUser } from "../../utils/dealPass.js";
import { RepoError } from "../errors.js";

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

const normalizeOfferExpiry = (chat) => {
  if (
    chat?.activeOffer &&
    chat.activeOffer.status === "pending" &&
    chat.activeOffer.expiresAt &&
    new Date(chat.activeOffer.expiresAt).getTime() <= Date.now()
  ) {
    chat.activeOffer.status = "expired";
    saveDB();
  }
};

const computeUnreadCount = (chat, userId) =>
  (chat.messages || []).filter(
    (m) => m.senderId !== userId && m.senderId !== "system" && m.status !== "read"
  ).length;

// Guarantee strictly increasing message timestamps per chat so same-ms `since` catch-up never drops messages.
const nextMessageTimestamp = (chat) => {
  const msgs = chat?.messages || [];
  const lastTs = msgs.length ? new Date(msgs[msgs.length - 1].timestamp).getTime() : 0;
  const ms = Math.max(Date.now(), Number.isFinite(lastTs) ? lastTs + 1 : 0);
  return new Date(ms).toISOString();
};

export const chatRepo = {
  async listForUser(userId) {
    const userChats = chats.filter((c) => c.buyerId === userId || c.sellerId === userId);
    const enriched = userChats.map((c) => {
      normalizeOfferExpiry(c);
      const listing = listings.find((l) => l.id === c.listingId);
      const otherUserId = c.buyerId === userId ? c.sellerId : c.buyerId;
      const otherUser = users.find((u) => u.id === otherUserId);

      return {
        ...c,
        deal: sanitizeDealForUser(c.deal, userId, c),
        listing: listing || null,
        otherUser: toPublicChatPeer(otherUser),
        unreadCount: computeUnreadCount(c, userId),
        lastMessage: c.messages[c.messages.length - 1] || null,
      };
    });

    enriched.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
    return enriched;
  },

  async findById(id) {
    const chat = chats.find((c) => c.id === id) || null;
    if (chat) normalizeOfferExpiry(chat);
    return chat;
  },

  async findByListingAndParticipants(listingId, buyerId, sellerId) {
    const chat =
      chats.find(
        (c) => c.listingId === listingId && c.buyerId === buyerId && c.sellerId === sellerId
      ) || null;
    if (chat) normalizeOfferExpiry(chat);
    return chat;
  },

  async findExistingSellerInquiry(listingId, sellerId) {
    const existing = chats.find((c) => c.listingId === listingId && c.sellerId === sellerId);
    if (!existing) return null;
    normalizeOfferExpiry(existing);
    const listing = listings.find((l) => l.id === listingId) || null;
    const otherUser = users.find((u) => u.id === existing.buyerId);
    return {
      ...existing,
      deal: sanitizeDealForUser(existing.deal, sellerId, existing),
      listing,
      otherUser: toPublicChatPeer(otherUser),
      unreadCount: computeUnreadCount(existing, sellerId),
    };
  },

  async createChat({ listingId, buyerId, sellerId, initialMessage }) {
    const now = Date.now();
    const chat = {
      id: `chat_${now}_${crypto.randomBytes(3).toString("hex")}`,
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
          id: `msg_${now}_${crypto.randomBytes(3).toString("hex")}`,
          senderId: buyerId,
          type: "text",
          text: initialMessage,
          status: "sent",
          readAt: null,
          timestamp: new Date(now).toISOString(),
        },
      ],
      updatedAt: new Date(now).toISOString(),
    };
    chats.unshift(chat);
    saveDB();
    return chat;
  },

  async getMessagesPaginated(chatId, { cursor, since, limit = 50, forUserId = null } = {}) {
    const chat = chats.find((c) => c.id === chatId);
    if (!chat) return null;
    normalizeOfferExpiry(chat);

    const listing = listings.find((l) => l.id === chat.listingId) || null;
    const buyer = users.find((u) => u.id === chat.buyerId);
    const seller = users.find((u) => u.id === chat.sellerId);
    const allMessages = chat.messages || [];

    const sanitizedChat = {
      ...chat,
      deal: sanitizeDealForUser(chat.deal, forUserId, chat),
    };

    // Reconnect catch-up by "since" ISO timestamp
    if (since) {
      const sinceMs = new Date(since).getTime();
      const missed = Number.isFinite(sinceMs)
        ? allMessages.filter((m) => new Date(m.timestamp).getTime() > sinceMs)
        : allMessages;
      return {
        chat: sanitizedChat,
        listing,
        buyer: toPublicChatPeer(buyer),
        seller: toPublicChatPeer(seller),
        messages: missed,
        nextCursor: null,
        hasMore: false,
      };
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const decoded = decodeCursor(cursor);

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
      chat: sanitizedChat,
      listing,
      buyer: toPublicChatPeer(buyer),
      seller: toPublicChatPeer(seller),
      messages: pageMessages,
      nextCursor,
      hasMore,
    };
  },

  async appendMessage(
    chatId,
    { id, clientId = null, senderId, text, type = "text", offerAmount = null, status = "sent" }
  ) {
    const chat = chats.find((c) => c.id === chatId);
    if (!chat) return null;

    const cleanText = text.trim();
    const effectiveClientId = clientId || id || null;
    const existingRecent = chat.messages.find(
      (m) =>
        (effectiveClientId && (m.clientId === effectiveClientId || m.id === effectiveClientId)) ||
        (id && m.id === id) ||
        (!effectiveClientId &&
          m.senderId === senderId &&
          m.text === cleanText &&
          Math.abs(new Date(m.timestamp).getTime() - Date.now()) < 3000)
    );

    if (existingRecent) {
      return { deduplicated: true, message: existingRecent, chat };
    }

    const timestamp = nextMessageTimestamp(chat);
    const newMessage = {
      id: id || effectiveClientId || `msg_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      clientId: effectiveClientId,
      senderId,
      type,
      offerAmount,
      text: cleanText,
      status,
      readAt: null,
      timestamp,
    };

    chat.messages.push(newMessage);
    chat.updatedAt = timestamp;
    saveDB();
    return { deduplicated: false, message: newMessage, chat };
  },

  async markMessagesRead(chatId, readerId) {
    const chat = chats.find((c) => c.id === chatId);
    if (!chat) return null;

    const now = new Date().toISOString();
    let updatedCount = 0;
    for (const msg of chat.messages || []) {
      if (msg.senderId !== readerId && msg.senderId !== "system" && msg.status !== "read") {
        msg.status = "read";
        msg.readAt = now;
        updatedCount++;
      }
    }
    if (updatedCount > 0) {
      saveDB();
    }
    return { updatedCount, readAt: now };
  },

  async createOffer(chatId, { offeredBy, amount, note = "", isFinalPrice = false }) {
    const chat = chats.find((c) => c.id === chatId);
    if (!chat) throw new RepoError(404, "CHAT_NOT_FOUND", "Chat not found.");

    const listing = listings.find((l) => l.id === chat.listingId);
    if (listing && (listing.status === "Sold" || listing.status === "Rented Out")) {
      throw new RepoError(400, "LISTING_CLOSED", "Cannot make an offer on a Sold or Rented listing.");
    }
    if (chat.deal?.paymentStatus === "paid" || chat.deal?.paymentStatus === "redeemed") {
      throw new RepoError(409, "DEAL_ALREADY_PAID", "Payment for this deal has already been verified.");
    }

    normalizeOfferExpiry(chat);
    if (chat.activeOffer && chat.activeOffer.status === "pending") {
      throw new RepoError(
        409,
        "PENDING_OFFER_EXISTS",
        "There is already a pending offer in this chat. Wait for a response or expiry."
      );
    }

    const numAmount = Number(amount);
    const maxBound = listing?.price ? Math.max(Number(listing.price) * 5, 500000) : 500000;
    if (!Number.isFinite(numAmount) || numAmount < 1 || numAmount > maxBound) {
      throw new RepoError(
        400,
        "INVALID_OFFER_AMOUNT",
        `Offer amount must be between ₹1 and ₹${maxBound.toLocaleString("en-IN")}.`
      );
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

    chat.activeOffer = {
      amount: numAmount,
      offeredBy,
      status: "pending",
      counterAmount: null,
      isFinalPrice: !!isFinalPrice,
      note: note || "",
      createdAt: now.toISOString(),
      expiresAt,
    };

    const offerMessage = {
      id: `msg_offer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderId: offeredBy,
      type: "offer",
      offerAmount: numAmount,
      isFinalPrice: !!isFinalPrice,
      note: note || "",
      status: "sent",
      readAt: null,
      text: note
        ? `🤝 ${isFinalPrice ? "Set Final Deal Price" : "Proposed Offer"}: ₹${numAmount.toLocaleString("en-IN")} ("${note}")`
        : `🤝 ${isFinalPrice ? "Set Final Deal Price" : "Proposed Offer"}: ₹${numAmount.toLocaleString("en-IN")}`,
      timestamp: now.toISOString(),
    };

    chat.messages.push(offerMessage);
    chat.updatedAt = now.toISOString();
    saveDB();

    return { activeOffer: chat.activeOffer, message: offerMessage, chat };
  },

  async respondOffer(chatId, { responderId, responderName, action, counterAmount, note = "" }) {
    const chat = chats.find((c) => c.id === chatId);
    if (!chat || !chat.activeOffer) {
      throw new RepoError(404, "OFFER_NOT_FOUND", "Chat or active offer not found.");
    }

    if (chat.buyerId !== responderId && chat.sellerId !== responderId) {
      throw new RepoError(403, "FORBIDDEN", "You are not a participant of this chat.");
    }

    if (chat.activeOffer.offeredBy === responderId) {
      throw new RepoError(
        403,
        "CANNOT_RESPOND_TO_OWN_OFFER",
        "You cannot respond to your own offer. Wait for the other party to accept, decline, or counter."
      );
    }

    if (
      chat.activeOffer.status === "pending" &&
      chat.activeOffer.expiresAt &&
      new Date(chat.activeOffer.expiresAt).getTime() <= Date.now()
    ) {
      chat.activeOffer.status = "expired";
      saveDB();
      throw new RepoError(400, "OFFER_EXPIRED", "This offer has expired after 24 hours.");
    }

    if (chat.activeOffer.status === "expired") {
      throw new RepoError(400, "OFFER_EXPIRED", "This offer has expired after 24 hours.");
    }

    if (chat.activeOffer.status !== "pending") {
      throw new RepoError(400, "OFFER_NOT_PENDING", "This offer has already been resolved.");
    }

    const listing = listings.find((l) => l.id === chat.listingId);
    if (listing && (listing.status === "Sold" || listing.status === "Rented Out")) {
      throw new RepoError(400, "LISTING_CLOSED", "Listing is already Sold or Rented Out.");
    }

    const partyLabel = responderId === chat.sellerId ? "Seller" : "Buyer";
    const now = new Date();
    let responseMsg;

    if (action === "accept") {
      chat.activeOffer.status = "accepted";
      chat.finalAmount = Number(chat.activeOffer.amount);
      chat.deal = {
        ...(chat.deal || {}),
        buyerId: chat.buyerId,
        sellerId: chat.sellerId,
        agreedPrice: chat.finalAmount,
        paymentStatus: chat.deal?.paymentStatus || "unpaid",
      };
      responseMsg = {
        id: `msg_sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: "system",
        type: "system",
        status: "sent",
        readAt: null,
        text: `🎉 Final Price Agreed: ₹${chat.finalAmount.toLocaleString("en-IN")} accepted by ${responderName || partyLabel}! Buyer can now complete verified payment.`,
        timestamp: now.toISOString(),
      };
    } else if (action === "decline") {
      chat.activeOffer.status = "declined";
      responseMsg = {
        id: `msg_sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: "system",
        type: "system",
        status: "sent",
        readAt: null,
        text: `❌ Offer of ₹${Number(chat.activeOffer.amount).toLocaleString("en-IN")} was declined by ${responderName || partyLabel}.`,
        timestamp: now.toISOString(),
      };
    } else if (action === "counter") {
      const numCounter = Number(counterAmount);
      const maxBound = listing?.price ? Math.max(Number(listing.price) * 5, 500000) : 500000;
      if (!Number.isFinite(numCounter) || numCounter < 1 || numCounter > maxBound) {
        throw new RepoError(400, "INVALID_OFFER_AMOUNT", "Invalid counter-offer amount.");
      }
      const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
      chat.activeOffer = {
        amount: numCounter,
        offeredBy: responderId,
        status: "pending",
        counterAmount: numCounter,
        isFinalPrice: false,
        note: note || "",
        createdAt: now.toISOString(),
        expiresAt,
      };
      responseMsg = {
        id: `msg_offer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: responderId,
        type: "offer",
        offerAmount: numCounter,
        isFinalPrice: false,
        note: note || "",
        status: "sent",
        readAt: null,
        text: note
          ? `🔄 Counter-offer proposed: ₹${numCounter.toLocaleString("en-IN")} by ${responderName || partyLabel} ("${note}")`
          : `🔄 Counter-offer proposed: ₹${numCounter.toLocaleString("en-IN")} by ${responderName || partyLabel}`,
        timestamp: now.toISOString(),
      };
    }

    chat.messages.push(responseMsg);
    chat.updatedAt = now.toISOString();
    saveDB();

    return {
      activeOffer: chat.activeOffer,
      message: responseMsg,
      chat,
      finalAmount: chat.finalAmount,
    };
  },
};

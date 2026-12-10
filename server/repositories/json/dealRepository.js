import crypto from "crypto";
import { chats, listings, users, webhookEvents, saveDB } from "../../data/store.js";
import {
  generateCryptographicPickupCode,
  hashPickupCode,
} from "../../utils/pickupCode.js";
import { extractDealPassCode, sanitizeDealForUser } from "../../utils/dealPass.js";
import { RepoError } from "../errors.js";

// Per-listing async mutex queue to serialize concurrent confirmations in JSON mode
const listingLocks = new Map();

const withListingLock = async (listingId, fn) => {
  const prev = listingLocks.get(listingId) || Promise.resolve();
  let release;
  const next = new Promise((resolve) => {
    release = resolve;
  });
  listingLocks.set(listingId, prev.then(() => next));

  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (listingLocks.get(listingId) === next) {
      listingLocks.delete(listingId);
    }
  }
};

export const dealRepo = {
  async confirmDeal({ listingId, chatId, userId, agreedPrice = null }) {
    return withListingLock(listingId, async () => {
      let chat;
      if (chatId) {
        chat = chats.find((c) => c.id === chatId && c.listingId === listingId);
        if (!chat) {
          throw new RepoError(404, "CHAT_NOT_FOUND", "Deal conversation not found.");
        }
        if (chat.buyerId !== userId && chat.sellerId !== userId) {
          throw new RepoError(403, "FORBIDDEN", "You are not a participant of this deal.");
        }
      } else {
        chat = chats.find(
          (c) => c.listingId === listingId && (c.buyerId === userId || c.sellerId === userId)
        );
        if (!chat) {
          const anyChat = chats.find((c) => c.listingId === listingId);
          if (anyChat) {
            throw new RepoError(403, "FORBIDDEN", "You are not a participant of this deal.");
          }
          throw new RepoError(
            404,
            "DEAL_NOT_FOUND",
            "No active deal conversation found for this listing."
          );
        }
      }

      const listing = listings.find((l) => l.id === listingId);
      if (!listing) {
        throw new RepoError(404, "LISTING_NOT_FOUND", "Listing not found.");
      }

      if (chat.dealConfirmation?.buyerConfirmed && chat.dealConfirmation?.sellerConfirmed) {
        throw new RepoError(400, "DEAL_ALREADY_COMPLETED", "This deal has already been completed.");
      }

      if (listing.status === "Sold" || listing.status === "Rented Out") {
        throw new RepoError(400, "LISTING_CLOSED", "This listing is already sold or rented out.");
      }

      if (chat.activeOffer?.status === "accepted" && Number(chat.finalAmount) > 0) {
        chat.finalAmount = Number(chat.finalAmount);
      } else if (chat.finalAmount) {
        chat.finalAmount = Number(chat.finalAmount);
      } else if (chat.activeOffer?.status === "pending" && chat.activeOffer?.amount) {
        chat.finalAmount = Number(chat.activeOffer.amount);
      } else {
        chat.finalAmount = Number(listing.price);
      }
      void agreedPrice;

      if (!chat.dealConfirmation) {
        chat.dealConfirmation = {
          buyerConfirmed: false,
          sellerConfirmed: false,
          completedAt: null,
        };
      }

      if (chat.buyerId === userId) {
        if (chat.dealConfirmation.buyerConfirmed) {
          throw new RepoError(409, "ALREADY_CONFIRMED", "You have already confirmed this deal.");
        }
        chat.dealConfirmation.buyerConfirmed = true;
      } else if (chat.sellerId === userId) {
        if (chat.dealConfirmation.sellerConfirmed) {
          throw new RepoError(409, "ALREADY_CONFIRMED", "You have already confirmed this deal.");
        }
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
        chat.messages.push({
          id: `msg_sys_${Date.now()}`,
          senderId: "system",
          type: "system",
          text: `🎉 Deal Sealed at ${dealPriceFormatted}! Both parties confirmed the exchange. You can now view your digital deal receipt and leave ratings & reviews.`,
          timestamp: new Date().toISOString(),
        });
      } else {
        const partyName = chat.buyerId === userId ? "Buyer" : "Seller";
        const dealPriceFormatted = chat.finalAmount
          ? ` at ₹${chat.finalAmount.toLocaleString("en-IN")}`
          : "";
        chat.messages.push({
          id: `msg_sys_${Date.now()}`,
          senderId: "system",
          type: "system",
          text: `⏳ ${partyName} confirmed & locked the deal${dealPriceFormatted}. Waiting for the other party to confirm.`,
          timestamp: new Date().toISOString(),
        });
      }

      chat.updatedAt = new Date().toISOString();
      saveDB();

      return {
        chatId: chat.id,
        buyerId: chat.buyerId,
        sellerId: chat.sellerId,
        isBothConfirmed,
        dealConfirmation: chat.dealConfirmation,
        listingStatus: listing.status,
        listing,
        finalAmount: chat.finalAmount,
      };
    });
  },

  async hasCompletedDeal(dealListingId, userA, userB) {
    return chats.some(
      (c) =>
        c.listingId === dealListingId &&
        c.dealConfirmation?.buyerConfirmed &&
        c.dealConfirmation?.sellerConfirmed &&
        ((c.buyerId === userA && c.sellerId === userB) ||
          (c.sellerId === userA && c.buyerId === userB))
    );
  },

  async preparePaymentOrder({ chatId, buyerId, buyAtOriginalPrice = false }) {
    const preChat = chats.find((c) => c.id === chatId);
    if (!preChat) {
      throw new RepoError(404, "CHAT_NOT_FOUND", "Deal conversation not found.");
    }

    return withListingLock(preChat.listingId, async () => {
      const chat = chats.find((c) => c.id === chatId);
      if (!chat) {
        throw new RepoError(404, "CHAT_NOT_FOUND", "Deal conversation not found.");
      }
      if (chat.buyerId !== buyerId) {
        throw new RepoError(403, "ONLY_BUYER_CAN_PAY", "Only the buyer can initiate payment for this deal.");
      }

      const listing = listings.find((l) => l.id === chat.listingId);
      if (!listing) {
        throw new RepoError(404, "LISTING_NOT_FOUND", "Listing not found.");
      }
      if (listing.status === "Sold" || listing.status === "Rented Out") {
        throw new RepoError(400, "LISTING_CLOSED", "This listing is already sold or rented out.");
      }

      if (chat.deal?.paymentStatus === "paid" || chat.deal?.paymentStatus === "redeemed") {
        throw new RepoError(409, "DEAL_ALREADY_PAID", "Payment for this deal has already been verified.");
      }

      let agreedPrice = 0;
      if (chat.activeOffer?.status === "accepted" && Number(chat.finalAmount) > 0) {
        agreedPrice = Number(chat.finalAmount);
      } else if (buyAtOriginalPrice && Number(listing.price) > 0) {
        agreedPrice = Number(listing.price);
      } else {
        throw new RepoError(
          400,
          "OFFER_NOT_ACCEPTED",
          "Accept an offer price or pay at the original listed price to proceed."
        );
      }

      chat.deal = {
        ...(chat.deal || {}),
        buyerId: chat.buyerId,
        sellerId: chat.sellerId,
        agreedPrice,
        paymentStatus: chat.deal?.paymentStatus || "unpaid",
      };
      saveDB();

      return { chat, listing, agreedPrice };
    });
  },

  async attachPaymentOrder({ chatId, razorpayOrderId, agreedPrice = null }) {
    const chat = chats.find((c) => c.id === chatId);
    if (!chat) throw new RepoError(404, "CHAT_NOT_FOUND", "Deal conversation not found.");

    return withListingLock(chat.listingId, async () => {
      if (chat.deal?.paymentStatus === "paid" || chat.deal?.paymentStatus === "redeemed") {
        return chat.deal;
      }
      chat.deal = {
        ...(chat.deal || {}),
        buyerId: chat.buyerId,
        sellerId: chat.sellerId,
        agreedPrice: Number(agreedPrice || chat.deal?.agreedPrice || chat.finalAmount || 0),
        razorpayOrderId,
        paymentStatus: "pending_payment",
      };
      chat.updatedAt = new Date().toISOString();
      saveDB();
      return chat.deal;
    });
  },

  async getDealForVerify({ chatId = null, razorpayOrderId = null, buyerId = null } = {}) {
    const chat = chats.find(
      (c) =>
        (chatId && c.id === chatId) ||
        (razorpayOrderId && c.deal?.razorpayOrderId === razorpayOrderId)
    );
    if (!chat) return null;

    if (buyerId && chat.buyerId !== buyerId) {
      throw new RepoError(403, "ONLY_BUYER_CAN_VERIFY", "Only the buyer can verify this payment.");
    }
    if (razorpayOrderId && chat.deal?.razorpayOrderId && chat.deal.razorpayOrderId !== razorpayOrderId) {
      throw new RepoError(400, "ORDER_MISMATCH", "Razorpay order ID does not match this deal.");
    }

    const agreedPrice = Number(chat.deal?.agreedPrice || chat.finalAmount || 0);
    const alreadyPaid =
      chat.deal?.paymentStatus === "paid" || chat.deal?.paymentStatus === "redeemed";

    return {
      chat,
      deal: chat.deal || null,
      agreedPrice,
      alreadyPaid,
      buyerDeal: sanitizeDealForUser(chat.deal, chat.buyerId, chat),
      sellerDeal: sanitizeDealForUser(chat.deal, chat.sellerId, chat),
    };
  },

  async settleDealPayment({
    chatId = null,
    razorpayOrderId = null,
    paymentId = "",
    eventId = null,
    note = "Verified via Razorpay",
  }) {
    if (eventId && webhookEvents.some((e) => e.eventId === eventId)) {
      const existing = chats.find(
        (c) =>
          (chatId && c.id === chatId) ||
          (razorpayOrderId && c.deal?.razorpayOrderId === razorpayOrderId)
      );
      return {
        duplicate: true,
        alreadyPaid: true,
        chatId: existing?.id || chatId || null,
        buyerId: existing?.buyerId || null,
        sellerId: existing?.sellerId || null,
        deal: existing?.deal || null,
        buyerDeal: existing ? sanitizeDealForUser(existing.deal, existing.buyerId, existing) : null,
        sellerDeal: existing ? sanitizeDealForUser(existing.deal, existing.sellerId, existing) : null,
        message: null,
      };
    }

    const targetChat = chats.find(
      (c) =>
        (chatId && c.id === chatId) ||
        (razorpayOrderId && c.deal?.razorpayOrderId === razorpayOrderId)
    );
    if (!targetChat) {
      throw new RepoError(404, "DEAL_NOT_FOUND", "Deal not found for Razorpay order.");
    }

    return withListingLock(targetChat.listingId, async () => {
      const chat = chats.find((c) => c.id === targetChat.id);
      const now = new Date().toISOString();

      if (eventId && webhookEvents.some((e) => e.eventId === eventId)) {
        return {
          duplicate: true,
          alreadyPaid: true,
          chatId: chat.id,
          buyerId: chat.buyerId,
          sellerId: chat.sellerId,
          deal: chat.deal,
          buyerDeal: sanitizeDealForUser(chat.deal, chat.buyerId, chat),
          sellerDeal: sanitizeDealForUser(chat.deal, chat.sellerId, chat),
          message: null,
        };
      }

      if (
        chat.deal?.passCode &&
        (chat.deal?.paymentStatus === "paid" || chat.deal?.paymentStatus === "redeemed")
      ) {
        if (eventId) {
          webhookEvents.push({ eventId, chatId: chat.id, processedAt: now });
          saveDB();
        }
        return {
          duplicate: Boolean(eventId),
          alreadyPaid: true,
          chatId: chat.id,
          buyerId: chat.buyerId,
          sellerId: chat.sellerId,
          deal: chat.deal,
          buyerDeal: sanitizeDealForUser(chat.deal, chat.buyerId, chat),
          sellerDeal: sanitizeDealForUser(chat.deal, chat.sellerId, chat),
          message: null,
        };
      }

      const agreedPrice = Number(chat.deal?.agreedPrice || chat.finalAmount || 0);
      const passCode = generateCryptographicPickupCode();
      const passCodeHash = hashPickupCode(passCode);
      const qrDataPayload = `UNIMANDI-DEAL-${passCode}-${chat.id}`;
      const listing = listings.find((l) => l.id === chat.listingId) || null;
      const buyer = users.find((u) => u.id === chat.buyerId) || null;
      const nextListingStatus = listing?.type === "Rent" ? "Rented Out" : "Sold";

      if (listing) {
        listing.status = nextListingStatus;
      }
      chat.finalAmount = agreedPrice;
      if (chat.activeOffer && chat.activeOffer.status === "pending") {
        chat.activeOffer.status = "accepted";
      }

      chat.deal = {
        ...(chat.deal || {}),
        buyerId: chat.buyerId,
        sellerId: chat.sellerId,
        agreedPrice,
        razorpayOrderId: razorpayOrderId || chat.deal?.razorpayOrderId || null,
        razorpayPaymentId: paymentId || chat.deal?.razorpayPaymentId || null,
        paymentStatus: "paid",
        paidAt: now,
        passCode,
        passCodeHash,
        passStatus: "active",
        passIssuedAt: now,
        qrDataPayload,
        verificationNote: note,
      };

      const sysMsg = {
        id: `msg_sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: "system",
        type: "system",
        status: "sent",
        readAt: null,
        text: `💳 Verified payment of ₹${agreedPrice.toLocaleString("en-IN")} received! Item marked as ${nextListingStatus} & single-use Handover Pass issued to buyer.`,
        timestamp: now,
      };
      chat.messages.push(sysMsg);
      chat.updatedAt = now;

      if (eventId) {
        webhookEvents.push({ eventId, chatId: chat.id, processedAt: now });
      }
      saveDB();

      return {
        duplicate: false,
        alreadyPaid: false,
        chatId: chat.id,
        buyerId: chat.buyerId,
        sellerId: chat.sellerId,
        buyerName: buyer?.name || "Buyer",
        listing,
        listingStatus: listing?.status || nextListingStatus,
        agreedPrice,
        deal: chat.deal,
        buyerDeal: sanitizeDealForUser(chat.deal, chat.buyerId, chat),
        sellerDeal: sanitizeDealForUser(chat.deal, chat.sellerId, chat),
        message: sysMsg,
      };
    });
  },

  async redeemDealPass({ chatId, sellerId, passCode }) {
    const preChat = chats.find((c) => c.id === chatId);
    if (!preChat) {
      throw new RepoError(404, "CHAT_NOT_FOUND", "Deal conversation not found.");
    }

    return withListingLock(preChat.listingId, async () => {
      const chat = chats.find((c) => c.id === chatId);
      if (!chat) {
        throw new RepoError(404, "CHAT_NOT_FOUND", "Deal conversation not found.");
      }
      if (chat.sellerId !== sellerId) {
        throw new RepoError(403, "ONLY_SELLER_CAN_REDEEM", "Only the seller can redeem the handover pass.");
      }

      const deal = chat.deal;
      if (!deal || (deal.paymentStatus !== "paid" && deal.paymentStatus !== "redeemed") || !deal.passCodeHash) {
        throw new RepoError(
          400,
          "PASS_NOT_ISSUED",
          "Cannot redeem pass until the buyer completes verified payment."
        );
      }

      if (deal.passStatus === "redeemed" || deal.paymentStatus === "redeemed") {
        throw new RepoError(
          400,
          "PASS_ALREADY_REDEEMED",
          "This deal handover pass has already been redeemed and cannot be reused."
        );
      }

      const extracted = extractDealPassCode(passCode);
      const submittedHash = hashPickupCode(extracted);
      const storedBuf = Buffer.from(deal.passCodeHash, "utf8");
      const submittedBuf = Buffer.from(submittedHash, "utf8");
      if (!submittedHash || storedBuf.length !== submittedBuf.length || !crypto.timingSafeEqual(storedBuf, submittedBuf)) {
        throw new RepoError(400, "INVALID_PASS_CODE", "Invalid handover pass code. Check with the buyer.");
      }

      const listing = listings.find((l) => l.id === chat.listingId);
      if (!listing) {
        throw new RepoError(404, "LISTING_NOT_FOUND", "Listing not found.");
      }

      const now = new Date().toISOString();
      deal.passStatus = "redeemed";
      deal.paymentStatus = "redeemed";
      deal.redeemedAt = now;
      deal.redeemedBy = sellerId;

      const wasCompleted = Boolean(
        chat.dealConfirmation?.buyerConfirmed && chat.dealConfirmation?.sellerConfirmed
      );
      chat.dealConfirmation = {
        buyerConfirmed: true,
        sellerConfirmed: true,
        completedAt: chat.dealConfirmation?.completedAt || now,
      };

      listing.status = listing.type === "Rent" ? "Rented Out" : "Sold";

      if (!wasCompleted) {
        const buyer = users.find((u) => u.id === chat.buyerId);
        const seller = users.find((u) => u.id === chat.sellerId);
        if (buyer) buyer.dealsCount = (buyer.dealsCount || 0) + 1;
        if (seller) seller.dealsCount = (seller.dealsCount || 0) + 1;
      }

      const agreedPrice = Number(deal.agreedPrice || chat.finalAmount || listing.price || 0);
      const sysMsg = {
        id: `msg_sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: "system",
        type: "system",
        status: "sent",
        readAt: null,
        text: `🎉 Handover Pass Redeemed & Deal Sealed at ₹${agreedPrice.toLocaleString("en-IN")}! Item marked as ${listing.status}.`,
        timestamp: now,
      };
      chat.messages.push(sysMsg);
      chat.updatedAt = now;
      saveDB();

      return {
        chatId: chat.id,
        buyerId: chat.buyerId,
        sellerId: chat.sellerId,
        listing,
        listingStatus: listing.status,
        dealConfirmation: chat.dealConfirmation,
        finalAmount: agreedPrice,
        message: sysMsg,
        buyerDeal: sanitizeDealForUser(deal, chat.buyerId, chat),
        sellerDeal: sanitizeDealForUser(deal, chat.sellerId, chat),
      };
    });
  },
};

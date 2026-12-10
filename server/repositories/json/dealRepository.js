import crypto from "crypto";
import { chats, listings, users, webhookEvents, saveDB } from "../../data/store.js";
import {
  generateCryptographicPickupCode,
  hashPickupCode,
} from "../../utils/pickupCode.js";
import { extractDealPassCode, sanitizeDealForUser } from "../../utils/dealPass.js";
import { RepoError } from "../errors.js";

const CHECKOUT_RESERVATION_MS = 5 * 60 * 1000;
const REDEEM_LOCK_MS = 60 * 60 * 1000;
const MAX_FAILED_REDEEM_ATTEMPTS = 5;

const isListingReservedByOther = (listing, chatId) =>
  Boolean(
    listing?.reservedByChatId &&
      listing.reservedByChatId !== chatId &&
      listing.reservedUntil &&
      new Date(listing.reservedUntil).getTime() > Date.now()
  );

const buildConflictDealResult = (chat, listing, message) => ({
  conflictAlreadySold: true,
  duplicate: false,
  alreadyPaid: false,
  chatId: chat.id,
  buyerId: chat.buyerId,
  sellerId: chat.sellerId,
  listing,
  listingStatus: listing?.status || "Sold",
  agreedPrice: Number(chat.deal?.agreedPrice || chat.finalAmount || 0),
  paymentId: chat.deal?.razorpayPaymentId || "",
  deal: chat.deal,
  buyerDeal: sanitizeDealForUser(chat.deal, chat.buyerId, chat),
  sellerDeal: sanitizeDealForUser(chat.deal, chat.sellerId, chat),
  message,
});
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
          id: `msg_sys_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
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
          id: `msg_sys_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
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
      if (isListingReservedByOther(listing, chat.id)) {
        throw new RepoError(
          409,
          "LISTING_RESERVED",
          "Another buyer is currently completing checkout for this item. Please retry in a few minutes."
        );
      }

      if (chat.deal?.paymentStatus === "paid" || chat.deal?.paymentStatus === "redeemed") {
        throw new RepoError(409, "DEAL_ALREADY_PAID", "Payment for this deal has already been verified.");
      }

      let agreedPrice = 0;
      if (chat.activeOffer?.status === "accepted" && Number(chat.activeOffer?.amount || chat.finalAmount) > 0) {
        agreedPrice = Number(chat.activeOffer.amount || chat.finalAmount);
      } else if (buyAtOriginalPrice && Number(listing.price) > 0) {
        agreedPrice = Number(listing.price);
      } else {
        throw new RepoError(
          400,
          "OFFER_NOT_ACCEPTED",
          "Accept an offer price or pay at the original listed price to proceed."
        );
      }

      listing.reservedByChatId = chat.id;
      listing.reservedUntil = new Date(Date.now() + CHECKOUT_RESERVATION_MS).toISOString();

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

      const listing = listings.find((l) => l.id === chat.listingId) || null;
      if (listing && (listing.status === "Sold" || listing.status === "Rented Out")) {
        if (listing.reservedByChatId === chat.id) {
          listing.reservedByChatId = null;
          listing.reservedUntil = null;
        }
        chat.deal = {
          ...(chat.deal || {}),
          buyerId: chat.buyerId,
          sellerId: chat.sellerId,
          agreedPrice: Number(chat.deal?.agreedPrice || chat.finalAmount || 0),
          razorpayOrderId: razorpayOrderId || chat.deal?.razorpayOrderId || null,
          razorpayPaymentId: paymentId || chat.deal?.razorpayPaymentId || null,
          paymentStatus: "refund_required",
          refundReason: "Listing was already sold to another buyer.",
        };
        const conflictMsg = {
          id: `msg_sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          senderId: "system",
          type: "system",
          status: "sent",
          readAt: null,
          text: "⚠️ This listing was purchased by another buyer moments earlier. An automatic refund is being processed for your payment.",
          timestamp: now,
        };
        chat.messages.push(conflictMsg);
        chat.updatedAt = now;
        if (eventId) {
          webhookEvents.push({ eventId, chatId: chat.id, processedAt: now });
        }
        saveDB();
        return buildConflictDealResult(chat, listing, conflictMsg);
      }

      const agreedPrice = Number(chat.deal?.agreedPrice || chat.finalAmount || 0);
      const passCode = generateCryptographicPickupCode();
      const passCodeHash = hashPickupCode(passCode);
      const qrDataPayload = `UNIMANDI-DEAL-${passCode}-${chat.id}`;
      const buyer = users.find((u) => u.id === chat.buyerId) || null;
      const nextListingStatus = listing?.type === "Rent" ? "Rented Out" : "Sold";

      if (listing) {
        listing.status = nextListingStatus;
        listing.reservedByChatId = null;
        listing.reservedUntil = null;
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

      if (deal.redeemLockedUntil && new Date(deal.redeemLockedUntil).getTime() > Date.now()) {
        throw new RepoError(
          429,
          "REDEEM_LOCKED",
          "Too many incorrect handover pass attempts. Redemption is locked for 1 hour."
        );
      }

      const extracted = extractDealPassCode(passCode);
      const submittedHash = hashPickupCode(extracted);
      const storedBuf = Buffer.from(deal.passCodeHash, "utf8");
      const submittedBuf = Buffer.from(submittedHash, "utf8");
      if (!submittedHash || storedBuf.length !== submittedBuf.length || !crypto.timingSafeEqual(storedBuf, submittedBuf)) {
        const failed = Number(deal.failedRedeemAttempts || 0) + 1;
        deal.failedRedeemAttempts = failed;
        if (failed >= MAX_FAILED_REDEEM_ATTEMPTS) {
          deal.redeemLockedUntil = new Date(Date.now() + REDEEM_LOCK_MS).toISOString();
          saveDB();
          throw new RepoError(
            429,
            "REDEEM_LOCKED",
            "5 incorrect pass attempts reached. Handover pass redemption is locked for 1 hour."
          );
        }
        saveDB();
        throw new RepoError(400, "INVALID_PASS_CODE", "Invalid handover pass code. Check with the buyer.");
      }

      deal.failedRedeemAttempts = 0;
      deal.redeemLockedUntil = null;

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

  async markDealRefundOutcome({ chatId, refunded, refundId = null, reason = "" }) {
    const preChat = chats.find((c) => c.id === chatId);
    if (!preChat) return null;

    return withListingLock(preChat.listingId, async () => {
      const chat = chats.find((c) => c.id === chatId);
      if (!chat || !chat.deal) return null;

      chat.deal.paymentStatus = refunded ? "refunded" : "refund_required";
      if (refundId) chat.deal.refundId = refundId;
      if (reason) chat.deal.refundReason = reason;

      let msg = null;
      if (refunded) {
        const now = new Date().toISOString();
        msg = {
          id: `msg_sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          senderId: "system",
          type: "system",
          status: "sent",
          readAt: null,
          text: `💸 Automatic Razorpay refund issued${refundId ? ` (${refundId})` : ""}. Funds typically reflect within 5–7 business days.`,
          timestamp: now,
        };
        chat.messages.push(msg);
        chat.updatedAt = now;
      }

      saveDB();
      return {
        buyerDeal: sanitizeDealForUser(chat.deal, chat.buyerId, chat),
        sellerDeal: sanitizeDealForUser(chat.deal, chat.sellerId, chat),
        message: msg,
      };
    });
  },

  async releaseReservation({ chatId = null, razorpayOrderId = null }) {
    const chat = chats.find(
      (c) =>
        (chatId && c.id === chatId) ||
        (razorpayOrderId && c.deal?.razorpayOrderId === razorpayOrderId)
    );
    if (!chat) return;
    const listing = listings.find((l) => l.id === chat.listingId);
    if (listing && listing.reservedByChatId === chat.id) {
      listing.reservedByChatId = null;
      listing.reservedUntil = null;
      saveDB();
    }
  },
};

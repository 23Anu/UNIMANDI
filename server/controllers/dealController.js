import { dealRepo, chatRepo, safetyRepo } from "../repositories/index.js";
import { getIO } from "../socket.js";
import { sendError } from "../utils/errors.js";
import { razorpayService } from "../services/razorpayService.js";
import { sendPushToUser } from "../services/pushService.js";

const emitDealPassIssued = (settled) => {
  const io = getIO();
  if (!io || !settled || settled.alreadyPaid) return;

  if (settled.message && settled.chatId) {
    io.to(`chat_${settled.chatId}`).emit("new_message", {
      chatId: settled.chatId,
      message: settled.message,
      updatedAt: settled.message.timestamp,
    });
  }

  if (settled.listing && settled.listingStatus) {
    io.emit("listing_updated", settled.listing);
  }

  if (settled.buyerId && settled.buyerDeal) {
    io.to(`user_${settled.buyerId}`).emit("deal_pass_issued", {
      chatId: settled.chatId,
      deal: settled.buyerDeal,
      listing: settled.listing || null,
      listingStatus: settled.listingStatus || null,
    });
  }
  if (settled.sellerId && settled.sellerDeal) {
    io.to(`user_${settled.sellerId}`).emit("deal_pass_issued", {
      chatId: settled.chatId,
      deal: settled.sellerDeal,
      listing: settled.listing || null,
      listingStatus: settled.listingStatus || null,
    });
    io.to(`user_${settled.sellerId}`).emit("deal_payment_received", {
      chatId: settled.chatId,
      listingId: settled.listing?.id || null,
      listingTitle: settled.listing?.title || "Campus Listing",
      listingStatus: settled.listingStatus || "Sold",
      amount: Number(settled.agreedPrice || 0),
      buyerName: settled.buyerName || "Buyer",
      timestamp: settled.buyerDeal?.paidAt || new Date().toISOString(),
    });
  }

  if (settled.sellerId) {
    void sendPushToUser(settled.sellerId, {
      title: `💳 Payment Received • Item ${settled.listingStatus || "Sold"}!`,
      body: `${settled.buyerName || "Buyer"} paid ₹${Number(settled.agreedPrice || 0).toLocaleString("en-IN")} for "${settled.listing?.title || "your listing"}".`,
      chatId: settled.chatId,
    });
  }
};

export const settleVerifiedDealAndBroadcast = async (settleArgs) => {
  const settled = await dealRepo.settleDealPayment(settleArgs);

  if (settled?.conflictAlreadySold) {
    const io = getIO();
    if (io && settled.message && settled.chatId) {
      io.to(`chat_${settled.chatId}`).emit("new_message", {
        chatId: settled.chatId,
        message: settled.message,
        updatedAt: settled.message.timestamp,
      });
    }

    let refunded = false;
    let refundId = null;
    if (settled.paymentId) {
      try {
        const refundRes = await razorpayService.refundPayment(settled.paymentId, {
          amountInPaise: Math.round(Number(settled.agreedPrice || 0) * 100),
          notes: {
            kind: "p2p_deal_conflict",
            chatId: settled.chatId,
            listingId: settled.listing?.id || "",
          },
        });
        refunded = true;
        refundId = refundRes?.id || null;
      } catch (refundErr) {
        console.error(
          "CRITICAL: Automatic conflict refund failed:",
          settled.chatId,
          settled.paymentId,
          refundErr?.message || refundErr
        );
      }
    }

    const updatedOutcome = await dealRepo.markDealRefundOutcome({
      chatId: settled.chatId,
      refunded,
      refundId,
      reason: refunded
        ? "Item sold to another buyer; Razorpay refund issued automatically."
        : "Item sold to another buyer; automatic refund failed and requires manual ops review.",
    });

    if (io && settled.buyerId) {
      io.to(`user_${settled.buyerId}`).emit("deal_refund_updated", {
        chatId: settled.chatId,
        deal: updatedOutcome?.buyerDeal || settled.buyerDeal,
        refundStatus: refunded ? "refunded" : "refund_required",
      });
      if (updatedOutcome?.message) {
        io.to(`chat_${settled.chatId}`).emit("new_message", {
          chatId: settled.chatId,
          message: updatedOutcome.message,
          updatedAt: updatedOutcome.message.timestamp,
        });
      }
    }

    return {
      ...settled,
      refunded,
      refundId,
      buyerDeal: updatedOutcome?.buyerDeal || settled.buyerDeal,
      sellerDeal: updatedOutcome?.sellerDeal || settled.sellerDeal,
    };
  }

  emitDealPassIssued(settled);
  return settled;
};

// Server-side payment creation using stored agreedPrice or original listing.price
export const createDealPaymentOrder = async (req, res) => {
  try {
    const { chatId } = req.params;
    const buyerId = req.user.id;
    const { buyAtOriginalPrice = false } = req.body || {};

    const { chat, listing, agreedPrice } = await dealRepo.preparePaymentOrder({
      chatId,
      buyerId,
      buyAtOriginalPrice: Boolean(buyAtOriginalPrice),
    });

    const amountInPaise = Math.round(agreedPrice * 100);
    const created = await razorpayService.createOrder({
      amountInPaise,
      currency: "INR",
      receipt: `deal_${chat.id}`.slice(0, 40),
      notes: {
        kind: "p2p_deal",
        chatId: chat.id,
        listingId: listing.id,
        buyerId: chat.buyerId,
        sellerId: chat.sellerId,
      },
    });

    if (!created) {
      return sendError(
        res,
        503,
        "PAYMENT_GATEWAY_UNAVAILABLE",
        "Online Razorpay payments are not configured on the server."
      );
    }

    await dealRepo.attachPaymentOrder({
      chatId: chat.id,
      razorpayOrderId: created.order.id,
      agreedPrice,
    });

    return res.json({
      success: true,
      keyId: created.keyId,
      chatId: chat.id,
      razorpayOrderId: created.order.id,
      amount: created.order.amount,
      currency: created.order.currency || "INR",
      agreedPrice,
    });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    console.error("Create deal payment order error:", err?.message || "unknown error");
    return sendError(res, 502, "PAYMENT_INIT_FAILED", "Could not initiate deal payment order.");
  }
};

// Verify Razorpay signature + fetch payment from Razorpay to confirm status, order_id, amount
export const verifyDealPayment = async (req, res) => {
  try {
    const { chatId } = req.params;
    const buyerId = req.user.id;
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;

    const existing = await dealRepo.getDealForVerify({
      chatId,
      razorpayOrderId,
      buyerId,
    });
    if (!existing) {
      return sendError(res, 404, "DEAL_NOT_FOUND", "Deal order not found.");
    }

    if (existing.alreadyPaid) {
      return res.json({
        success: true,
        alreadyPaid: true,
        deal: existing.buyerDeal,
      });
    }

    const { keySecret } = razorpayService.getConfig();
    const isValidSig = razorpayService.verifyPaymentSignature(
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      keySecret
    );
    if (!isValidSig) {
      return sendError(
        res,
        400,
        "INVALID_PAYMENT_SIGNATURE",
        "Payment signature verification failed."
      );
    }

    const payment = await razorpayService.fetchPayment(razorpayPaymentId);
    const expectedPaise = Math.round(existing.agreedPrice * 100);
    if (
      !payment ||
      payment.order_id !== razorpayOrderId ||
      Number(payment.amount) !== expectedPaise ||
      (payment.currency && payment.currency !== "INR")
    ) {
      return sendError(
        res,
        400,
        "PAYMENT_DETAILS_MISMATCH",
        "Fetched Razorpay payment order or amount does not match this deal."
      );
    }

    if (payment.status !== "captured") {
      return sendError(
        res,
        409,
        "PAYMENT_NOT_CAPTURED",
        `Payment status is "${payment.status}". Handover pass unlocks only after capture.`
      );
    }

    const settled = await settleVerifiedDealAndBroadcast({
      chatId: existing.chat.id,
      razorpayOrderId,
      paymentId: razorpayPaymentId,
      note: "Razorpay signature + payments.fetch verified",
    });

    if (settled.conflictAlreadySold) {
      return res.status(409).json({
        error: {
          code: "LISTING_ALREADY_SOLD",
          message: settled.refunded
            ? "This item was just sold to another buyer. Your payment has been automatically refunded."
            : "This item was just sold to another buyer. Refund is pending; contact support with your payment ID.",
        },
        refundStatus: settled.refunded ? "refunded" : "refund_required",
        refundId: settled.refundId || null,
        deal: settled.buyerDeal,
      });
    }

    return res.json({
      success: true,
      alreadyPaid: Boolean(settled.alreadyPaid),
      deal: settled.buyerDeal,
      listing: settled.listing || null,
      listingStatus: settled.listingStatus || null,
    });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    console.error("Verify deal payment error:", err?.message || "unknown error");
    return sendError(res, 500, "PAYMENT_VERIFY_ERROR", "Failed to verify deal payment.");
  }
};

// Idempotent Razorpay Webhook handler (raw body HMAC verified) for P2P deals
export const handleDealWebhookEvent = async ({ eventType, paymentEntity, orderEntity, eventId }) => {
  if (eventType === "payment.failed") {
    const failedOrderId = paymentEntity?.order_id || orderEntity?.id || null;
    if (failedOrderId) {
      await dealRepo.releaseReservation({ razorpayOrderId: failedOrderId });
      return { handled: true, ignored: true };
    }
    return { handled: false, ignored: true };
  }

  if (eventType !== "payment.captured" && eventType !== "order.paid") {
    return { handled: false, ignored: true };
  }

  const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id || null;
  const paymentId = paymentEntity?.id || "";
  if (!razorpayOrderId) return { handled: false, ignored: true };

  const target = await dealRepo.getDealForVerify({ razorpayOrderId });
  if (!target) return { handled: false, notFound: true };

  if (eventType === "payment.captured" && paymentEntity) {
    if (paymentEntity.status && paymentEntity.status !== "captured") {
      return { handled: true, ignored: true };
    }
    if (paymentEntity.currency && paymentEntity.currency !== "INR") {
      throw Object.assign(new Error("Webhook payment currency mismatch."), {
        status: 400,
        code: "WEBHOOK_CURRENCY_MISMATCH",
      });
    }
    const expectedPaise = Math.round(target.agreedPrice * 100);
    if (paymentEntity.amount !== undefined && Number(paymentEntity.amount) !== expectedPaise) {
      throw Object.assign(new Error("Webhook payment amount mismatch."), {
        status: 400,
        code: "WEBHOOK_AMOUNT_MISMATCH",
      });
    }
  }

  const settled = await settleVerifiedDealAndBroadcast({
    chatId: target.chat.id,
    razorpayOrderId,
    paymentId,
    eventId,
    note: `Confirmed via Razorpay webhook (${eventType})`,
  });

  return {
    handled: true,
    duplicate: Boolean(settled.duplicate || settled.alreadyPaid),
    deal: settled.sellerDeal,
  };
};

export const dealRazorpayWebhook = async (req, res) => {
  try {
    const { webhookSecret } = razorpayService.getConfig();
    if (!webhookSecret) {
      return sendError(
        res,
        503,
        "WEBHOOK_NOT_CONFIGURED",
        "Razorpay webhook secret is not configured."
      );
    }

    const signature = req.headers["x-razorpay-signature"];
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));

    if (!razorpayService.verifyWebhookSignature(rawBody, signature, webhookSecret)) {
      return sendError(res, 400, "INVALID_WEBHOOK_SIGNATURE", "Invalid webhook signature.");
    }

    let payload;
    try {
      payload = JSON.parse(rawBody.toString("utf8"));
    } catch {
      return sendError(res, 400, "INVALID_WEBHOOK_PAYLOAD", "Invalid webhook JSON payload.");
    }
    const eventType = payload?.event || "";
    const paymentEntity = payload?.payload?.payment?.entity;
    const orderEntity = payload?.payload?.order?.entity;
    const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id || null;
    const paymentId = paymentEntity?.id || "";
    const eventId = String(
      req.headers["x-razorpay-event-id"] || `${eventType}:${paymentId || razorpayOrderId || "unknown"}`
    );

    const outcome = await handleDealWebhookEvent({
      eventType,
      paymentEntity,
      orderEntity,
      eventId,
    });

    return res.json({
      received: true,
      duplicate: Boolean(outcome.duplicate),
      ignored: Boolean(outcome.ignored),
    });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    console.error("Deal Razorpay webhook error:", err?.message || "unknown error");
    return sendError(res, 500, "WEBHOOK_ERROR", "Failed to process deal webhook.");
  }
};

// Seller single-use handover pass redemption -> marks listing Sold
export const redeemDealPass = async (req, res) => {
  try {
    const { chatId } = req.params;
    const { passCode } = req.body;

    const result = await dealRepo.redeemDealPass({
      chatId,
      sellerId: req.user.id,
      passCode,
    });

    const io = getIO();
    if (io) {
      if (result.message) {
        io.to(`chat_${result.chatId}`).emit("new_message", {
          chatId: result.chatId,
          message: result.message,
          updatedAt: result.message.timestamp,
        });
      }
      io.to(`user_${result.buyerId}`).emit("deal_pass_redeemed", {
        chatId: result.chatId,
        deal: result.buyerDeal,
        listingStatus: result.listingStatus,
        listing: result.listing,
        dealConfirmation: result.dealConfirmation,
      });
      io.to(`user_${result.sellerId}`).emit("deal_pass_redeemed", {
        chatId: result.chatId,
        deal: result.sellerDeal,
        listingStatus: result.listingStatus,
        listing: result.listing,
        dealConfirmation: result.dealConfirmation,
      });
      io.to(`chat_${result.chatId}`).emit("deal_status_updated", {
        chatId: result.chatId,
        dealConfirmation: result.dealConfirmation,
        isBothConfirmed: true,
        listingStatus: result.listingStatus,
        listing: result.listing,
        finalAmount: result.finalAmount,
      });
      io.emit("listing_updated", result.listing);
    }

    return res.json({
      success: true,
      deal: result.sellerDeal,
      listingStatus: result.listingStatus,
      listing: result.listing,
      dealConfirmation: result.dealConfirmation,
      message: result.message,
    });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    console.error("Redeem deal pass error:", err?.message || "unknown error");
    return sendError(res, 500, "REDEEM_ERROR", "Failed to redeem deal pass.");
  }
};

// Transactional Two-Sided Deal Confirmation (kept for compatibility)
export const confirmDeal = async (req, res) => {
  try {
    const { listingId } = req.params;
    const { chatId, agreedPrice = null } = req.body;

    if (chatId) {
      const chat = await chatRepo.findById(chatId);
      if (chat && (chat.buyerId === req.user.id || chat.sellerId === req.user.id)) {
        const peerId = chat.buyerId === req.user.id ? chat.sellerId : chat.buyerId;
        if (await safetyRepo.isBlockedBetween(req.user.id, peerId)) {
          return sendError(
            res,
            403,
            "USER_BLOCKED",
            "Deal confirmation is disabled because one of you has blocked the other."
          );
        }
      }
    }

    const result = await dealRepo.confirmDeal({
      listingId,
      chatId,
      userId: req.user.id,
      agreedPrice,
    });

    const io = getIO();
    if (io) {
      io.to(`chat_${result.chatId}`).emit("deal_status_updated", {
        chatId: result.chatId,
        dealConfirmation: result.dealConfirmation,
        isBothConfirmed: result.isBothConfirmed,
        listingStatus: result.listingStatus,
        listing: result.listing,
        finalAmount: result.finalAmount,
      });
      if (result.isBothConfirmed) {
        io.emit("listing_updated", result.listing);
      }
    }

    return res.json({
      success: true,
      isBothConfirmed: result.isBothConfirmed,
      dealConfirmation: result.dealConfirmation,
      listingStatus: result.listingStatus,
      finalAmount: result.finalAmount,
      message: result.isBothConfirmed
        ? "Deal fully completed by both sides! Rating unlocked."
        : "Your confirmation received! Waiting for the other party to confirm.",
    });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    console.error("Deal confirm error:", err);
    return sendError(res, 500, "DEAL_ERROR", "Failed to confirm deal.");
  }
};

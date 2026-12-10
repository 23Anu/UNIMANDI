import { storeRepo, userRepo } from "../repositories/index.js";
import { sendError } from "../utils/errors.js";
import {
  razorpayService,
  verifyRazorpaySignature,
  verifyRazorpayWebhookSignature,
} from "../services/razorpayService.js";
import { handleDealWebhookEvent } from "./dealController.js";

const getRazorpayConfig = () => razorpayService.getConfig();
const getRazorpay = () => razorpayService.getClient();

export { verifyRazorpaySignature, verifyRazorpayWebhookSignature };

export const getProducts = async (req, res) => {
  const queryParams = req.validated?.query || req.query;
  const items = await storeRepo.listProducts(queryParams);
  if (typeof res.setHeader === "function") {
    res.setHeader("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
  }
  return res.json({ products: items, total: items.length });
};

export const createProduct = async (req, res) => {
  const product = await storeRepo.createProduct(req.body);
  return res.status(201).json({ success: true, product });
};

export const updateProduct = async (req, res) => {
  try {
    const product = await storeRepo.updateProduct(req.params.id, req.body);
    return res.json({ success: true, product });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    throw err;
  }
};

export const getOrders = async (req, res) => {
  const { studentId, status } = req.validated?.query || req.query;
  const isStaff = req.user.role === "merchant" || req.user.role === "admin";
  const effectiveStudentId = isStaff ? studentId : req.user.id;

  const filtered = await storeRepo.listOrders({ studentId: effectiveStudentId, status });
  return res.json({ orders: filtered, total: filtered.length });
};

// 1. Server-Priced Razorpay Order Creation
export const createPaymentOrder = async (req, res) => {
  try {
    const studentId = req.user.id;
    const { items, pickupSlot } = req.body;

    const rzp = getRazorpay();
    const { keyId } = getRazorpayConfig();
    if (!rzp || !keyId) {
      return sendError(
        res,
        503,
        "PAYMENT_GATEWAY_UNAVAILABLE",
        "Online Razorpay payments are not configured on the server."
      );
    }

    const { pricedItems, totalAmount } = await storeRepo.calculateOrderFromItems(items);
    const studentUser = await userRepo.findById(studentId);

    const pendingOrder = await storeRepo.createPendingOrder({
      studentId,
      studentName: studentUser?.name || "Campus Student",
      studentRoll: studentUser?.rollNo || "",
      studentBranch: studentUser?.branch || "",
      items: pricedItems,
      totalAmount,
      paymentMethod: "Razorpay",
      pickupSlot,
      note: "Razorpay checkout initiated",
    });

    const amountInPaise = Math.round(totalAmount * 100);
    const rzpOrder = await rzp.orders.create({
      amount: amountInPaise,
      currency: "INR",
      receipt: pendingOrder.id,
      notes: {
        orderId: pendingOrder.id,
        studentId,
      },
    });

    await storeRepo.attachRazorpayOrderId(pendingOrder.id, rzpOrder.id);

    return res.json({
      success: true,
      mode: "live_razorpay",
      keyId,
      orderId: pendingOrder.id,
      razorpayOrderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      totalAmount,
    });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    console.error("Create payment order error:", err?.message || "unknown error");
    return sendError(res, 502, "PAYMENT_INIT_FAILED", "Could not initiate payment order.");
  }
};

// 2. Verify Razorpay Payment Signature -> Mark Paid & Generate Pickup Code
export const verifyPayment = async (req, res) => {
  try {
    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;
    const { keySecret } = getRazorpayConfig();

    const existingOrder = await storeRepo.findOrderById(orderId);
    if (!existingOrder) {
      return sendError(res, 404, "ORDER_NOT_FOUND", "Order not found.");
    }

    if (existingOrder.studentId !== req.user.id && req.user.role !== "admin") {
      return sendError(res, 403, "FORBIDDEN", "You cannot verify another student's order.");
    }

    if (existingOrder.razorpayOrderId !== razorpayOrderId) {
      return sendError(res, 400, "ORDER_MISMATCH", "Razorpay order ID does not match this order.");
    }

    const isValidSig = verifyRazorpaySignature(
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
    const expectedPaise = Math.round(Number(existingOrder.totalAmount || 0) * 100);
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
        "Fetched Razorpay payment order or amount does not match this order."
      );
    }
    if (payment.status !== "captured") {
      return sendError(
        res,
        409,
        "PAYMENT_NOT_CAPTURED",
        `Payment status is "${payment.status}". Confirmation requires captured status.`
      );
    }

    const result = await storeRepo.finalizePaidOrder({
      orderId: existingOrder.id,
      razorpayOrderId,
      paymentId: razorpayPaymentId,
      note: "Razorpay HMAC + payments.fetch verified",
    });

    return res.json({
      success: true,
      order: result.order,
      alreadyPaid: Boolean(result.alreadyPaid),
    });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    console.error("Verify payment error:", err?.message || "unknown error");
    return sendError(res, 500, "PAYMENT_VERIFY_ERROR", "Failed to verify payment.");
  }
};

// 3. Idempotent Razorpay Webhook (raw body HMAC verified)
export const razorpayWebhook = async (req, res) => {
  try {
    const { webhookSecret } = getRazorpayConfig();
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

    if (!verifyRazorpayWebhookSignature(rawBody, signature, webhookSecret)) {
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
    const paidAmountPaise = paymentEntity?.amount ?? orderEntity?.amount_paid ?? null;
    const currency = paymentEntity?.currency || orderEntity?.currency || null;
    const paymentStatus = eventType === "payment.captured" ? paymentEntity?.status || null : null;
    const eventId =
      req.headers["x-razorpay-event-id"] ||
      `${eventType}:${paymentId || razorpayOrderId || "unknown"}`;

    if (eventType === "payment.failed") {
      if (razorpayOrderId && (paymentEntity?.notes?.kind === "p2p_deal" || orderEntity?.notes?.kind === "p2p_deal")) {
        await handleDealWebhookEvent({
          eventType,
          paymentEntity,
          orderEntity,
          eventId: String(eventId),
        });
      }
      return res.json({ received: true, ignored: true });
    }

    if (eventType === "payment.captured" || eventType === "order.paid") {
      if (!razorpayOrderId) {
        return res.json({ received: true, ignored: true });
      }

      if (paymentEntity?.notes?.kind === "p2p_deal" || orderEntity?.notes?.kind === "p2p_deal") {
        const dealOutcome = await handleDealWebhookEvent({
          eventType,
          paymentEntity,
          orderEntity,
          eventId: String(eventId),
        });
        return res.json({
          received: true,
          duplicate: Boolean(dealOutcome.duplicate),
          ignored: Boolean(dealOutcome.ignored),
        });
      }

      let result;
      try {
        result = await storeRepo.finalizePaidOrder({
          razorpayOrderId,
          paymentId,
          eventId: String(eventId),
          paidAmountPaise,
          currency,
          paymentStatus,
          note: `Confirmed via Razorpay webhook (${eventType})`,
        });
      } catch (storeErr) {
        if (storeErr?.code === "ORDER_NOT_FOUND") {
          const dealOutcome = await handleDealWebhookEvent({
            eventType,
            paymentEntity,
            orderEntity,
            eventId: String(eventId),
          });
          if (dealOutcome.handled) {
            return res.json({
              received: true,
              duplicate: Boolean(dealOutcome.duplicate),
              ignored: Boolean(dealOutcome.ignored),
            });
          }
        }
        throw storeErr;
      }

      return res.json({
        received: true,
        duplicate: Boolean(result.duplicate || result.alreadyPaid),
        orderId: result.order?.id || null,
      });
    }

    return res.json({ received: true, ignored: true });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    console.error("Webhook processing error:", err?.message || "unknown error");
    return sendError(res, 500, "WEBHOOK_ERROR", "Failed to process webhook.");
  }
};

// 4. Pay at Counter (UPI) — Creates pending_payment order WITHOUT trusted pickup code
export const createOrder = async (req, res) => {
  try {
    const studentId = req.user.id;
    const { items, pickupSlot } = req.body;

    const { pricedItems, totalAmount } = await storeRepo.calculateOrderFromItems(items);
    const studentUser = await userRepo.findById(studentId);

    const pendingOrder = await storeRepo.createPendingOrder({
      studentId,
      studentName: studentUser?.name || "Campus Student",
      studentRoll: studentUser?.rollNo || "",
      studentBranch: studentUser?.branch || "",
      items: pricedItems,
      totalAmount,
      paymentMethod: "Pay at Counter (UPI)",
      pickupSlot,
      note: "Awaiting UPI payment confirmation at SAC counter",
    });

    return res.status(201).json({ success: true, order: pendingOrder });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    console.error("Create counter order error:", err?.message || "unknown error");
    return sendError(res, 500, "ORDER_CREATE_ERROR", "Failed to create order.");
  }
};

// 5. Merchant Confirms Counter UPI Payment -> Atomically decrements stock & issues pickup code
export const confirmCounterPayment = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await storeRepo.finalizePaidOrder({
      orderId: id,
      paymentId: `counter_upi_${Date.now()}`,
      note: `Counter UPI payment confirmed by merchant (${req.user.id})`,
    });

    return res.json({
      success: true,
      order: result.order,
      message: `Payment confirmed for #${result.order.pickupCode}.`,
    });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    console.error("Confirm counter payment error:", err?.message || "unknown error");
    return sendError(res, 500, "CONFIRM_PAYMENT_ERROR", "Failed to confirm counter payment.");
  }
};

// 6. Merchant SAC Counter Verifies Pickup Pass (Single-use: ready -> picked_up)
export const verifyPickup = async (req, res) => {
  try {
    const { id } = req.params;
    const { pickupCode, qrPayload } = req.body;

    const order = await storeRepo.verifyPickup({ id, pickupCode, qrPayload });
    return res.json({
      success: true,
      message: `Order #${order.pickupCode} verified! Handed over to ${order.studentName} (${order.studentRoll}). Total: ₹${order.totalAmount}`,
      order,
    });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    console.error("Pickup verify error:", err?.message || "unknown error");
    return sendError(res, 500, "PICKUP_VERIFY_ERROR", "Failed to verify pickup.");
  }
};

// 7. Merchant Cancel / Refund Order (Restores stock if already decremented)
export const cancelOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason, refund = false } = req.body;

    const existing = await storeRepo.findOrderById(id);
    if (!existing) {
      return sendError(res, 404, "ORDER_NOT_FOUND", "Order not found.");
    }

    let refundId = null;
    if (refund && existing.paymentMethod === "Razorpay" && existing.paymentId) {
      const rzp = getRazorpay();
      if (!rzp) {
        return sendError(
          res,
          503,
          "PAYMENT_GATEWAY_UNAVAILABLE",
          "Cannot issue online Razorpay refund while gateway is not configured."
        );
      }
      try {
        const refundRes = await rzp.payments.refund(existing.paymentId, {
          amount: Math.round(existing.totalAmount * 100),
          notes: { orderId: existing.id, reason: reason || "Merchant refund" },
        });
        refundId = refundRes?.id || null;
      } catch (rzpErr) {
        console.error("Razorpay refund failed:", rzpErr?.message || "refund error");
        return sendError(
          res,
          502,
          "REFUND_FAILED",
          "Razorpay refund failed; order status and stock were not modified."
        );
      }
    }

    const updated = await storeRepo.cancelOrRefundOrder({
      id: existing.id,
      reason: reason || (refund ? "Refunded by store operator" : "Cancelled by store operator"),
      refund: Boolean(refund),
      refundId,
    });

    return res.json({
      success: true,
      order: updated,
      message: `Order ${updated.status} successfully.`,
    });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    console.error("Cancel order error:", err?.message || "unknown error");
    return sendError(res, 500, "CANCEL_ORDER_ERROR", "Failed to cancel/refund order.");
  }
};

// 8. Merchant Mark Order Ready for Counter Pickup
export const markOrderReady = async (req, res) => {
  try {
    const order = await storeRepo.markOrderReady(
      req.params.id,
      `Marked ready for pickup by merchant (${req.user.id})`
    );
    return res.json({
      success: true,
      order,
      message: `Order #${order.pickupCode || order.id} marked ready for pickup.`,
    });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    return sendError(res, 500, "READY_ORDER_ERROR", "Failed to mark order ready.");
  }
};

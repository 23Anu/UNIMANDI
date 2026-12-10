import Razorpay from "razorpay";
import crypto from "crypto";

const timingSafeHexEqual = (aHex, bHex) => {
  if (!aHex || !bHex || typeof aHex !== "string" || typeof bHex !== "string") return false;
  const bufA = Buffer.from(aHex, "utf8");
  const bufB = Buffer.from(bHex, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

let cachedClient = null;
let cachedKeyPair = "";

export const getRazorpayConfig = () => ({
  keyId: process.env.RAZORPAY_KEY_ID || "",
  keySecret: process.env.RAZORPAY_KEY_SECRET || "",
  webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || "",
});

export const getRazorpayClient = () => {
  const { keyId, keySecret } = getRazorpayConfig();
  if (!keyId || !keySecret) return null;
  const pair = `${keyId}:${keySecret}`;
  if (!cachedClient || cachedKeyPair !== pair) {
    cachedClient = new Razorpay({ key_id: keyId, key_secret: keySecret });
    cachedKeyPair = pair;
  }
  return cachedClient;
};

export const verifyRazorpaySignature = (
  razorpayOrderId,
  razorpayPaymentId,
  signature,
  secret = getRazorpayConfig().keySecret
) => {
  if (!secret || !razorpayOrderId || !razorpayPaymentId || !signature) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest("hex");
  return timingSafeHexEqual(expected, signature);
};

export const verifyRazorpayWebhookSignature = (
  rawBodyBuffer,
  signature,
  webhookSecret = getRazorpayConfig().webhookSecret
) => {
  if (!webhookSecret || !rawBodyBuffer || !signature) return false;
  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBodyBuffer)
    .digest("hex");
  return timingSafeHexEqual(expected, signature);
};

export const razorpayService = {
  getConfig: getRazorpayConfig,
  getClient: getRazorpayClient,

  async createOrder({ amountInPaise, currency = "INR", receipt, notes = {}, paymentCapture = 1 }) {
    const client = getRazorpayClient();
    const { keyId } = getRazorpayConfig();
    if (!client || !keyId) {
      return null;
    }
    const order = await client.orders.create({
      amount: Math.round(amountInPaise),
      currency,
      receipt,
      payment_capture: paymentCapture,
      notes,
    });
    return { order, keyId };
  },

  async fetchPayment(paymentId) {
    const client = getRazorpayClient();
    if (!client) {
      throw Object.assign(new Error("Razorpay gateway is not configured."), {
        status: 503,
        code: "PAYMENT_GATEWAY_UNAVAILABLE",
      });
    }
    return client.payments.fetch(paymentId);
  },

  async refundPayment(paymentId, { amountInPaise = null, notes = {} } = {}) {
    const client = getRazorpayClient();
    if (!client) {
      throw Object.assign(new Error("Razorpay gateway is not configured."), {
        status: 503,
        code: "PAYMENT_GATEWAY_UNAVAILABLE",
      });
    }
    if (!paymentId) {
      throw Object.assign(new Error("Missing paymentId for refund."), {
        status: 400,
        code: "MISSING_PAYMENT_ID",
      });
    }
    const payload = { notes };
    if (amountInPaise && Number(amountInPaise) > 0) {
      payload.amount = Math.round(Number(amountInPaise));
    }
    return client.payments.refund(paymentId, payload);
  },

  verifyPaymentSignature: verifyRazorpaySignature,
  verifyWebhookSignature: verifyRazorpayWebhookSignature,
};

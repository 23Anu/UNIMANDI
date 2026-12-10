import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_FILE = path.join(__dirname, "../data/campus_db.json");
const originalSnapshot = fs.existsSync(DB_FILE) ? fs.readFileSync(DB_FILE, "utf-8") : null;

const restoreSnapshot = () => {
  if (originalSnapshot !== null) {
    fs.writeFileSync(DB_FILE, originalSnapshot, "utf-8");
  }
};

const signPayment = (rzpOrderId, rzpPaymentId, secret) =>
  crypto.createHmac("sha256", secret).update(`${rzpOrderId}|${rzpPaymentId}`).digest("hex");

const signWebhook = (rawBody, secret) =>
  crypto.createHmac("sha256", secret).update(rawBody).digest("hex");

try {
  process.env.DB_DRIVER = "json";
  process.env.RAZORPAY_KEY_ID = "rzp_test_unit_key";
  process.env.RAZORPAY_KEY_SECRET = "unit_test_razorpay_secret_12345";
  process.env.RAZORPAY_WEBHOOK_SECRET = "unit_test_webhook_secret_12345";

  const { storeRepo, userRepo } = await import("../repositories/index.js");
  const { razorpayService } = await import("../services/razorpayService.js");
  const {
    verifyRazorpaySignature,
    verifyRazorpayWebhookSignature,
    verifyPayment,
    razorpayWebhook,
    createOrder,
    confirmCounterPayment,
    verifyPickup,
    cancelOrder,
  } = await import("../controllers/storeController.js");

  const makeRes = () => {
    const out = { statusCode: 200, body: null };
    return {
      status(code) {
        out.statusCode = code;
        return this;
      },
      json(payload) {
        out.body = payload;
        return out;
      },
      _out: out,
    };
  };

  // Seed student, merchant, and product
  const student = await userRepo.create({
    id: `p3_stu_${Date.now()}`,
    name: "Phase3 Student",
    email: `p3stu_${Date.now()}@campus.edu`,
    role: "student",
    isVerified: true,
  });
  const merchant = await userRepo.create({
    id: `p3_merch_${Date.now()}`,
    name: "Phase3 Merchant",
    email: `p3merch_${Date.now()}@campus.edu`,
    role: "merchant",
    isVerified: true,
  });

  const prod = await storeRepo.createProduct({
    name: "Phase 3 Scientific Calculator",
    category: "Electronics & Tech",
    price: 1000,
    stockCount: 10,
  });

  // 1. Price tampering check: calculateOrderFromItems ignores any client price and reads DB price
  const calc = await storeRepo.calculateOrderFromItems([
    { productId: prod.id, quantity: 2, price: 1 },
  ]);
  assert.equal(calc.totalAmount, 2000, "Server must calculate total from DB price (2 * 1000)");

  // Out of stock check
  await assert.rejects(
    () => storeRepo.calculateOrderFromItems([{ productId: prod.id, quantity: 99 }]),
    (err) => err.code === "INSUFFICIENT_STOCK"
  );
  console.log("PASS: Server-side pricing ignores tampered prices & enforces stock limits");

  // 2. Razorpay signature verification (reject forged, accept valid)
  const rzpOrderId = `order_rzp_${Date.now()}`;
  const pendingRzpOrder = await storeRepo.createPendingOrder({
    studentId: student.id,
    studentName: student.name,
    items: calc.pricedItems,
    totalAmount: calc.totalAmount,
    paymentMethod: "Razorpay",
    razorpayOrderId: rzpOrderId,
  });
  assert.equal(pendingRzpOrder.pickupCode, null, "Pending order must not have pickupCode");

  // Forged signature -> 400 INVALID_PAYMENT_SIGNATURE
  const forgedRes = makeRes();
  await verifyPayment(
    {
      user: { id: student.id, role: "student" },
      body: {
        orderId: pendingRzpOrder.id,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: "pay_forged_123",
        razorpaySignature: "0000deadbeef",
      },
    },
    forgedRes
  );
  assert.equal(forgedRes._out.statusCode, 400);
  assert.equal(forgedRes._out.body.error.code, "INVALID_PAYMENT_SIGNATURE");

  // Stock must be unchanged (still 10)
  let productsNow = await storeRepo.listProducts({});
  assert.equal(productsNow.find((p) => p.id === prod.id).stockCount, 10);

  // Valid signature -> marks paid -> ready, generates crypto pickup code, decrements stock
  const validPaymentId = "pay_valid_123";
  const validSig = signPayment(rzpOrderId, validPaymentId, process.env.RAZORPAY_KEY_SECRET);
  assert.equal(
    verifyRazorpaySignature(rzpOrderId, validPaymentId, validSig, process.env.RAZORPAY_KEY_SECRET),
    true
  );

  const validRes = makeRes();
  const origFetchPayment = razorpayService.fetchPayment;
  razorpayService.fetchPayment = async () => ({
    id: validPaymentId,
    order_id: rzpOrderId,
    amount: 200000,
    currency: "INR",
    status: "captured",
  });
  try {
    await verifyPayment(
      {
        user: { id: student.id, role: "student" },
        body: {
          orderId: pendingRzpOrder.id,
          razorpayOrderId: rzpOrderId,
          razorpayPaymentId: validPaymentId,
          razorpaySignature: validSig,
        },
      },
      validRes
    );
  } finally {
    razorpayService.fetchPayment = origFetchPayment;
  }
  assert.equal(validRes._out.statusCode, 200);
  const finalizedOrder = validRes._out.body.order;
  assert.equal(finalizedOrder.status, "ready");
  assert.equal(finalizedOrder.paymentStatus, "paid");
  assert.match(finalizedOrder.pickupCode, /^UM-[0-9A-F]{8,16}$/);
  assert.equal(finalizedOrder.statusHistory.length, 3); // pending_payment -> paid -> ready

  productsNow = await storeRepo.listProducts({});
  assert.equal(productsNow.find((p) => p.id === prod.id).stockCount, 8);
  console.log("PASS: Forged signature rejected; valid signature pays order, decrements stock & issues crypto code");

  // 3. Single-use pickup code verification
  const pickupRes1 = makeRes();
  await verifyPickup(
    {
      user: { id: merchant.id, role: "merchant" },
      params: { id: "verify" },
      body: { pickupCode: finalizedOrder.pickupCode },
    },
    pickupRes1
  );
  assert.equal(pickupRes1._out.statusCode, 200);
  assert.equal(pickupRes1._out.body.order.status, "picked_up");

  const pickupRes2 = makeRes();
  await verifyPickup(
    {
      user: { id: merchant.id, role: "merchant" },
      params: { id: "verify" },
      body: { pickupCode: finalizedOrder.pickupCode },
    },
    pickupRes2
  );
  assert.equal(pickupRes2._out.statusCode, 400);
  assert.equal(pickupRes2._out.body.error.code, "ORDER_ALREADY_PICKED_UP");
  console.log("PASS: Used pickup code cannot be reused");

  // 4. Razorpay webhook verification & idempotency
  const whOrderRzpId = `order_wh_${Date.now()}`;
  const whPending = await storeRepo.createPendingOrder({
    studentId: student.id,
    studentName: student.name,
    items: [{ productId: prod.id, name: prod.name, price: 1000, quantity: 3 }],
    totalAmount: 3000,
    paymentMethod: "Razorpay",
    razorpayOrderId: whOrderRzpId,
  });

  const whPayloadBuf = Buffer.from(
    JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_wh_999", order_id: whOrderRzpId } } },
    }),
    "utf8"
  );

  // Bad webhook sig -> 400
  const badWhRes = makeRes();
  await razorpayWebhook(
    {
      headers: { "x-razorpay-signature": "bad_sig", "x-razorpay-event-id": "evt_1" },
      body: whPayloadBuf,
    },
    badWhRes
  );
  assert.equal(badWhRes._out.statusCode, 400);

  // Valid webhook -> finalizes & decrements stock (8 -> 5)
  const whSig = signWebhook(whPayloadBuf, process.env.RAZORPAY_WEBHOOK_SECRET);
  assert.equal(
    verifyRazorpayWebhookSignature(whPayloadBuf, whSig, process.env.RAZORPAY_WEBHOOK_SECRET),
    true
  );

  const whRes1 = makeRes();
  await razorpayWebhook(
    {
      headers: { "x-razorpay-signature": whSig, "x-razorpay-event-id": "evt_1" },
      body: whPayloadBuf,
    },
    whRes1
  );
  assert.equal(whRes1._out.statusCode, 200);
  assert.equal(whRes1._out.body.duplicate, false);

  productsNow = await storeRepo.listProducts({});
  assert.equal(productsNow.find((p) => p.id === prod.id).stockCount, 5);

  // Replay exact same webhook -> duplicate=true, stock remains 5!
  const whRes2 = makeRes();
  await razorpayWebhook(
    {
      headers: { "x-razorpay-signature": whSig, "x-razorpay-event-id": "evt_1" },
      body: whPayloadBuf,
    },
    whRes2
  );
  assert.equal(whRes2._out.statusCode, 200);
  assert.equal(whRes2._out.body.duplicate, true);
  productsNow = await storeRepo.listProducts({});
  assert.equal(productsNow.find((p) => p.id === prod.id).stockCount, 5);
  console.log("PASS: Webhook verifies signature and handles replay idempotently without double-decrement");

  // 5. Pay at Counter (UPI) -> pending_payment -> merchant confirms -> ready -> merchant refunds -> stock restored!
  const counterRes = makeRes();
  await createOrder(
    {
      user: { id: student.id, role: "student" },
      body: { items: [{ productId: prod.id, quantity: 2 }], paymentMethod: "counter_upi" },
    },
    counterRes
  );
  assert.equal(counterRes._out.statusCode, 201);
  const counterOrder = counterRes._out.body.order;
  assert.equal(counterOrder.status, "pending_payment");
  assert.equal(counterOrder.pickupCode, null);

  // Cannot pick up unpaid counter order
  const unpaidPickup = makeRes();
  await verifyPickup(
    { user: { id: merchant.id, role: "merchant" }, params: { id: counterOrder.id }, body: { pickupCode: "UM-00000000" } },
    unpaidPickup
  );
  assert.equal(unpaidPickup._out.statusCode, 400);
  assert.equal(unpaidPickup._out.body.error.code, "PAYMENT_PENDING");

  // Merchant confirms counter payment -> decrements stock (5 -> 3) & issues pickupCode
  const confirmRes = makeRes();
  await confirmCounterPayment(
    { user: { id: merchant.id, role: "merchant" }, params: { id: counterOrder.id } },
    confirmRes
  );
  assert.equal(confirmRes._out.statusCode, 200);
  assert.equal(confirmRes._out.body.order.status, "ready");
  assert.match(confirmRes._out.body.order.pickupCode, /^UM-[0-9A-F]{8,16}$/);
  productsNow = await storeRepo.listProducts({});
  assert.equal(productsNow.find((p) => p.id === prod.id).stockCount, 3);

  // Merchant refunds -> status refunded & stock restored (3 -> 5)
  const refundRes = makeRes();
  await cancelOrder(
    {
      user: { id: merchant.id, role: "merchant" },
      params: { id: counterOrder.id },
      body: { reason: "Student cancelled", refund: true },
    },
    refundRes
  );
  assert.equal(refundRes._out.statusCode, 200);
  assert.equal(refundRes._out.body.order.status, "refunded");
  productsNow = await storeRepo.listProducts({});
  assert.equal(productsNow.find((p) => p.id === prod.id).stockCount, 5);
  console.log("PASS: Pay-at-counter UPI blocks unpaid pickup, issues code on confirm, and restores stock on refund");
  void whPending;
} finally {
  restoreSnapshot();
}

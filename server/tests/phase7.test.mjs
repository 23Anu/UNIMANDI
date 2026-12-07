/* global process, console */
import assert from "node:assert/strict";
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

try {
  process.env.DB_DRIVER = "json";

  const { storeRepo, userRepo } = await import("../repositories/index.js");
  const {
    createOrder,
    updateProduct,
    confirmCounterPayment,
    markOrderReady,
    verifyPickup,
  } = await import("../controllers/storeController.js");

  const suffix = Date.now();
  const student = await userRepo.create({
    id: `p7_stu_${suffix}`,
    name: "Phase7 Student",
    email: `p7_stu_${suffix}@college.edu`,
    role: "student",
    passwordHash: "hash",
  });
  const merchant = await userRepo.create({
    id: `p7_merch_${suffix}`,
    name: "Phase7 Merchant",
    email: `p7_merch_${suffix}@college.edu`,
    role: "merchant",
    passwordHash: "hash",
  });

  const prod = await storeRepo.createProduct({
    name: `Phase7 Graph Pad ${suffix}`,
    category: "Drawing & Drafting",
    price: 120,
    stockCount: 10,
  });

  // 1. Update stock count via merchant updateProduct
  const updRes = makeRes();
  await updateProduct(
    { params: { id: prod.id }, user: merchant, body: { stockCount: 8 } },
    updRes
  );
  assert.equal(updRes._out.statusCode, 200);
  assert.equal(updRes._out.body.product.stockCount, 8);

  // 2. Student creates order with chosen pickupSlot
  const slot = "Today, 4:30 PM – 6:00 PM (Evening)";
  const ordRes = makeRes();
  await createOrder(
    {
      user: student,
      body: { items: [{ productId: prod.id, quantity: 2 }], pickupSlot: slot },
    },
    ordRes
  );
  assert.equal(ordRes._out.statusCode, 201);
  assert.equal(ordRes._out.body.order.pickupSlot, slot);
  assert.equal(ordRes._out.body.order.status, "pending_payment");

  // 3. Merchant confirms counter payment -> paid -> mark ready -> verify scan -> reject 2nd scan
  const orderId = ordRes._out.body.order.id;
  const confRes = makeRes();
  await confirmCounterPayment({ params: { id: orderId }, user: merchant }, confRes);
  assert.equal(confRes._out.statusCode, 200);
  assert.equal(confRes._out.body.order.status, "ready");
  assert.equal(confRes._out.body.order.paymentStatus, "paid");
  const code = confRes._out.body.order.pickupCode;
  const qrPayload = confRes._out.body.order.qrDataPayload;
  assert.ok(code);
  assert.ok(qrPayload);

  const readyRes = makeRes();
  await markOrderReady({ params: { id: orderId }, user: merchant }, readyRes);
  assert.equal(readyRes._out.statusCode, 200);
  assert.equal(readyRes._out.body.order.status, "ready");

  const scan1Res = makeRes();
  await verifyPickup(
    { params: { id: "verify" }, user: merchant, body: { qrPayload } },
    scan1Res
  );
  assert.equal(scan1Res._out.statusCode, 200);
  assert.equal(scan1Res._out.body.order.status, "picked_up");

  // Second scan of same pass MUST be rejected (cannot be scanned twice)
  const scan2Res = makeRes();
  await verifyPickup(
    { params: { id: "verify" }, user: merchant, body: { pickupCode: code } },
    scan2Res
  );
  assert.equal(scan2Res._out.statusCode >= 400, true);

  console.log("PHASE7_TESTS_OK");
} finally {
  restoreSnapshot();
}

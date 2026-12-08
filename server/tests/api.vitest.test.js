import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import jwt from "jsonwebtoken";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_FILE = path.join(__dirname, "../data/campus_db.json");
const originalSnapshot = fs.existsSync(DB_FILE) ? fs.readFileSync(DB_FILE, "utf-8") : null;

let app;
let userRepo;
let listingRepo;
let storeRepo;

const JWT_SECRET = "vitest_supertest_jwt_secret_at_least_32_chars";
const RZP_KEY_SECRET = "vitest_razorpay_key_secret_123456";
const RZP_WEBHOOK_SECRET = "vitest_razorpay_webhook_secret_123456";

const signToken = (user) =>
  jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: "1h" });

describe("UniMandi HTTP API Integration Suite (Vitest + Supertest)", () => {
  let alice;
  let bob;
  let charlie;
  let admin;
  let aliceToken;
  let bobToken;
  let charlieToken;
  let adminToken;
  let listingId;
  let chatId;

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.DB_DRIVER = "json";
    process.env.JWT_SECRET = JWT_SECRET;
    process.env.STORE_PASS = "vitest_store_passcode_16_plus_chars";
    process.env.RAZORPAY_KEY_ID = "rzp_test_vitest";
    process.env.RAZORPAY_KEY_SECRET = RZP_KEY_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = RZP_WEBHOOK_SECRET;

    const serverMod = await import("../server.js");
    app = serverMod.app;

    const repoMod = await import("../repositories/index.js");
    userRepo = repoMod.userRepo;
    listingRepo = repoMod.listingRepo;
    storeRepo = repoMod.storeRepo;

    const suffix = Date.now();
    alice = await userRepo.create({
      id: `vt_alice_${suffix}`,
      name: "Vitest Alice",
      email: `vt_alice_${suffix}@nitp.ac.in`,
      role: "student",
      branch: "CSE",
      year: "3rd Year",
    });
    bob = await userRepo.create({
      id: `vt_bob_${suffix}`,
      name: "Vitest Bob",
      email: `vt_bob_${suffix}@nitp.ac.in`,
      role: "student",
      branch: "ECE",
      year: "2nd Year",
    });
    charlie = await userRepo.create({
      id: `vt_charlie_${suffix}`,
      name: "Vitest Charlie",
      email: `vt_charlie_${suffix}@nitp.ac.in`,
      role: "student",
    });
    admin = await userRepo.create({
      id: `vt_admin_${suffix}`,
      name: "Vitest Admin",
      email: `vt_admin_${suffix}@nitp.ac.in`,
      role: "admin",
    });

    aliceToken = signToken(alice);
    bobToken = signToken(bob);
    charlieToken = signToken(charlie);
    adminToken = signToken(admin);
  });

  afterAll(() => {
    if (originalSnapshot !== null) {
      fs.writeFileSync(DB_FILE, originalSnapshot, "utf-8");
    }
  });

  it("exposes health check with DB status, request ID, and cache headers on listings", async () => {
    const health = await request(app).get("/api/health");
    expect(health.status).toBe(200);
    expect(health.body.status).toBe("ok");
    expect(health.body.db.status).toBe("up");
    expect(health.headers["x-request-id"]).toBeTruthy();

    const listingsRes = await request(app).get("/api/listings");
    expect(listingsRes.status).toBe(200);
    expect(listingsRes.headers["cache-control"]).toContain("max-age=30");
    expect(listingsRes.headers.vary).toContain("Authorization");
  });

  it("enforces authentication (401) and role/ownership authorization (403)", async () => {
    const unauthPost = await request(app).post("/api/listings").send({ title: "X" });
    expect(unauthPost.status).toBe(401);

    const badGoogle = await request(app)
      .post("/api/auth/google-verify")
      .send({ credential: "invalid.jwt.credential" });
    expect(badGoogle.status).toBe(401);

    const studentAdminRes = await request(app)
      .get("/api/admin/stats")
      .set("Authorization", `Bearer ${aliceToken}`);
    expect(studentAdminRes.status).toBe(403);

    const okAdminRes = await request(app)
      .get("/api/admin/stats")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(okAdminRes.status).toBe(200);

    const createRes = await request(app)
      .post("/api/listings")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({
        type: "Sell",
        category: "Books & Notes",
        title: "Vitest Algorithms Textbook",
        condition: "Good",
        price: 500,
        location: "Central Library",
      });
    expect(createRes.status).toBe(201);
    listingId = createRes.body.listing.id;

    // Non-owner Bob cannot edit or delete Alice's listing
    const bobEditRes = await request(app)
      .put(`/api/listings/${listingId}`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ price: 1 });
    expect(bobEditRes.status).toBe(403);

    const bobDeleteRes = await request(app)
      .delete(`/api/listings/${listingId}`)
      .set("Authorization", `Bearer ${bobToken}`);
    expect(bobDeleteRes.status).toBe(403);

    // Unsafe javascript: URL in avatar rejected by zod
    const unsafeAvatarRes = await request(app)
      .put(`/api/users/${alice.id}`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ avatar: "javascript:alert(1)" });
    expect(unsafeAvatarRes.status).toBe(400);
  });

  it("enforces chat IDOR protection and offer business rules", async () => {
    const startRes = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ listingId });
    expect(startRes.status).toBe(200);
    chatId = startRes.body.chat.id;

    // Third user Charlie cannot read or send messages in Alice-Bob chat
    const charlieRead = await request(app)
      .get(`/api/chats/${chatId}/messages`)
      .set("Authorization", `Bearer ${charlieToken}`);
    expect(charlieRead.status).toBe(403);

    // Bob makes a valid offer
    const offerRes = await request(app)
      .post(`/api/chats/${chatId}/offer`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ amount: 420, note: "Can pick up today" });
    expect(offerRes.status).toBe(200);
    expect(offerRes.body.activeOffer.status).toBe("pending");

    // Buyer Bob cannot accept his own offer
    const selfAcceptRes = await request(app)
      .post(`/api/chats/${chatId}/offer/respond`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ action: "accept" });
    expect(selfAcceptRes.status).toBe(403);

    // Seller Alice invalid counter amount rejected by zod
    const badCounter = await request(app)
      .post(`/api/chats/${chatId}/offer/respond`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ action: "counter", counterAmount: -50 });
    expect(badCounter.status).toBe(400);

    // Seller Alice accepts offer
    const acceptRes = await request(app)
      .post(`/api/chats/${chatId}/offer/respond`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ action: "accept" });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.activeOffer.status).toBe("accepted");
  });

  it("serializes concurrent deal locks without double-counting deals", async () => {
    await request(app)
      .post(`/api/deals/${listingId}/confirm`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ chatId, agreedPrice: 420 });

    const initialAliceDeals = (await userRepo.findById(alice.id)).dealsCount || 0;

    // Fire parallel confirmations from seller Alice
    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/deals/${listingId}/confirm`)
        .set("Authorization", `Bearer ${aliceToken}`)
        .send({ chatId, agreedPrice: 420 }),
      request(app)
        .post(`/api/deals/${listingId}/confirm`)
        .set("Authorization", `Bearer ${aliceToken}`)
        .send({ chatId, agreedPrice: 420 }),
    ]);

    expect([r1.status, r2.status]).toContain(200);
    const updatedAlice = await userRepo.findById(alice.id);
    expect(updatedAlice.dealsCount).toBe(initialAliceDeals + 1);
    const updatedListing = await listingRepo.findById(listingId);
    expect(updatedListing.status).toBe("Sold");
  });

  it("verifies Razorpay payment HMAC and handles webhook replays idempotently", async () => {
    const product = await storeRepo.createProduct({
      name: `Vitest Kit ${Date.now()}`,
      category: "Stationery",
      price: 200,
      stockCount: 10,
      unit: "kit",
    });

    const pendingOrder = await storeRepo.createPendingOrder({
      studentId: alice.id,
      studentName: alice.name,
      items: [{ productId: product.id, name: product.name, price: 200, quantity: 2 }],
      totalAmount: 400,
      paymentMethod: "Razorpay",
    });
    const rzpOrderId = `order_vt_${Date.now()}`;
    await storeRepo.attachRazorpayOrderId(pendingOrder.id, rzpOrderId);

    // Tampered signature rejected
    const badVerify = await request(app)
      .post("/api/store/verify-payment")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({
        orderId: pendingOrder.id,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: "pay_vt_1",
        razorpaySignature: "0".repeat(64),
      });
    expect(badVerify.status).toBe(400);

    // Valid signature succeeds & decrements stock once
    const rzpPaymentId = "pay_vt_valid_1";
    const validSig = crypto
      .createHmac("sha256", RZP_KEY_SECRET)
      .update(`${rzpOrderId}|${rzpPaymentId}`)
      .digest("hex");

    const okVerify = await request(app)
      .post("/api/store/verify-payment")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({
        orderId: pendingOrder.id,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: rzpPaymentId,
        razorpaySignature: validSig,
      });
    expect(okVerify.status).toBe(200);
    expect(okVerify.body.order.status).toBe("ready");
    expect((await storeRepo.listProducts({})).find((p) => p.id === product.id).stockCount).toBe(8);

    // Second order via webhook + replay idempotency
    const pending2 = await storeRepo.createPendingOrder({
      studentId: alice.id,
      studentName: alice.name,
      items: [{ productId: product.id, name: product.name, price: 200, quantity: 1 }],
      totalAmount: 200,
      paymentMethod: "Razorpay",
    });
    const rzpOrderId2 = `order_vt_wh_${Date.now()}`;
    await storeRepo.attachRazorpayOrderId(pending2.id, rzpOrderId2);

    const whBody = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_wh_1",
            order_id: rzpOrderId2,
            amount: 20000,
          },
        },
      },
    });
    const whSig = crypto.createHmac("sha256", RZP_WEBHOOK_SECRET).update(whBody).digest("hex");
    const eventId = `evt_vt_${Date.now()}`;

    const wh1 = await request(app)
      .post("/api/store/webhook/razorpay")
      .set("Content-Type", "application/json")
      .set("x-razorpay-signature", whSig)
      .set("x-razorpay-event-id", eventId)
      .send(whBody);
    expect(wh1.status).toBe(200);
    expect((await storeRepo.listProducts({})).find((p) => p.id === product.id).stockCount).toBe(7);

    // Replayed same event ID does NOT double-decrement stock
    const wh2 = await request(app)
      .post("/api/store/webhook/razorpay")
      .set("Content-Type", "application/json")
      .set("x-razorpay-signature", whSig)
      .set("x-razorpay-event-id", eventId)
      .send(whBody);
    expect(wh2.status).toBe(200);
    expect(wh2.body.duplicate).toBe(true);
    expect((await storeRepo.listProducts({})).find((p) => p.id === product.id).stockCount).toBe(7);
  });

  it("supports forgot-passcode request, admin passcode reset, and merchant passcode change", async () => {
    const forgotRes = await request(app)
      .post("/api/auth/store-forgot-passcode")
      .send({ contactEmail: "counter@nitp.ac.in", note: "Shift handoff" });
    expect(forgotRes.status).toBe(200);

    // Student cannot reset store passcode
    const studentReset = await request(app)
      .post("/api/admin/store/reset-passcode")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ newPasscode: "NewAdminResetPass_2026!" });
    expect(studentReset.status).toBe(403);

    // Admin resets store passcode
    const resetPass = "AdminResetStorePass_2026!";
    const adminReset = await request(app)
      .post("/api/admin/store/reset-passcode")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ newPasscode: resetPass });
    expect(adminReset.status).toBe(200);

    // Old env passcode is rejected; new reset passcode works
    const badLogin = await request(app)
      .post("/api/auth/store-login")
      .send({ passcode: process.env.STORE_PASS });
    expect(badLogin.status).toBe(401);

    const okLogin = await request(app)
      .post("/api/auth/store-login")
      .send({ passcode: resetPass });
    expect(okLogin.status).toBe(200);
    expect(okLogin.body.user.passwordHash).toBeUndefined();

    // Merchant changes passcode using authenticated cookie/token
    const merchantToken = signToken(okLogin.body.user);
    const updatedPass = "MerchantChangedPass_2026!";
    const changeRes = await request(app)
      .post("/api/auth/store-change-passcode")
      .set("Authorization", `Bearer ${merchantToken}`)
      .send({ currentPasscode: resetPass, newPasscode: updatedPass });
    expect(changeRes.status).toBe(200);

    const newLogin = await request(app)
      .post("/api/auth/store-login")
      .send({ passcode: updatedPass });
    expect(newLogin.status).toBe(200);
  });
});

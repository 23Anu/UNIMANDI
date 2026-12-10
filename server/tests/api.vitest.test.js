import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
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
let httpServer;
let userRepo;
let listingRepo;
let dealRepo;
let storeRepo;
let razorpayService;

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
    process.env.GOOGLE_CLIENT_ID = "vitest-google-client-id.apps.googleusercontent.com";
    process.env.RAZORPAY_KEY_ID = "rzp_test_vitest";
    process.env.RAZORPAY_KEY_SECRET = RZP_KEY_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = RZP_WEBHOOK_SECRET;

    const serverMod = await import("../server.js");
    app = serverMod.app;
    httpServer = serverMod.httpServer;

    const repoMod = await import("../repositories/index.js");
    userRepo = repoMod.userRepo;
    listingRepo = repoMod.listingRepo;
    dealRepo = repoMod.dealRepo;
    storeRepo = repoMod.storeRepo;
    razorpayService = (await import("../services/razorpayService.js")).razorpayService;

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

    // Valid signature + fetched captured payment succeeds & decrements stock once
    const rzpPaymentId = "pay_vt_valid_1";
    const validSig = crypto
      .createHmac("sha256", RZP_KEY_SECRET)
      .update(`${rzpOrderId}|${rzpPaymentId}`)
      .digest("hex");

    const fetchSpy = vi.spyOn(razorpayService, "fetchPayment").mockResolvedValueOnce({
      id: rzpPaymentId,
      order_id: rzpOrderId,
      amount: 40000,
      currency: "INR",
      status: "captured",
    });

    const okVerify = await request(app)
      .post("/api/store/verify-payment")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({
        orderId: pendingOrder.id,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: rzpPaymentId,
        razorpaySignature: validSig,
      });
    fetchSpy.mockRestore();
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

    // Merchant changes passcode using authenticated cookie from store-login
    const merchantCookies = okLogin.headers["set-cookie"] || [];
    const updatedPass = "MerchantChangedPass_2026!";
    const changeRes = await request(app)
      .post("/api/auth/store-change-passcode")
      .set("Cookie", merchantCookies)
      .send({ currentPasscode: resetPass, newPasscode: updatedPass });
    expect(changeRes.status).toBe(200);

    // Pre-change cookie is immediately revoked by tokenVersion increment
    const staleRes = await request(app)
      .get("/api/auth/me")
      .set("Cookie", merchantCookies);
    expect(staleRes.status).toBe(401);

    const newLogin = await request(app)
      .post("/api/auth/store-login")
      .send({ passcode: updatedPass });
    expect(newLogin.status).toBe(200);
  });

  it("deduplicates messages by clientId and supports bidirectional negotiation + verified payment + single-use pass", async () => {
    // Seller Alice posts a new available listing
    const postRes = await request(app)
      .post("/api/listings")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({
        title: "Engineering Lab Coat & Kit",
        category: "Lab Gear",
        type: "Sell",
        price: 1000,
        description: "Brand new lab coat and drawing tools",
        condition: "Like New",
      });
    expect(postRes.status).toBe(201);
    const dealListingId = postRes.body.listing.id;

    // Buyer Bob opens conversation (keyed by listing + buyer)
    const chatRes = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ listingId: dealListingId });
    expect(chatRes.status).toBe(200);
    const dealChatId = chatRes.body.chat.id;

    // clientId deduplication on message send
    const clientMsgId = `cid_vitest_${Date.now()}`;
    const msg1 = await request(app)
      .post(`/api/chats/${dealChatId}/messages`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ clientId: clientMsgId, text: "Hello, interested in this kit!" });
    expect(msg1.status).toBe(201);
    expect(msg1.body.message.clientId).toBe(clientMsgId);

    const msgDup = await request(app)
      .post(`/api/chats/${dealChatId}/messages`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ clientId: clientMsgId, text: "Hello, interested in this kit!" });
    expect(msgDup.status).toBe(200);
    expect(msgDup.body.message.id).toBe(msg1.body.message.id);

    // Seller Alice proposes an offer first (bidirectional!)
    const sellerOffer = await request(app)
      .post(`/api/chats/${dealChatId}/offer`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ amount: 900, note: "Special campus discount" });
    expect(sellerOffer.status).toBe(200);

    // Seller cannot accept her own offer
    const sellerSelfAccept = await request(app)
      .post(`/api/chats/${dealChatId}/offer/respond`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ action: "accept" });
    expect(sellerSelfAccept.status).toBe(403);

    // Buyer Bob counters at 800, then Seller Alice accepts 800
    const buyerCounter = await request(app)
      .post(`/api/chats/${dealChatId}/offer/respond`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ action: "counter", counterAmount: 800, note: "Final budget 800" });
    expect(buyerCounter.status).toBe(200);
    expect(buyerCounter.body.activeOffer.status).toBe("pending");
    expect(buyerCounter.body.activeOffer.amount).toBe(800);

    const sellerAccept = await request(app)
      .post(`/api/chats/${dealChatId}/offer/respond`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ action: "accept" });
    expect(sellerAccept.status).toBe(200);
    expect(sellerAccept.body.activeOffer.status).toBe("accepted");
    expect(sellerAccept.body.finalAmount).toBe(800);

    // Seller cannot initiate payment
    const sellerPay = await request(app)
      .post(`/api/deals/${dealChatId}/create-payment-order`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({});
    expect(sellerPay.status).toBe(403);

    // Server creates Razorpay order strictly from stored agreedPrice (800 -> 80000 paise)
    const rzpOrderId = `order_deal_vt_${Date.now()}`;
    const orderSpy = vi.spyOn(razorpayService, "createOrder").mockResolvedValueOnce({
      keyId: "rzp_test_vitest",
      order: { id: rzpOrderId, amount: 80000, currency: "INR" },
    });
    const payOrderRes = await request(app)
      .post(`/api/deals/${dealChatId}/create-payment-order`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ amount: 1 }); // tampered field ignored
    expect(orderSpy).toHaveBeenCalledWith(expect.objectContaining({ amountInPaise: 80000 }));
    orderSpy.mockRestore();
    expect(payOrderRes.status).toBe(200);
    expect(payOrderRes.body.amount).toBe(80000);
    expect(payOrderRes.body.agreedPrice).toBe(800);

    // Reject verify if fetched payment amount doesn't match agreedPrice
    const rzpPaymentId = `pay_deal_vt_${Date.now()}`;
    const dealSig = crypto
      .createHmac("sha256", RZP_KEY_SECRET)
      .update(`${rzpOrderId}|${rzpPaymentId}`)
      .digest("hex");

    const mismatchFetch = vi.spyOn(razorpayService, "fetchPayment").mockResolvedValueOnce({
      id: rzpPaymentId,
      order_id: rzpOrderId,
      amount: 100, // mismatched amount!
      currency: "INR",
      status: "captured",
    });
    const badVerify = await request(app)
      .post(`/api/deals/${dealChatId}/verify-payment`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ razorpayOrderId: rzpOrderId, razorpayPaymentId: rzpPaymentId, razorpaySignature: dealSig });
    mismatchFetch.mockRestore();
    expect(badVerify.status).toBe(400);

    // Valid signature + fetched captured payment settles & generates ONE unique pass
    const validFetch = vi.spyOn(razorpayService, "fetchPayment").mockResolvedValueOnce({
      id: rzpPaymentId,
      order_id: rzpOrderId,
      amount: 80000,
      currency: "INR",
      status: "captured",
    });
    const okVerify = await request(app)
      .post(`/api/deals/${dealChatId}/verify-payment`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ razorpayOrderId: rzpOrderId, razorpayPaymentId: rzpPaymentId, razorpaySignature: dealSig });
    validFetch.mockRestore();
    expect(okVerify.status).toBe(200);
    expect(okVerify.body.listingStatus).toBe("Sold");
    const issuedCode = okVerify.body.deal.pass.passCode;
    expect(issuedCode).toMatch(/^UM-[A-F0-9]+$/);
    expect(okVerify.body.deal.pass.qrDataPayload).toContain(issuedCode);

    // Webhook replay (payment.captured) runs same idempotent settle without generating a new pass
    const whBody = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: { id: rzpPaymentId, order_id: rzpOrderId, amount: 80000, status: "captured" },
        },
      },
    });
    const whSig = crypto.createHmac("sha256", RZP_WEBHOOK_SECRET).update(whBody).digest("hex");
    const whRes = await request(app)
      .post("/api/deals/webhook/razorpay")
      .set("Content-Type", "application/json")
      .set("x-razorpay-signature", whSig)
      .set("x-razorpay-event-id", `evt_deal_${Date.now()}`)
      .send(whBody);
    expect(whRes.status).toBe(200);
    expect(whRes.body.duplicate).toBe(true);

    // Seller sees masked pass (no secret passCode leaked before handover)
    const sellerMessages = await request(app)
      .get(`/api/chats/${dealChatId}/messages`)
      .set("Authorization", `Bearer ${aliceToken}`);
    expect(sellerMessages.status).toBe(200);
    expect(sellerMessages.body.chat.deal.pass.hasPass).toBe(true);
    expect(sellerMessages.body.chat.deal.pass.passCode).toBeUndefined();

    // Buyer cannot self-redeem; wrong code rejected; seller redeems ONCE -> marks listing Sold
    const buyerRedeem = await request(app)
      .post(`/api/deals/${dealChatId}/redeem`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ passCode: issuedCode });
    expect(buyerRedeem.status).toBe(403);

    const wrongCode = await request(app)
      .post(`/api/deals/${dealChatId}/redeem`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ passCode: "UM-DEADBEEF" });
    expect(wrongCode.status).toBe(400);

    const okRedeem = await request(app)
      .post(`/api/deals/${dealChatId}/redeem`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ passCode: issuedCode });
    expect(okRedeem.status).toBe(200);
    expect(okRedeem.body.listingStatus).toBe("Sold");
    expect(okRedeem.body.deal.pass.status).toBe("redeemed");

    // Second redemption attempt rejected
    const reuseRedeem = await request(app)
      .post(`/api/deals/${dealChatId}/redeem`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ passCode: issuedCode });
    expect(reuseRedeem.status).toBe(400);
  });

  it("allows instant checkout at original listed price and marks listing Sold immediately on verification", async () => {
    const postRes = await request(app)
      .post("/api/listings")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({
        title: "Instant Buy Drafting Table",
        category: "Furniture",
        type: "Sell",
        price: 1200,
        description: "Sturdy study table",
        condition: "Good",
      });
    expect(postRes.status).toBe(201);
    const instantListingId = postRes.body.listing.id;

    const chatRes = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ listingId: instantListingId });
    expect(chatRes.status).toBe(200);
    const instantChatId = chatRes.body.chat.id;

    // Buyer pays directly at original listed price (1200 -> 120000 paise)
    const rzpOrderId = `order_orig_${Date.now()}`;
    const orderSpy = vi.spyOn(razorpayService, "createOrder").mockResolvedValueOnce({
      keyId: "rzp_test_vitest",
      order: { id: rzpOrderId, amount: 120000, currency: "INR" },
    });
    const orderRes = await request(app)
      .post(`/api/deals/${instantChatId}/create-payment-order`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ buyAtOriginalPrice: true });
    expect(orderSpy).toHaveBeenCalledWith(expect.objectContaining({ amountInPaise: 120000 }));
    orderSpy.mockRestore();
    expect(orderRes.status).toBe(200);
    expect(orderRes.body.agreedPrice).toBe(1200);

    const rzpPaymentId = `pay_orig_${Date.now()}`;
    const sig = crypto
      .createHmac("sha256", RZP_KEY_SECRET)
      .update(`${rzpOrderId}|${rzpPaymentId}`)
      .digest("hex");

    const fetchSpy = vi.spyOn(razorpayService, "fetchPayment").mockResolvedValueOnce({
      id: rzpPaymentId,
      order_id: rzpOrderId,
      amount: 120000,
      currency: "INR",
      status: "captured",
    });
    const verifyRes = await request(app)
      .post(`/api/deals/${instantChatId}/verify-payment`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ razorpayOrderId: rzpOrderId, razorpayPaymentId: rzpPaymentId, razorpaySignature: sig });
    fetchSpy.mockRestore();

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.listingStatus).toBe("Sold");
    expect(verifyRes.body.listing.status).toBe("Sold");
    expect(verifyRes.body.deal.pass.passCode).toMatch(/^UM-[A-F0-9]+$/);

    // Seller calling POST /api/chats on their own paid listing must NEVER see buyer passCode or qrDataPayload
    const sellerInquiryRes = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ listingId: instantListingId });
    expect(sellerInquiryRes.status).toBe(200);
    expect(sellerInquiryRes.body.chat.deal?.pass?.hasPass).toBe(true);
    expect(sellerInquiryRes.body.chat.deal?.pass?.passCode).toBeUndefined();
    expect(sellerInquiryRes.body.chat.deal?.pass?.qrDataPayload).toBeUndefined();

    // New offer cannot be submitted after verified payment
    const postPayOffer = await request(app)
      .post(`/api/chats/${instantChatId}/offer`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ amount: 500 });
    expect([400, 409]).toContain(postPayOffer.status);
  });

  it("enforces security hardening: CSRF origin guard, API 404, no-store auth, upload/URL checks, webhook/refund integrity, and pass sanitization", async () => {
    // 1. Unknown /api/* returns JSON 404 (not SPA HTML) & /api/auth/me sets Cache-Control: no-store
    const notFoundRes = await request(app).get("/api/nonexistent-security-check");
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error.code).toBe("NOT_FOUND");

    const meRes = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${aliceToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.headers["cache-control"]).toContain("no-store");

    // 2. CSRF checks on cookie-authenticated mutations
    const evilOriginRes = await request(app)
      .post("/api/wishlist")
      .set("Origin", "https://evil-attacker.example")
      .set("Cookie", [`unimandi_token=${aliceToken}`])
      .send({ listingId });
    expect(evilOriginRes.status).toBe(403);
    expect(["CSRF_FORBIDDEN", "CORS_FORBIDDEN"]).toContain(evilOriginRes.body.error.code);

    const evilRefererRes = await request(app)
      .post("/api/wishlist")
      .set("Referer", "https://evil-attacker.example/attack.html")
      .set("Cookie", [`unimandi_token=${aliceToken}`])
      .send({ listingId });
    expect(evilRefererRes.status).toBe(403);
    expect(evilRefererRes.body.error.code).toBe("CSRF_FORBIDDEN");

    const formCsrfRes = await request(app)
      .post("/api/wishlist")
      .set("Cookie", [`unimandi_token=${aliceToken}`])
      .set("Content-Type", "application/x-www-form-urlencoded")
      .send("listingId=item_1");
    expect(formCsrfRes.status).toBe(403);
    expect(formCsrfRes.body.error.code).toBe("CSRF_FORBIDDEN");

    // 3. Reject javascript: image URLs on store products & spoofed magic bytes on upload
    const badProductRes = await request(app)
      .post("/api/store/products")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Bad Image Product",
        category: "Stationery",
        price: 50,
        image: "javascript:alert(1)",
      });
    expect(badProductRes.status).toBe(400);

    const badUploadRes = await request(app)
      .post("/api/upload/single")
      .set("Authorization", `Bearer ${aliceToken}`)
      .attach("image", Buffer.from("<script>alert(1)</script>"), {
        filename: "fake.png",
        contentType: "image/png",
      });
    expect(badUploadRes.status).toBe(400);
    expect(badUploadRes.body.error.code).toBe("INVALID_IMAGE_MAGIC_BYTES");

    // 4. Store webhook rejects mismatched amount; failed Razorpay refund fails closed
    const prod = await storeRepo.createProduct({
      name: `SecAudit Product ${Date.now()}`,
      category: "Stationery",
      price: 250,
      stockCount: 5,
    });
    const ord = await storeRepo.createPendingOrder({
      studentId: alice.id,
      studentName: alice.name,
      items: [{ productId: prod.id, name: prod.name, price: 250, quantity: 1 }],
      totalAmount: 250,
      paymentMethod: "Razorpay",
    });
    const secOrderId = `order_sec_${Date.now()}`;
    await storeRepo.attachRazorpayOrderId(ord.id, secOrderId);

    const badAmtBody = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: `pay_bad_${Date.now()}`,
            order_id: secOrderId,
            amount: 100,
            currency: "INR",
            status: "captured",
          },
        },
      },
    });
    const badAmtSig = crypto
      .createHmac("sha256", RZP_WEBHOOK_SECRET)
      .update(badAmtBody)
      .digest("hex");
    const badAmtWh = await request(app)
      .post("/api/store/webhook/razorpay")
      .set("Content-Type", "application/json")
      .set("x-razorpay-signature", badAmtSig)
      .send(badAmtBody);
    expect(badAmtWh.status).toBe(400);
    expect(badAmtWh.body.error.code).toBe("WEBHOOK_AMOUNT_MISMATCH");

    // Finalize order, then simulate Razorpay refund API failure -> order must NOT mark refunded
    const paidRes = await storeRepo.finalizePaidOrder({
      orderId: ord.id,
      razorpayOrderId: secOrderId,
      paymentId: `pay_ok_${Date.now()}`,
    });
    expect(paidRes.order.status).toBe("ready");

    const clientSpy = vi.spyOn(razorpayService, "getClient").mockReturnValueOnce({
      payments: {
        refund: vi.fn().mockRejectedValueOnce(new Error("Gateway timeout")),
      },
    });
    const failedRefund = await request(app)
      .patch(`/api/store/orders/${ord.id}/cancel`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ refund: true, reason: "Customer cancel" });
    clientSpy.mockRestore();
    expect(failedRefund.status).toBe(502);
    expect(failedRefund.body.error.code).toBe("REFUND_FAILED");
    const untouchedOrder = await storeRepo.findOrderById(ord.id);
    expect(untouchedOrder.status).toBe("ready");

    // 6. Store-login strict rate limiter blocks brute force (>= 6 attempts in 15 min)
    let hitRateLimit = false;
    for (let i = 0; i < 8; i++) {
      const attempt = await request(app)
        .post("/api/auth/store-login")
        .send({ passcode: `wrong_guess_${i}` });
      if (attempt.status === 429) {
        hitRateLimit = true;
        break;
      }
    }
    expect(hitRateLimit).toBe(true);
  });

  it("enforces double-sale reservation + conflict auto-refund, WebSocket origin guard, pass lockout (64-bit), and avatar host allowlist", async () => {
    // 1. Avatar URL allowlist: reject external tracking hosts and http://; allow Google/HTTPS
    const badHostAvatar = await request(app)
      .put(`/api/users/${alice.id}`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ avatar: "https://evil-tracker.example/pixel.png" });
    expect(badHostAvatar.status).toBe(400);

    const httpAvatar = await request(app)
      .put(`/api/users/${alice.id}`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ avatar: "http://lh3.googleusercontent.com/a/insecure" });
    expect(httpAvatar.status).toBe(400);

    const okAvatar = await request(app)
      .put(`/api/users/${alice.id}`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ avatar: "https://lh3.googleusercontent.com/a/trusted-avatar" });
    expect(okAvatar.status).toBe(200);

    // 2. Reject multipart/form-data cookie CSRF on non-upload route + reject untrusted WebSocket Origin
    const multipartCsrf = await request(app)
      .post("/api/wishlist")
      .set("Cookie", [`unimandi_token=${aliceToken}`])
      .field("listingId", "item_1");
    expect(multipartCsrf.status).toBe(403);
    expect(multipartCsrf.body.error.code).toBe("CSRF_FORBIDDEN");

    const wsEvilOrigin = await request(httpServer)
      .get("/socket.io/?EIO=4&transport=polling")
      .set("Origin", "https://evil-ws.example");
    expect(wsEvilOrigin.status).toBeGreaterThanOrEqual(400);
    expect(wsEvilOrigin.status).toBeLessThan(500);

    // 3. Double-sale prevention: checkout reservation + concurrent pre-created order conflict auto-refund
    const racePost = await request(app)
      .post("/api/listings")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({
        title: "Limited Scientific Calculator FX-991EX",
        category: "Electronics",
        type: "Sell",
        price: 900,
        condition: "Like New",
      });
    expect(racePost.status).toBe(201);
    const raceListingId = racePost.body.listing.id;

    const bobChatRes = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ listingId: raceListingId });
    const charlieChatRes = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${charlieToken}`)
      .send({ listingId: raceListingId });
    expect(bobChatRes.status).toBe(200);
    expect(charlieChatRes.status).toBe(200);
    const bobChatId = bobChatRes.body.chat.id;
    const charlieChatId = charlieChatRes.body.chat.id;

    // Buyer B (Bob) starts checkout -> reserves listing for 5 min
    const bobOrderId = `order_bob_race_${Date.now()}`;
    const bobOrderSpy = vi.spyOn(razorpayService, "createOrder").mockResolvedValueOnce({
      keyId: "rzp_test_vitest",
      order: { id: bobOrderId, amount: 90000, currency: "INR" },
    });
    const bobInit = await request(app)
      .post(`/api/deals/${bobChatId}/create-payment-order`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ buyAtOriginalPrice: true });
    bobOrderSpy.mockRestore();
    expect(bobInit.status).toBe(200);

    // Buyer C (Charlie) tries to open checkout while Bob's reservation is active -> 409 LISTING_RESERVED
    const charlieBlocked = await request(app)
      .post(`/api/deals/${charlieChatId}/create-payment-order`)
      .set("Authorization", `Bearer ${charlieToken}`)
      .send({ buyAtOriginalPrice: true });
    expect(charlieBlocked.status).toBe(409);
    expect(charlieBlocked.body.error.code).toBe("LISTING_RESERVED");

    // Simulate Charlie already holding a pre-existing Razorpay order before reservation
    const charlieOrderId = `order_charlie_race_${Date.now()}`;
    await dealRepo.attachPaymentOrder({
      chatId: charlieChatId,
      razorpayOrderId: charlieOrderId,
      agreedPrice: 900,
    });

    // Bob pays first -> succeeds, gets 64-bit pass (UM-16HEX), listing becomes Sold
    const bobPayId = `pay_bob_race_${Date.now()}`;
    const bobSig = crypto
      .createHmac("sha256", RZP_KEY_SECRET)
      .update(`${bobOrderId}|${bobPayId}`)
      .digest("hex");
    const bobFetch = vi.spyOn(razorpayService, "fetchPayment").mockResolvedValueOnce({
      id: bobPayId,
      order_id: bobOrderId,
      amount: 90000,
      currency: "INR",
      status: "captured",
    });
    const bobVerify = await request(app)
      .post(`/api/deals/${bobChatId}/verify-payment`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ razorpayOrderId: bobOrderId, razorpayPaymentId: bobPayId, razorpaySignature: bobSig });
    bobFetch.mockRestore();
    expect(bobVerify.status).toBe(200);
    expect(bobVerify.body.listingStatus).toBe("Sold");
    expect(bobVerify.body.deal.pass.passCode).toMatch(/^UM-[A-F0-9]{16}$/);
    const bobValidPassCode = bobVerify.body.deal.pass.passCode;

    // Charlie pays second -> MUST NOT get a pass, gets 409 LISTING_ALREADY_SOLD, triggers automatic refund
    const charliePayId = `pay_charlie_race_${Date.now()}`;
    const charlieSig = crypto
      .createHmac("sha256", RZP_KEY_SECRET)
      .update(`${charlieOrderId}|${charliePayId}`)
      .digest("hex");
    const charlieFetch = vi.spyOn(razorpayService, "fetchPayment").mockResolvedValueOnce({
      id: charliePayId,
      order_id: charlieOrderId,
      amount: 90000,
      currency: "INR",
      status: "captured",
    });
    const refundSpy = vi.spyOn(razorpayService, "refundPayment").mockResolvedValueOnce({
      id: `rfnd_race_${Date.now()}`,
    });
    const charlieVerify = await request(app)
      .post(`/api/deals/${charlieChatId}/verify-payment`)
      .set("Authorization", `Bearer ${charlieToken}`)
      .send({
        razorpayOrderId: charlieOrderId,
        razorpayPaymentId: charliePayId,
        razorpaySignature: charlieSig,
      });
    charlieFetch.mockRestore();
    expect(refundSpy).toHaveBeenCalledWith(charliePayId, expect.objectContaining({ amountInPaise: 90000 }));
    refundSpy.mockRestore();
    expect(charlieVerify.status).toBe(409);
    expect(charlieVerify.body.error.code).toBe("LISTING_ALREADY_SOLD");
    expect(charlieVerify.body.refundStatus).toBe("refunded");
    expect(charlieVerify.body.deal.pass).toBeNull();

    // 4. Seller 5 wrong handover pass attempts -> locked for 1 hour (429 REDEEM_LOCKED)
    for (let i = 0; i < 4; i++) {
      const badTry = await request(app)
        .post(`/api/deals/${bobChatId}/redeem`)
        .set("Authorization", `Bearer ${aliceToken}`)
        .send({ passCode: `UM-000000000000000${i}` });
      expect(badTry.status).toBe(400);
    }
    const fifthTry = await request(app)
      .post(`/api/deals/${bobChatId}/redeem`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ passCode: "UM-0000000000000009" });
    expect(fifthTry.status).toBe(429);
    expect(fifthTry.body.error.code).toBe("REDEEM_LOCKED");

    const lockedValidTry = await request(app)
      .post(`/api/deals/${bobChatId}/redeem`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ passCode: bobValidPassCode });
    expect(lockedValidTry.status).toBe(429);
  });
});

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

  const { userRepo, listingRepo, chatRepo, pushRepo } = await import("../repositories/index.js");
  const { validateChatMessageText } = await import("../utils/textFilter.js");
  const { sendMessage, getMessages, markChatRead, makeOffer, respondOffer } = await import(
    "../controllers/chatController.js"
  );

  // Seed buyer, seller, and two listings (Available & Sold)
  const suffix = Date.now();
  const seller = await userRepo.create({
    id: `p4_seller_${suffix}`,
    name: "Phase4 Seller",
    email: `p4_seller_${suffix}@college.edu`,
    role: "student",
    passwordHash: "hash",
  });
  const buyer = await userRepo.create({
    id: `p4_buyer_${suffix}`,
    name: "Phase4 Buyer",
    email: `p4_buyer_${suffix}@college.edu`,
    role: "student",
    passwordHash: "hash",
  });

  const availListing = await listingRepo.create({
    id: `p4_item_avail_${suffix}`,
    userId: seller.id,
    title: "Casio fx-991EX Calculator",
    price: 800,
    type: "Sell",
    category: "Electronics",
    status: "Available",
  });
  const soldListing = await listingRepo.create({
    id: `p4_item_sold_${suffix}`,
    userId: seller.id,
    title: "Sold Textbook",
    price: 400,
    type: "Sell",
    category: "Books",
  });
  await listingRepo.updateStatus(soldListing.id, "Sold");

  // 1. Create chat & test message persistence + status + idempotent deduplication
  const chat = await chatRepo.createChat({
    listingId: availListing.id,
    buyerId: buyer.id,
    sellerId: seller.id,
    initialMessage: "Hi, is the Casio calculator available?",
  });
  assert.equal(chat.messages[0].status, "sent");
  assert.equal(chat.messages[0].readAt, null);

  const clientMsgId = `p4_msg_${suffix}`;
  const sendRes = makeRes();
  await sendMessage(
    {
      params: { id: chat.id },
      user: { id: buyer.id, role: "student" },
      body: { id: clientMsgId, text: "Can we meet at SAC Counter #2?" },
    },
    sendRes
  );
  assert.equal(sendRes._out.statusCode, 201);
  assert.equal(sendRes._out.body.message.id, clientMsgId);
  assert.equal(sendRes._out.body.message.status, "sent");

  // Deduplication on retry with same clientMsgId
  const dupRes = makeRes();
  await sendMessage(
    {
      params: { id: chat.id },
      user: { id: buyer.id, role: "student" },
      body: { id: clientMsgId, text: "Can we meet at SAC Counter #2?" },
    },
    dupRes
  );
  assert.equal(dupRes._out.statusCode, 200);
  assert.equal(dupRes._out.body.chat.messages.length, 2);

  // Verify unreadCount for seller before read, and 0 after markRead
  const sellerChatsBefore = await chatRepo.listForUser(seller.id);
  const sellerViewBefore = sellerChatsBefore.find((c) => c.id === chat.id);
  assert.equal(sellerViewBefore.unreadCount, 2);

  // Check `since` catch-up cursor returns only messages strictly newer than initialMessage
  const sinceTs = chat.messages[0].timestamp;
  const catchupRes = makeRes();
  await getMessages(
    {
      params: { id: chat.id },
      user: { id: seller.id, role: "student" },
      query: { since: sinceTs },
      validated: { query: { since: sinceTs, limit: 50 } },
    },
    catchupRes
  );
  assert.equal(catchupRes._out.body.messages.length, 1);
  assert.equal(catchupRes._out.body.messages[0].id, clientMsgId);

  // Mark read by seller -> status becomes "read", readAt populated, unreadCount becomes 0
  const readRes = makeRes();
  await markChatRead(
    {
      params: { id: chat.id },
      user: { id: seller.id, role: "student" },
    },
    readRes
  );
  assert.equal(readRes._out.statusCode, 200);
  assert.equal(readRes._out.body.updatedCount, 2);
  assert.ok(readRes._out.body.readAt);

  const sellerChatsAfter = await chatRepo.listForUser(seller.id);
  const sellerViewAfter = sellerChatsAfter.find((c) => c.id === chat.id);
  assert.equal(sellerViewAfter.unreadCount, 0);
  assert.equal(sellerViewAfter.messages.every((m) => m.status === "read" && m.readAt), true);

  // 2. Profanity & spam/scam filter
  assert.equal(validateChatMessageText("Hey, let's meet at Library!").allowed, true);
  assert.equal(validateChatMessageText("Share otp or visit t.me/scam").allowed, false);
  assert.equal(validateChatMessageText("aaaaaaaaaaaaaaaaaaaaaaaa").allowed, false);

  const blockedRes = makeRes();
  await sendMessage(
    {
      params: { id: chat.id },
      user: { id: buyer.id, role: "student" },
      body: { text: "Please send otp right now" },
    },
    blockedRes
  );
  assert.equal(blockedRes._out.statusCode, 400);
  assert.equal(blockedRes._out.body.error.code, "MESSAGE_BLOCKED");

  // 3. Offer validation & security rules
  // 3a. Sold listing rejects offers
  const soldChat = await chatRepo.createChat({
    listingId: soldListing.id,
    buyerId: buyer.id,
    sellerId: seller.id,
    initialMessage: "Any chance this is still around?",
  });
  const soldOfferRes = makeRes();
  await makeOffer(
    {
      params: { id: soldChat.id },
      user: { id: buyer.id, role: "student" },
      body: { amount: 300 },
    },
    soldOfferRes
  );
  assert.equal(soldOfferRes._out.statusCode, 400);
  assert.equal(soldOfferRes._out.body.error.code, "LISTING_CLOSED");

  // 3b. Non-positive / invalid amount rejected
  const badAmountRes = makeRes();
  await makeOffer(
    {
      params: { id: chat.id },
      user: { id: buyer.id, role: "student" },
      body: { amount: 0 },
    },
    badAmountRes
  );
  assert.equal(badAmountRes._out.statusCode, 400);

  // 3c. Valid offer sets 24h expiresAt
  const validOfferRes = makeRes();
  await makeOffer(
    {
      params: { id: chat.id },
      user: { id: buyer.id, role: "student" },
      body: { amount: 650, note: "Meet today?" },
    },
    validOfferRes
  );
  assert.equal(validOfferRes._out.statusCode, 200);
  assert.equal(validOfferRes._out.body.activeOffer.status, "pending");
  assert.ok(validOfferRes._out.body.activeOffer.expiresAt);

  // 3d. Max 1 pending offer per chat (409 PENDING_OFFER_EXISTS)
  const secondOfferRes = makeRes();
  await makeOffer(
    {
      params: { id: chat.id },
      user: { id: buyer.id, role: "student" },
      body: { amount: 700 },
    },
    secondOfferRes
  );
  assert.equal(secondOfferRes._out.statusCode, 409);
  assert.equal(secondOfferRes._out.body.error.code, "PENDING_OFFER_EXISTS");

  // 3e. Offer proposer (buyer) cannot accept/decline/counter their own offer (only the counterparty can respond)
  const buyerAcceptRes = makeRes();
  await respondOffer(
    {
      params: { id: chat.id },
      user: { id: buyer.id, role: "student" },
      body: { action: "accept" },
    },
    buyerAcceptRes
  );
  assert.equal(buyerAcceptRes._out.statusCode, 403);
  assert.equal(buyerAcceptRes._out.body.error.code, "CANNOT_RESPOND_TO_OWN_OFFER");

  // 3f. Expired offer (>24h) cannot be accepted even by seller
  const storedChat = await chatRepo.findById(chat.id);
  storedChat.activeOffer.expiresAt = new Date(Date.now() - 60_000).toISOString();
  const expiredRespondRes = makeRes();
  await respondOffer(
    {
      params: { id: chat.id },
      user: { id: seller.id, role: "student" },
      body: { action: "accept" },
    },
    expiredRespondRes
  );
  assert.equal(expiredRespondRes._out.statusCode, 400);
  assert.equal(expiredRespondRes._out.body.error.code, "OFFER_EXPIRED");

  // Once expired, a fresh offer can be created and accepted by the seller
  const freshOfferRes = makeRes();
  await makeOffer(
    {
      params: { id: chat.id },
      user: { id: buyer.id, role: "student" },
      body: { amount: 720 },
    },
    freshOfferRes
  );
  assert.equal(freshOfferRes._out.statusCode, 200);

  const sellerAcceptRes = makeRes();
  await respondOffer(
    {
      params: { id: chat.id },
      user: { id: seller.id, role: "student" },
      body: { action: "accept" },
    },
    sellerAcceptRes
  );
  assert.equal(sellerAcceptRes._out.statusCode, 200);
  assert.equal(sellerAcceptRes._out.body.activeOffer.status, "accepted");
  assert.equal(sellerAcceptRes._out.body.finalAmount, 720);

  // 4. Push subscription persistence & removal
  const sub = await pushRepo.upsertSubscription({
    userId: buyer.id,
    endpoint: `https://push.example.test/${suffix}`,
    keys: { p256dh: "test-p256dh-key", auth: "test-auth-key" },
  });
  assert.equal(sub.userId, buyer.id);
  const subs = await pushRepo.listForUser(buyer.id);
  assert.equal(subs.length, 1);
  await pushRepo.removeByEndpoint(`https://push.example.test/${suffix}`, buyer.id);
  const subsAfter = await pushRepo.listForUser(buyer.id);
  assert.equal(subsAfter.length, 0);

  console.log("PHASE4_TESTS_OK");
} finally {
  restoreSnapshot();
}

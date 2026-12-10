import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_FILE = path.join(__dirname, "../data/campus_db.json");

// Back up campus_db.json before testing so tests never pollute local DB
const originalSnapshot = fs.existsSync(DB_FILE) ? fs.readFileSync(DB_FILE, "utf-8") : null;

const restoreSnapshot = () => {
  if (originalSnapshot !== null) {
    fs.writeFileSync(DB_FILE, originalSnapshot, "utf-8");
  }
};

try {
  // Force JSON driver for local automated unit test
  process.env.DB_DRIVER = "json";

  const { userRepo, listingRepo, chatRepo, dealRepo } = await import("../repositories/index.js");

  // 1. Seed fresh test buyer, seller, listing, and chat
  const seller = await userRepo.create({
    id: `test_seller_${Date.now()}`,
    name: "Test Seller",
    email: `seller_${Date.now()}@campus.edu`,
    branch: "Computer Engineering",
    year: "3rd Year",
    role: "student",
    isVerified: true,
  });

  const buyer = await userRepo.create({
    id: `test_buyer_${Date.now()}`,
    name: "Test Buyer",
    email: `buyer_${Date.now()}@campus.edu`,
    branch: "Computer Engineering",
    year: "2nd Year",
    role: "student",
    isVerified: true,
  });

  const listing = await listingRepo.create({
    userId: seller.id,
    type: "Sell",
    category: "Books & Notes",
    title: "Phase 2 Concurrency Test Book",
    condition: "Good",
    price: 300,
    targetBranch: "Computer Engineering",
    targetYear: "2nd Year",
  });

  const chat = await chatRepo.createChat({
    listingId: listing.id,
    buyerId: buyer.id,
    sellerId: seller.id,
    initialMessage: "Is this available?",
  });

  // 2. Parallel deal confirmations test:
  //    Buyer + Seller confirm concurrently AND a duplicate buyer confirm fires at the exact same tick.
  //    Per-listing mutex lock ensures:
  //    - Buyer & Seller confirmations succeed (1 completion)
  //    - Duplicate buyer confirmation fails with 400/409
  //    - Seller.dealsCount increments by exactly 1 (never double-sold!)
  const sellerInitialDeals = seller.dealsCount || 0;

  const results = await Promise.allSettled([
    dealRepo.confirmDeal({ listingId: listing.id, chatId: chat.id, userId: buyer.id }),
    dealRepo.confirmDeal({ listingId: listing.id, chatId: chat.id, userId: seller.id }),
    dealRepo.confirmDeal({ listingId: listing.id, chatId: chat.id, userId: buyer.id }),
  ]);

  const fulfilled = results.filter((r) => r.status === "fulfilled");
  const rejected = results.filter((r) => r.status === "rejected");

  assert.equal(fulfilled.length, 2, `Expected 2 fulfilled confirmations, got ${fulfilled.length}`);
  assert.equal(rejected.length, 1, `Expected 1 rejected duplicate confirmation, got ${rejected.length}`);
  assert.ok(
    [400, 409].includes(rejected[0].reason?.status),
    `Expected 400/409 on duplicate confirm, got ${rejected[0].reason?.status}`
  );

  const updatedListing = await listingRepo.findById(listing.id);
  const updatedSeller = await userRepo.findById(seller.id);
  assert.equal(updatedListing.status, "Sold");
  assert.equal(updatedSeller.dealsCount, sellerInitialDeals + 1, "dealsCount incremented more than once!");
  console.log("PASS: Parallel deal confirmations serialized without double-sell");

  // 3. Persistence on disk check (verify campus_db.json contains the persisted records)
  const diskData = JSON.parse(fs.readFileSync(DB_FILE, "utf-8"));
  assert.ok(diskData.listings.some((l) => l.id === listing.id && l.status === "Sold"));
  console.log("PASS: Created listing and Sold state persisted to disk");

  // 4. Cursor pagination on listings
  const page1 = await listingRepo.listPaginated({ limit: 2 });
  assert.equal(page1.listings.length, 2);
  assert.equal(page1.hasMore, true);
  assert.ok(page1.nextCursor);

  const page2 = await listingRepo.listPaginated({ limit: 2, cursor: page1.nextCursor });
  assert.ok(page2.listings.length >= 1);
  const page1Ids = new Set(page1.listings.map((l) => l.id));
  assert.ok(
    page2.listings.every((l) => !page1Ids.has(l.id)),
    "Cursor pagination returned duplicate item across pages!"
  );
  console.log("PASS: Cursor-based pagination on listings returns disjoint pages");

  // 5. Cursor pagination on chat messages
  for (let i = 1; i <= 5; i++) {
    await chatRepo.appendMessage(chat.id, {
      senderId: i % 2 === 0 ? seller.id : buyer.id,
      text: `Message ${i}`,
    });
  }
  const msgPage1 = await chatRepo.getMessagesPaginated(chat.id, { limit: 3 });
  assert.equal(msgPage1.messages.length, 3);
  assert.equal(msgPage1.hasMore, true);
  const msgPage2 = await chatRepo.getMessagesPaginated(chat.id, {
    limit: 3,
    cursor: msgPage1.nextCursor,
  });
  const msg1Ids = new Set(msgPage1.messages.map((m) => m.id));
  assert.ok(
    msgPage2.messages.every((m) => !msg1Ids.has(m.id)),
    "Message cursor pagination returned duplicate message!"
  );
  console.log("PASS: Cursor-based pagination on chat messages returns disjoint older pages");
} finally {
  restoreSnapshot();
}

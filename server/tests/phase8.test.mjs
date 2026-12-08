/* global process, console, Buffer */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import jwt from "jsonwebtoken";
import sharp from "sharp";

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
  const out = { statusCode: 200, body: null, cookiesCleared: [] };
  return {
    status(code) {
      out.statusCode = code;
      return this;
    },
    json(payload) {
      out.body = payload;
      return out;
    },
    clearCookie(name) {
      out.cookiesCleared.push(name);
      return this;
    },
    _out: out,
  };
};

try {
  process.env.DB_DRIVER = "json";
  process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_for_phase8_32chars_min";

  const { assertValidImageBuffer } = await import("../utils/fileSecurity.js");
  const { sanitizeAndProcessImage } = await import("../services/storageService.js");
  const { userRepo, listingRepo, chatRepo, dealRepo } = await import("../repositories/index.js");
  const { blockUser, unblockUser, reportListingOrUser } = await import(
    "../controllers/safetyController.js"
  );
  const { getListings, renewListing } = await import("../controllers/listingController.js");
  const { startOrGetChat, sendMessage } = await import("../controllers/chatController.js");
  const { getUserProfile, deleteMyAccount } = await import("../controllers/userController.js");
  const {
    getAdminStats,
    getAdminReports,
    updateAdminReport,
    setListingVisibility,
    banOrUnbanUser,
    getAdminUserHistory,
  } = await import("../controllers/adminController.js");
  const { authenticateJWT, requireRole } = await import("../middleware/auth.js");

  const suffix = Date.now();
  const alice = await userRepo.create({
    id: `p8_alice_${suffix}`,
    name: "Phase8 Alice",
    email: `p8_alice_${suffix}@college.edu`,
    role: "student",
    phone: "9876543210",
    hostel: "Girls Hostel A",
    pickupLocation: "Main Library",
    passwordHash: "hash",
  });
  const bob = await userRepo.create({
    id: `p8_bob_${suffix}`,
    name: "Phase8 Bob",
    email: `p8_bob_${suffix}@college.edu`,
    role: "student",
    phone: "9123456789",
    hostel: "Boys Hostel Block 2",
    pickupLocation: "SAC Counter",
    passwordHash: "hash",
  });
  const admin = await userRepo.create({
    id: `p8_admin_${suffix}`,
    name: "Phase8 Admin",
    email: `p8_admin_${suffix}@college.edu`,
    role: "admin",
    passwordHash: "hash",
  });

  // ── 1. Upload Security: magic bytes + EXIF stripping ───────────────────────
  assert.throws(
    () => assertValidImageBuffer(Buffer.from("%PDF-1.4 disguised payload")),
    (err) => err?.code === "INVALID_IMAGE_MAGIC_BYTES"
  );

  const jpegWithExif = await sharp({
    create: { width: 32, height: 32, channels: 3, background: { r: 27, g: 42, b: 71 } },
  })
    .jpeg()
    .withMetadata({ exif: { IFD0: { Copyright: "GPS-Test-EXIF" } } })
    .toBuffer();

  const sanitized = await sanitizeAndProcessImage(jpegWithExif);
  assert.ok(Buffer.isBuffer(sanitized));
  const metaAfter = await sharp(sanitized).metadata();
  assert.equal(metaAfter.format, "webp");
  assert.equal(metaAfter.exif, undefined, "EXIF metadata must be stripped");

  // ── 2. 30-day listing auto-expiry & renewal ──────────────────────────────
  const bobListing = await listingRepo.create({
    userId: bob.id,
    type: "Sell",
    category: "Books & Notes",
    title: `Phase8 Calculus Book ${suffix}`,
    condition: "Good",
    price: 350,
    location: "Block 2",
  });
  assert.ok(bobListing.expiresAt);
  assert.equal(bobListing.isExpired, false);
  assert.ok(bobListing.expiresInDays >= 29 && bobListing.expiresInDays <= 30);

  // Force expiry to yesterday
  await listingRepo.updateById(bobListing.id, {
    expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  });

  const publicAfterExpiryRes = makeRes();
  await getListings({ query: {}, validated: { query: {} } }, publicAfterExpiryRes);
  assert.equal(
    publicAfterExpiryRes._out.body.listings.some((l) => l.id === bobListing.id),
    false,
    "Expired listing must be excluded from public feed"
  );

  const ownerFeedRes = makeRes();
  await getListings({ user: { id: bob.id, role: "student" }, query: {}, validated: { query: {} } }, ownerFeedRes);
  const ownersCopy = ownerFeedRes._out.body.listings.find((l) => l.id === bobListing.id);
  assert.ok(ownersCopy && ownersCopy.isExpired === true, "Owner still sees expired item to renew");

  const renewRes = makeRes();
  await renewListing({ params: { id: bobListing.id }, user: { id: bob.id, role: "student" } }, renewRes);
  assert.equal(renewRes._out.body.listing.isExpired, false);

  // ── 3. Privacy: phone/hostel hidden until two-sided deal lock ────────────
  const preDealProfileRes = makeRes();
  await getUserProfile(
    { params: { id: bob.id }, user: { id: alice.id, role: "student" } },
    preDealProfileRes
  );
  assert.equal(preDealProfileRes._out.body.contactUnlocked, false);
  assert.equal(preDealProfileRes._out.body.phone, undefined);
  assert.equal(preDealProfileRes._out.body.hostel, undefined);

  const chat = await chatRepo.createChat({
    listingId: bobListing.id,
    buyerId: alice.id,
    sellerId: bob.id,
    initialMessage: "Is this available?",
  });
  await dealRepo.confirmDeal({ listingId: bobListing.id, userId: alice.id, chatId: chat.id, agreedPrice: 300 });
  await dealRepo.confirmDeal({ listingId: bobListing.id, userId: bob.id, chatId: chat.id, agreedPrice: 300 });

  const postDealProfileRes = makeRes();
  await getUserProfile(
    { params: { id: bob.id }, user: { id: alice.id, role: "student" } },
    postDealProfileRes
  );
  assert.equal(postDealProfileRes._out.body.contactUnlocked, true);
  assert.equal(postDealProfileRes._out.body.phone, "9123456789");
  assert.equal(postDealProfileRes._out.body.hostel, "Boys Hostel Block 2");

  // ── 4. Blocking enforcement ──────────────────────────────────────────────
  const blockRes = makeRes();
  await blockUser({ params: { id: bob.id }, user: { id: alice.id } }, blockRes);
  assert.equal(blockRes._out.statusCode, 200);

  const blockedFeedRes = makeRes();
  await getListings({ user: { id: alice.id, role: "student" }, query: {}, validated: { query: {} } }, blockedFeedRes);
  assert.equal(
    blockedFeedRes._out.body.listings.some((l) => l.userId === bob.id),
    false,
    "Blocked user's listings must be hidden"
  );

  const blockedChatStartRes = makeRes();
  await startOrGetChat({ body: { listingId: bobListing.id }, user: { id: alice.id } }, blockedChatStartRes);
  assert.equal(blockedChatStartRes._out.statusCode, 403);
  assert.equal(blockedChatStartRes._out.body.error.code, "USER_BLOCKED");

  const blockedMsgRes = makeRes();
  await sendMessage(
    { params: { id: chat.id }, user: { id: alice.id }, body: { text: "Hello?" } },
    blockedMsgRes
  );
  assert.equal(blockedMsgRes._out.statusCode, 403);
  assert.equal(blockedMsgRes._out.body.error.code, "USER_BLOCKED");

  await unblockUser({ params: { id: bob.id }, user: { id: alice.id } }, makeRes());

  // ── 5. Admin moderation, report queue, listing hide, ban, and delete ─────
  const forbiddenAdminRes = makeRes();
  let nextCalled = false;
  requireRole("admin")(
    { user: { id: alice.id, role: "student" } },
    forbiddenAdminRes,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, false);
  assert.equal(forbiddenAdminRes._out.statusCode, 403);

  const repRes = makeRes();
  await reportListingOrUser(
    {
      user: { id: alice.id },
      body: { targetType: "listing", targetId: bobListing.id, reason: "Fake / Spam listing" },
    },
    repRes
  );
  assert.equal(repRes._out.statusCode, 201);
  const reportId = repRes._out.body.report.id;

  const adminReportsRes = makeRes();
  await getAdminReports({ query: { status: "Pending Review" } }, adminReportsRes);
  assert.ok(adminReportsRes._out.body.reports.some((r) => r.id === reportId));

  const updateRepRes = makeRes();
  await updateAdminReport(
    { params: { id: reportId }, body: { status: "Action Taken", moderatorNote: "Verified" } },
    updateRepRes
  );
  assert.equal(updateRepRes._out.body.report.status, "Action Taken");

  const hideRes = makeRes();
  await setListingVisibility(
    { params: { id: bobListing.id }, body: { isHidden: true, reason: "Policy violation" } },
    hideRes
  );
  assert.equal(hideRes._out.body.listing.isHidden, true);

  const feedAfterHideRes = makeRes();
  await getListings({ query: {}, validated: { query: {} } }, feedAfterHideRes);
  assert.equal(feedAfterHideRes._out.body.listings.some((l) => l.id === bobListing.id), false);

  const banRes = makeRes();
  await banOrUnbanUser(
    { params: { id: bob.id }, user: { id: admin.id }, body: { isBanned: true, reason: "Abuse" } },
    banRes
  );
  assert.equal(banRes._out.body.user.isBanned, true);

  const bobToken = jwt.sign({ id: bob.id, email: bob.email, role: "student" }, process.env.JWT_SECRET, {
    expiresIn: "1h",
  });
  const authCheckRes = makeRes();
  let authNext = false;
  await authenticateJWT(
    { headers: { authorization: `Bearer ${bobToken}` }, cookies: {} },
    authCheckRes,
    () => {
      authNext = true;
    }
  );
  assert.equal(authNext, false);
  assert.equal(authCheckRes._out.statusCode, 403);
  assert.equal(authCheckRes._out.body.error.code, "ACCOUNT_BANNED");

  const historyRes = makeRes();
  await getAdminUserHistory({ params: { id: bob.id } }, historyRes);
  assert.equal(historyRes._out.body.user.id, bob.id);
  assert.ok(historyRes._out.body.listings.some((l) => l.id === bobListing.id));

  const statsRes = makeRes();
  await getAdminStats({}, statsRes);
  assert.ok(statsRes._out.body.stats.totalUsers >= 3);

  // Account & data self-deletion
  const delRes = makeRes();
  await deleteMyAccount({ user: { id: bob.id } }, delRes);
  assert.equal(delRes._out.body.success, true);
  assert.equal(await userRepo.findById(bob.id), null);
  assert.equal(await listingRepo.countByUserId(bob.id), 0);

  console.log("✅ Phase 8 tests passed: upload security, expiry, privacy, blocking, admin, delete.");
} finally {
  restoreSnapshot();
}

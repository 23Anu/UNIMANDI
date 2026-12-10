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

  const { userRepo, listingRepo } = await import("../repositories/index.js");
  const { getWishlist, addToWishlist, removeFromWishlist } = await import(
    "../controllers/wishlistController.js"
  );
  const { renewListing } = await import("../controllers/listingController.js");

  const suffix = Date.now();
  const seller = await userRepo.create({
    id: `p6_seller_${suffix}`,
    name: "Phase6 Seller",
    email: `p6_seller_${suffix}@college.edu`,
    role: "student",
    passwordHash: "hash",
  });
  const buyer = await userRepo.create({
    id: `p6_buyer_${suffix}`,
    name: "Phase6 Buyer",
    email: `p6_buyer_${suffix}@college.edu`,
    role: "student",
    passwordHash: "hash",
  });

  const item = await listingRepo.create({
    userId: seller.id,
    title: "Gate Study Guide",
    price: 350,
    type: "Sell",
    category: "Books & Notes",
    condition: "Good",
  });

  // 1. Add to wishlist (authenticated buyer)
  const addRes = makeRes();
  await addToWishlist({ user: { id: buyer.id }, body: { listingId: item.id } }, addRes);
  assert.equal(addRes._out.statusCode, 201);
  assert.deepEqual(addRes._out.body.listingIds, [item.id]);

  // Idempotent duplicate add stays length 1
  const dupRes = makeRes();
  await addToWishlist({ user: { id: buyer.id }, body: { listingId: item.id } }, dupRes);
  assert.equal(dupRes._out.statusCode, 201);
  assert.equal(dupRes._out.body.listingIds.length, 1);

  // Get wishlist returns item & listingIds
  const getRes = makeRes();
  await getWishlist({ user: { id: buyer.id } }, getRes);
  assert.equal(getRes._out.statusCode, 200);
  assert.equal(getRes._out.body.listings[0].id, item.id);

  // Unknown listing ID rejected with 404
  const notFoundRes = makeRes();
  await addToWishlist({ user: { id: buyer.id }, body: { listingId: "missing_999" } }, notFoundRes);
  assert.equal(notFoundRes._out.statusCode, 404);

  // Remove from wishlist
  const delRes = makeRes();
  await removeFromWishlist({ user: { id: buyer.id }, params: { listingId: item.id } }, delRes);
  assert.equal(delRes._out.statusCode, 200);
  assert.deepEqual(delRes._out.body.listingIds, []);

  // 2. Listing renew ownership & Available reset
  await listingRepo.updateStatus(item.id, "Sold");
  const forbiddenRenew = makeRes();
  await renewListing({ params: { id: item.id }, user: { id: buyer.id, role: "student" } }, forbiddenRenew);
  assert.equal(forbiddenRenew._out.statusCode, 403);

  const okRenew = makeRes();
  await renewListing({ params: { id: item.id }, user: { id: seller.id, role: "student" } }, okRenew);
  assert.equal(okRenew._out.statusCode, 200);
  assert.equal(okRenew._out.body.listing.status, "Available");

  console.log("PHASE6_TESTS_OK");
} finally {
  restoreSnapshot();
}

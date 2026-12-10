import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { withTransaction, getPool } from "../config/pg.js";
import { toDeterministicUuid } from "../utils/uuid.js";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DB_FILE = path.join(__dirname, "../data/campus_db.json");

const args = process.argv.slice(2);
const isDryRun = args.includes("--dry-run");
const fileArg = args.find((a) => a.startsWith("--file="));
const dbFile = fileArg ? path.resolve(fileArg.slice(7)) : DEFAULT_DB_FILE;

const VALID_LISTING_STATUS = new Set(["Available", "Reserved", "Sold", "Rented Out"]);
const VALID_ROLES = new Set(["student", "merchant", "admin"]);

const main = async () => {
  if (!fs.existsSync(dbFile)) {
    console.error(`❌ Database file not found: ${dbFile}`);
    process.exit(1);
  }

  const raw = JSON.parse(fs.readFileSync(dbFile, "utf-8"));
  const users = raw.users || [];
  const listings = raw.listings || [];
  const products = raw.products || [];
  const orders = raw.orders || [];
  const chats = raw.chats || [];
  const ratings = raw.ratings || [];
  const reports = raw.reports || [];
  const blockedUsers = raw.blockedUsers || [];

  const campusSlug = process.env.DEFAULT_CAMPUS_SLUG || "nit-pune";
  const campusUuid = toDeterministicUuid("campus", campusSlug);

  let inlineDataUriCount = 0;
  listings.forEach((l) => {
    (l.images || []).forEach((img) => {
      if (typeof img === "string" && img.startsWith("data:")) inlineDataUriCount++;
    });
  });

  console.log("📦 UniMandi JSON -> Postgres Migration Summary");
  console.log(`   Source file:       ${dbFile}`);
  console.log(`   Mode:              ${isDryRun ? "DRY RUN (no DB writes)" : "LIVE IMPORT"}`);
  console.log(`   Default campus:    ${campusSlug} -> ${campusUuid}`);
  console.log(`   Users:             ${users.length}`);
  console.log(`   Listings:          ${listings.length}`);
  console.log(`   Inline data URIs:  ${inlineDataUriCount} (skipped unless uploaded to object storage)`);
  console.log(`   Store products:    ${products.length}`);
  console.log(`   Store orders:      ${orders.length}`);
  console.log(`   Chats:             ${chats.length}`);
  console.log(`   Ratings:           ${ratings.length}`);
  console.log(`   Reports:           ${reports.length}`);
  console.log(`   Blocks:            ${blockedUsers.length}`);

  if (isDryRun) {
    console.log("✅ Dry run completed successfully. No database changes made.");
    return;
  }

  if (!process.env.DATABASE_URL) {
    console.error("❌ DATABASE_URL is required to run live migration.");
    process.exit(1);
  }

  await withTransaction(async (client) => {
    // 1. Default campus
    await client.query(
      `INSERT INTO campuses (id, slug, name)
       VALUES ($1, $2, $3)
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name`,
      [campusUuid, campusSlug, "National Institute of Technology, Pune"]
    );

    // 2. Users
    const userUuidMap = new Map();
    for (const u of users) {
      const uid = toDeterministicUuid("user", u.id);
      userUuidMap.set(u.id, uid);
      const role = VALID_ROLES.has(u.role) ? u.role : "student";
      await client.query(
        `INSERT INTO users (
          id, campus_id, external_id, google_id, name, email, phone, college, branch, year,
          semester, roll_no, bio, address_type, room_no, building_name, street_area, landmark,
          city, state, pincode, pickup_location, full_address, hostel, role, is_verified,
          is_email_verified, is_phone_verified, is_address_verified, is_profile_complete,
          avatar, trust_score, deals_count, created_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
          $11, $12, $13, $14, $15, $16, $17, $18,
          $19, $20, $21, $22, $23, $24, $25, $26,
          $27, $28, $29, $30, $31, $32, $33, COALESCE($34::timestamptz, NOW())
        )
        ON CONFLICT (external_id) DO UPDATE SET
          name = EXCLUDED.name,
          branch = EXCLUDED.branch,
          year = EXCLUDED.year,
          role = EXCLUDED.role,
          is_verified = EXCLUDED.is_verified,
          is_profile_complete = EXCLUDED.is_profile_complete`,
        [
          uid,
          campusUuid,
          u.id,
          u.googleId || null,
          u.name || "Campus Student",
          u.email ? u.email.toLowerCase() : null,
          u.phone || "",
          u.college || "",
          u.branch || "",
          u.year || "",
          u.semester || "",
          u.rollNo || "",
          u.bio || "",
          u.addressType || "Campus Hostel / Dorm",
          u.roomNo || "",
          u.buildingName || "",
          u.streetArea || "",
          u.landmark || "",
          u.city || "",
          u.state || "",
          u.pincode || "",
          u.pickupLocation || "",
          u.fullAddress || "",
          u.hostel || "",
          role,
          Boolean(u.isVerified),
          Boolean(u.isEmailVerified),
          Boolean(u.isPhoneVerified),
          Boolean(u.isAddressVerified),
          Boolean(u.isProfileComplete),
          u.avatar || "",
          Number(u.trustScore ?? 5),
          Number(u.dealsCount ?? 0),
          u.createdAt || null,
        ]
      );
    }

    // 3. Listings & listing_images
    const listingUuidMap = new Map();
    for (const l of listings) {
      const lid = toDeterministicUuid("listing", l.id);
      const ownerUuid = userUuidMap.get(l.userId) || toDeterministicUuid("user", l.userId);
      listingUuidMap.set(l.id, lid);
      const status = VALID_LISTING_STATUS.has(l.status) ? l.status : "Available";
      const type = l.type === "Rent" ? "Rent" : "Sell";

      await client.query(
        `INSERT INTO listings (
          id, campus_id, user_id, external_id, type, category, subcategory, title, description,
          condition, price, rent_duration, location, status, gender_target, target_branch,
          target_year, views, created_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9,
          $10, $11, $12, $13, $14, $15, $16,
          $17, $18, COALESCE($19::timestamptz, NOW())
        )
        ON CONFLICT (external_id) DO UPDATE SET
          status = EXCLUDED.status,
          price = EXCLUDED.price,
          views = EXCLUDED.views`,
        [
          lid,
          campusUuid,
          ownerUuid,
          l.id,
          type,
          l.category || "General",
          l.subcategory || "General",
          l.title || "Untitled Listing",
          l.description || "",
          l.condition || "Good",
          Math.max(1, Number(l.price) || 1),
          l.rentDuration || null,
          l.location || "Campus / Hostel",
          status,
          l.genderTarget || "Any",
          l.targetBranch || "All Branches",
          l.targetYear || "All Years",
          Number(l.views ?? 0),
          l.createdAt || null,
        ]
      );

      await client.query("DELETE FROM listing_images WHERE listing_id = $1", [lid]);
      const urlImages = (l.images || []).filter(
        (img) => typeof img === "string" && !img.startsWith("data:")
      );
      for (let idx = 0; idx < urlImages.length; idx++) {
        await client.query(
          "INSERT INTO listing_images (listing_id, url, position) VALUES ($1, $2, $3)",
          [lid, urlImages[idx], idx]
        );
      }
    }

    // 4. Chats, messages, offers, deals
    for (const c of chats) {
      const cid = toDeterministicUuid("chat", c.id);
      const lid = listingUuidMap.get(c.listingId);
      const buyerUuid = userUuidMap.get(c.buyerId);
      const sellerUuid = userUuidMap.get(c.sellerId);
      if (!lid || !buyerUuid || !sellerUuid) continue;

      await client.query(
        `INSERT INTO chats (id, external_id, listing_id, buyer_id, seller_id, final_amount, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::timestamptz, NOW()))
         ON CONFLICT (listing_id, buyer_id) DO UPDATE SET
           final_amount = COALESCE(EXCLUDED.final_amount, chats.final_amount),
           external_id = EXCLUDED.external_id`,
        [cid, c.id, lid, buyerUuid, sellerUuid, c.finalAmount || null, c.updatedAt || null]
      );

      for (const m of c.messages || []) {
        const mid = toDeterministicUuid("message", `${c.id}:${m.id}`);
        const isSystem = m.senderId === "system";
        const senderUuid = isSystem ? null : userUuidMap.get(m.senderId) || null;
        const msgType = ["text", "offer", "system"].includes(m.type) ? m.type : "text";
        await client.query(
          `INSERT INTO messages (id, external_id, chat_id, sender_id, is_system, type, text, offer_amount, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9::timestamptz, NOW()))
           ON CONFLICT (external_id) DO NOTHING`,
          [
            mid,
            `${c.id}:${m.id}`,
            cid,
            senderUuid,
            isSystem,
            msgType,
            m.text || "",
            m.offerAmount || null,
            m.timestamp || null,
          ]
        );
      }

      if (c.activeOffer && userUuidMap.get(c.activeOffer.offeredBy)) {
        const oid = toDeterministicUuid("offer", c.id);
        const offerStatus = ["pending", "accepted", "declined", "countered", "expired"].includes(
          c.activeOffer.status
        )
          ? c.activeOffer.status
          : "pending";
        await client.query(
          `INSERT INTO offers (id, chat_id, offered_by, amount, counter_amount, status, is_final_price, note)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (id) DO NOTHING`,
          [
            oid,
            cid,
            userUuidMap.get(c.activeOffer.offeredBy),
            Math.max(1, Number(c.activeOffer.amount) || 1),
            c.activeOffer.counterAmount || null,
            offerStatus,
            Boolean(c.activeOffer.isFinalPrice),
            c.activeOffer.note || "",
          ]
        );
      }

      if (c.dealConfirmation) {
        const did = toDeterministicUuid("deal", c.id);
        await client.query(
          `INSERT INTO deals (
            id, chat_id, listing_id, buyer_id, seller_id, agreed_price,
            buyer_confirmed, seller_confirmed, completed_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          ON CONFLICT (chat_id) DO NOTHING`,
          [
            did,
            cid,
            lid,
            buyerUuid,
            sellerUuid,
            Math.max(1, Number(c.finalAmount || c.activeOffer?.amount || 1)),
            Boolean(c.dealConfirmation.buyerConfirmed),
            Boolean(c.dealConfirmation.sellerConfirmed),
            c.dealConfirmation.completedAt || null,
          ]
        );
      }
    }

    // 5. Store products & orders
    const productUuidMap = new Map();
    for (const p of products) {
      const pid = toDeterministicUuid("product", p.id);
      productUuidMap.set(p.id, pid);
      await client.query(
        `INSERT INTO store_products (
          id, external_id, name, category, price, original_price, in_stock, stock_count,
          unit, image, description, is_bestseller
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        ON CONFLICT (external_id) DO UPDATE SET
          stock_count = EXCLUDED.stock_count,
          in_stock = EXCLUDED.in_stock`,
        [
          pid,
          p.id,
          p.name,
          p.category,
          Math.max(1, Number(p.price) || 1),
          p.originalPrice || null,
          Boolean(p.inStock),
          Math.max(0, Number(p.stockCount ?? 0)),
          p.unit || "piece",
          p.image || "",
          p.description || "",
          Boolean(p.isBestseller),
        ]
      );
    }

    for (const o of orders) {
      const oid = toDeterministicUuid("order", o.id);
      const studentUuid = userUuidMap.get(o.studentId);
      if (!studentUuid) continue;
      const status = ["Pending Payment", "Ready for Pickup", "Picked Up / Completed", "Cancelled"].includes(
        o.status
      )
        ? o.status
        : "Ready for Pickup";
      await client.query(
        `INSERT INTO store_orders (
          id, external_id, pickup_code, student_id, student_name, student_roll, student_branch,
          total_amount, status, pickup_slot, pickup_location, qr_data_payload,
          payment_method, payment_id, payment_status, placed_at, completed_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7,
          $8, $9, $10, $11, $12,
          $13, $14, 'paid', COALESCE($15::timestamptz, NOW()), $16
        )
        ON CONFLICT (pickup_code) DO NOTHING`,
        [
          oid,
          o.id,
          o.pickupCode,
          studentUuid,
          o.studentName || "Campus Student",
          o.studentRoll || "",
          o.studentBranch || "",
          Math.max(0, Number(o.totalAmount) || 0),
          status,
          o.pickupSlot || "Today, Counter Pickup (SAC Counter #2)",
          o.pickupLocation || "UniMandi SAC Central Store Counter #2",
          o.qrDataPayload || `UNIMANDI-SAC-${o.pickupCode}`,
          o.paymentMethod || "Razorpay UPI",
          o.paymentId || "",
          o.placedAt || null,
          o.completedAt || null,
        ]
      );

      const existingItems = await client.query(
        "SELECT 1 FROM store_order_items WHERE order_id = $1 LIMIT 1",
        [oid]
      );
      if (existingItems.rowCount === 0) {
        for (const item of o.items || []) {
          await client.query(
            `INSERT INTO store_order_items (order_id, product_id, product_name, unit_price, quantity)
             VALUES ($1, $2, $3, $4, $5)`,
            [
              oid,
              productUuidMap.get(item.productId) || null,
              item.name || "Store Item",
              Math.max(0, Number(item.price) || 0),
              Math.max(1, Number(item.quantity) || 1),
            ]
          );
        }
      }
    }

    // 6. Ratings, reports, blocks
    for (const r of ratings) {
      const lid = listingUuidMap.get(r.dealListingId);
      const fromUuid = userUuidMap.get(r.fromUserId);
      const toUuid = userUuidMap.get(r.toUserId);
      if (!lid || !fromUuid || !toUuid) continue;
      await client.query(
        `INSERT INTO ratings (id, external_id, deal_listing_id, from_user_id, to_user_id, rating, tags, comment)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (deal_listing_id, from_user_id) DO NOTHING`,
        [
          toDeterministicUuid("rating", r.id),
          r.id,
          lid,
          fromUuid,
          toUuid,
          Number(r.rating),
          r.tags || [],
          r.comment || "",
        ]
      );
    }

    for (const rep of reports) {
      const reporterUuid = userUuidMap.get(rep.reporterId);
      if (!reporterUuid) continue;
      await client.query(
        `INSERT INTO reports (id, external_id, reporter_id, target_type, target_id, reason, description)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (external_id) DO NOTHING`,
        [
          toDeterministicUuid("report", rep.id),
          rep.id,
          reporterUuid,
          ["listing", "user", "message"].includes(rep.targetType) ? rep.targetType : "listing",
          String(rep.targetId),
          rep.reason || "Reported",
          rep.description || "",
        ]
      );
    }

    for (const b of blockedUsers) {
      const blockerUuid = userUuidMap.get(b.blockerId);
      const blockedUuid = userUuidMap.get(b.blockedId);
      if (!blockerUuid || !blockedUuid || blockerUuid === blockedUuid) continue;
      await client.query(
        `INSERT INTO blocks (blocker_id, blocked_id)
         VALUES ($1, $2)
         ON CONFLICT (blocker_id, blocked_id) DO NOTHING`,
        [blockerUuid, blockedUuid]
      );
    }
  });

  console.log("✅ Live Postgres migration completed idempotently!");
};

main()
  .catch((err) => {
    console.error("❌ Migration failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    const p = getPool();
    if (p) await p.end();
  });

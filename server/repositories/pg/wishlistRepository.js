import { query } from "../../config/pg.js";
import { isUuid } from "../../utils/uuid.js";
import { RepoError } from "../errors.js";

export const wishlistRepo = {
  async listForUser(userId) {
    const res = await query(
      `SELECT l.*,
              COALESCE(l.external_id, l.id::text) AS public_id,
              COALESCE(
                ARRAY(SELECT li.url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.position ASC),
                ARRAY[]::TEXT[]
              ) AS images
       FROM wishlist_items w
       JOIN listings l ON l.id = w.listing_id
       WHERE w.user_id = $1
       ORDER BY w.created_at DESC`,
      [userId]
    );
    const listingIds = res.rows.map((r) => r.public_id);
    const mapped = res.rows.map((r) => ({
      id: r.public_id,
      userId: r.user_id,
      type: r.type,
      category: r.category,
      subcategory: r.subcategory,
      title: r.title,
      description: r.description,
      condition: r.condition,
      price: Number(r.price),
      rentDuration: r.rent_duration,
      location: r.location,
      status: r.status,
      genderTarget: r.gender_target,
      targetBranch: r.target_branch,
      targetYear: r.target_year,
      images: r.images || [],
      createdAt: r.created_at,
    }));
    return { listingIds, listings: mapped };
  },

  async add(userId, listingId) {
    const targetRes = await query(
      `SELECT id FROM listings WHERE ${isUuid(listingId) ? "id = $1" : "external_id = $1"} LIMIT 1`,
      [listingId]
    );
    const row = targetRes.rows[0];
    if (!row) {
      throw new RepoError(404, "LISTING_NOT_FOUND", "Listing not found.");
    }

    await query(
      `INSERT INTO wishlist_items (user_id, listing_id)
       VALUES ($1, $2)
       ON CONFLICT (user_id, listing_id) DO NOTHING`,
      [userId, row.id]
    );
    return this.listForUser(userId);
  },

  async remove(userId, listingId) {
    await query(
      `DELETE FROM wishlist_items w
       USING listings l
       WHERE w.listing_id = l.id
         AND w.user_id = $1
         AND ${isUuid(listingId) ? "l.id = $2" : "(l.external_id = $2 OR l.id::text = $2)"}`,
      [userId, listingId]
    );
    return this.listForUser(userId);
  },
};

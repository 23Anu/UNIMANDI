import { query, withTransaction } from "../../config/pg.js";
import { encodeCursor, decodeCursor } from "../../utils/pagination.js";
import { isUuid, toDeterministicUuid } from "../../utils/uuid.js";

const DAY_MS = 24 * 60 * 60 * 1000;

const mapListingRow = (row, images = []) => {
  if (!row) return null;
  const expiresAtIso =
    row.expires_at instanceof Date ? row.expires_at.toISOString() : row.expires_at || null;
  const expTs = expiresAtIso ? new Date(expiresAtIso).getTime() : NaN;
  const msLeft = Number.isFinite(expTs) ? expTs - Date.now() : null;
  return {
    id: row.id,
    campusId: row.campus_id,
    userId: row.user_id,
    type: row.type,
    category: row.category,
    subcategory: row.subcategory,
    title: row.title,
    description: row.description,
    condition: row.condition,
    price: Number(row.price),
    rentDuration: row.rent_duration,
    location: row.location,
    status: row.status,
    genderTarget: row.gender_target,
    images: images.length > 0 ? images : row.images || [],
    targetBranch: row.target_branch,
    targetYear: row.target_year,
    views: Number(row.views ?? 0),
    isHidden: Boolean(row.is_hidden),
    hiddenReason: row.hidden_reason || null,
    expiresAt: expiresAtIso,
    isExpired: msLeft !== null ? msLeft <= 0 : false,
    expiresInDays: msLeft !== null ? Math.max(0, Math.ceil(msLeft / DAY_MS)) : 30,
    relevanceScore: row.relevance_score !== undefined ? Number(row.relevance_score) : undefined,
    seller: row.seller_id
      ? {
          id: row.seller_id,
          name: row.seller_name,
          branch: row.seller_branch,
          year: row.seller_year,
          isVerified: Boolean(row.seller_is_verified),
          trustScore: Number(row.seller_trust_score ?? 5),
          avatar: row.seller_avatar || "",
          isBanned: Boolean(row.seller_is_banned),
          ...(row.seller_deals_count !== undefined && {
            dealsCount: Number(row.seller_deals_count),
          }),
        }
      : null,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
  };
};

export const listingRepo = {
  async listPaginated({
    category,
    subcategory,
    location,
    gender,
    genderTarget,
    type,
    status,
    minPrice,
    maxPrice,
    search,
    userBranch,
    userYear,
    userId,
    excludedUserIds = [],
    includeOwnUserId = null,
    includeModerated = false,
    cursor,
    limit = 50,
  } = {}) {
    const params = [userBranch || "", userYear || ""];
    const where = [];
    let idx = 3;

    if (userId) {
      where.push(`l.user_id = $${idx++}`);
      params.push(userId);
    }

    if (!includeModerated) {
      where.push("COALESCE(u.is_banned, false) = false");
      if (includeOwnUserId) {
        where.push(`(COALESCE(l.is_hidden, false) = false OR l.user_id::text = $${idx})`);
        where.push(`(l.expires_at IS NULL OR l.expires_at > NOW() OR l.user_id::text = $${idx})`);
        params.push(String(includeOwnUserId));
        idx++;
      } else {
        where.push("COALESCE(l.is_hidden, false) = false");
        where.push("(l.expires_at IS NULL OR l.expires_at > NOW())");
      }
    }

    if (Array.isArray(excludedUserIds) && excludedUserIds.length > 0) {
      where.push(`NOT (l.user_id::text = ANY($${idx++}::text[]))`);
      params.push(excludedUserIds.map(String));
    }

    if (category && category !== "All") {
      where.push(`LOWER(l.category) = LOWER($${idx++})`);
      params.push(category);
    }
    if (subcategory && subcategory !== "All" && subcategory !== "All Items") {
      where.push(`LOWER(l.subcategory) = LOWER($${idx++})`);
      params.push(subcategory);
    }
    if (location && location !== "All Campus Areas") {
      where.push(`l.location ILIKE $${idx++}`);
      params.push(`%${location}%`);
    }

    const targetGender = genderTarget || gender;
    if (targetGender && targetGender !== "All") {
      if (targetGender === "Girls Only") {
        where.push(`(l.gender_target = 'Girls Only' OR l.title ILIKE '%girls%' OR l.location ILIKE '%girls%')`);
      } else if (targetGender === "Boys Only") {
        where.push(`(l.gender_target = 'Boys Only' OR l.title ILIKE '%boys%' OR l.location ILIKE '%boys%')`);
      } else if (targetGender === "Co-ed / Any") {
        where.push(`(l.gender_target IN ('Co-ed / Any', 'Any') OR l.title ILIKE '%flat%')`);
      }
    }

    if (type && type !== "All") {
      where.push(`LOWER(l.type::text) = LOWER($${idx++})`);
      params.push(type);
    }
    if (status && status !== "All") {
      where.push(`LOWER(l.status::text) = LOWER($${idx++})`);
      params.push(status);
    }
    if (minPrice !== undefined) {
      where.push(`l.price >= $${idx++}`);
      params.push(Number(minPrice));
    }
    if (maxPrice !== undefined) {
      where.push(`l.price <= $${idx++}`);
      params.push(Number(maxPrice));
    }
    if (search) {
      where.push(
        `(l.title ILIKE $${idx} OR l.description ILIKE $${idx} OR l.category ILIKE $${idx} OR l.location ILIKE $${idx})`
      );
      params.push(`%${search}%`);
      idx++;
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

    // Computed relevance score directly in SQL using indexed columns & joined seller trust
    const rankedCte = `
      WITH ranked_listings AS (
        SELECT
          l.*,
          u.id AS seller_id,
          u.name AS seller_name,
          u.branch AS seller_branch,
          u.year AS seller_year,
          u.is_verified AS seller_is_verified,
          u.trust_score AS seller_trust_score,
          u.avatar AS seller_avatar,
          u.is_banned AS seller_is_banned,
          COALESCE(
            ARRAY(
              SELECT li.url FROM listing_images li
              WHERE li.listing_id = l.id
              ORDER BY li.position ASC
            ),
            ARRAY[]::TEXT[]
          ) AS images,
          (
            (CASE WHEN $1 <> '' AND (l.target_branch = $1 OR l.target_branch = 'All Branches') THEN 50 ELSE 0 END) +
            (CASE WHEN $2 <> '' AND (l.target_year = $2 OR l.target_year = 'All Years') THEN 30 ELSE 0 END) +
            (CASE WHEN u.is_verified THEN 15 ELSE 0 END) +
            COALESCE(u.trust_score * 2, 0)
          )::NUMERIC AS relevance_score
        FROM listings l
        LEFT JOIN users u ON u.id = l.user_id
        ${whereSql}
      )
    `;

    const countRes = await query(`${rankedCte} SELECT COUNT(*)::int AS total FROM ranked_listings`, params);
    const total = countRes.rows[0]?.total || 0;

    const decoded = decodeCursor(cursor);
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const pageParams = [...params];
    let cursorSql = "";
    if (decoded && decoded.id && decoded.createdAt !== undefined && decoded.score !== undefined) {
      cursorSql = `WHERE (relevance_score, created_at, id::text) < ($${idx}::numeric, $${idx + 1}::timestamptz, $${idx + 2}::text)`;
      pageParams.push(Number(decoded.score), decoded.createdAt, decoded.id);
      idx += 3;
    }

    pageParams.push(safeLimit + 1);
    const pageRes = await query(
      `${rankedCte}
       SELECT * FROM ranked_listings
       ${cursorSql}
       ORDER BY relevance_score DESC, created_at DESC, id DESC
       LIMIT $${idx}`,
      pageParams
    );

    const hasMore = pageRes.rows.length > safeLimit;
    const rows = hasMore ? pageRes.rows.slice(0, safeLimit) : pageRes.rows;
    const mapped = rows.map((r) => mapListingRow(r));
    const last = mapped[mapped.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({
            score: last.relevanceScore,
            createdAt: last.createdAt,
            id: last.id,
          })
        : null;

    return { listings: mapped, total, nextCursor, hasMore };
  },

  async findById(id, { incrementViews = false } = {}) {
    if (!id) return null;
    const whereClause = isUuid(id) ? "l.id = $1" : "l.external_id = $1";
    if (incrementViews) {
      await query(
        `UPDATE listings SET views = views + 1 WHERE ${isUuid(id) ? "id = $1" : "external_id = $1"}`,
        [id]
      );
    }

    const res = await query(
      `SELECT l.*,
              u.id AS seller_id, u.name AS seller_name, u.branch AS seller_branch,
              u.year AS seller_year, u.is_verified AS seller_is_verified,
              u.trust_score AS seller_trust_score, u.avatar AS seller_avatar,
              u.is_banned AS seller_is_banned,
              u.deals_count AS seller_deals_count,
              COALESCE(
                ARRAY(SELECT li.url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.position ASC),
                ARRAY[]::TEXT[]
              ) AS images
       FROM listings l
       LEFT JOIN users u ON u.id = l.user_id
       WHERE ${whereClause}
       LIMIT 1`,
      [id]
    );
    return mapListingRow(res.rows[0]);
  },

  async countByUserId(userId) {
    const res = await query("SELECT COUNT(*)::int AS cnt FROM listings WHERE user_id = $1", [userId]);
    return res.rows[0]?.cnt || 0;
  },

  async create(data) {
    return withTransaction(async (client) => {
      const sellerRes = await client.query("SELECT id, campus_id FROM users WHERE id = $1", [
        data.userId,
      ]);
      const sellerRow = sellerRes.rows[0];
      const campusId = sellerRow?.campus_id || toDeterministicUuid("campus", process.env.DEFAULT_CAMPUS_SLUG || "nit-pune");

      const ins = await client.query(
        `INSERT INTO listings (
          campus_id, user_id, type, category, subcategory, title, description,
          condition, price, rent_duration, location, status, gender_target,
          target_branch, target_year, expires_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'Available', $12, $13, $14, NOW() + INTERVAL '30 days')
        RETURNING *`,
        [
          campusId,
          data.userId,
          data.type,
          data.category,
          data.subcategory || "General",
          data.title,
          data.description || "",
          data.condition || "Good",
          Number(data.price),
          data.type === "Rent" ? data.rentDuration || "per month" : null,
          data.location || "Campus / Hostel",
          data.genderTarget || (data.category === "Hostel & PG Living" ? "Girls Only" : "Any"),
          data.targetBranch || "All Branches",
          data.targetYear || "All Years",
        ]
      );

      const created = ins.rows[0];
      const imageUrls =
        data.images && data.images.length > 0
          ? data.images
          : [
              "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80",
            ];

      for (let i = 0; i < imageUrls.length; i++) {
        await client.query(
          "INSERT INTO listing_images (listing_id, url, position) VALUES ($1, $2, $3)",
          [created.id, imageUrls[i], i]
        );
      }

      const full = await client.query(
        `SELECT l.*, u.id AS seller_id, u.name AS seller_name, u.branch AS seller_branch,
                u.year AS seller_year, u.is_verified AS seller_is_verified,
                u.trust_score AS seller_trust_score, u.avatar AS seller_avatar
         FROM listings l LEFT JOIN users u ON u.id = l.user_id WHERE l.id = $1`,
        [created.id]
      );
      return mapListingRow(full.rows[0], imageUrls);
    });
  },

  async updateById(id, updates) {
    return withTransaction(async (client) => {
      const colMap = {
        type: "type",
        category: "category",
        subcategory: "subcategory",
        title: "title",
        description: "description",
        condition: "condition",
        price: "price",
        rentDuration: "rent_duration",
        location: "location",
        targetBranch: "target_branch",
        targetYear: "target_year",
        genderTarget: "gender_target",
        status: "status",
      };
      const sets = [];
      const vals = [];
      let i = 1;
      for (const [k, col] of Object.entries(colMap)) {
        if (updates[k] !== undefined) {
          sets.push(`${col} = $${i++}`);
          vals.push(k === "price" ? Number(updates[k]) : updates[k]);
        }
      }

      if (sets.length > 0) {
        vals.push(id);
        await client.query(
          `UPDATE listings SET ${sets.join(", ")} WHERE ${isUuid(id) ? `id = $${i}` : `external_id = $${i}`}`,
          vals
        );
      }

      if (Array.isArray(updates.images)) {
        const target = await client.query(
          `SELECT id FROM listings WHERE ${isUuid(id) ? "id = $1" : "external_id = $1"}`,
          [id]
        );
        if (target.rows[0]) {
          const listingUuid = target.rows[0].id;
          await client.query("DELETE FROM listing_images WHERE listing_id = $1", [listingUuid]);
          for (let pos = 0; pos < updates.images.length; pos++) {
            await client.query(
              "INSERT INTO listing_images (listing_id, url, position) VALUES ($1, $2, $3)",
              [listingUuid, updates.images[pos], pos]
            );
          }
        }
      }

      return this.findById(id);
    });
  },

  async updateStatus(id, status) {
    const res = await query(
      `UPDATE listings SET status = $1 WHERE ${isUuid(id) ? "id = $2" : "external_id = $2"} RETURNING id`,
      [status, id]
    );
    if (!res.rows[0]) return null;
    return this.findById(res.rows[0].id);
  },

  async renew(id) {
    const res = await query(
      `UPDATE listings
       SET status = 'Available', created_at = NOW(), updated_at = NOW(), expires_at = NOW() + INTERVAL '30 days'
       WHERE ${isUuid(id) ? "id = $1" : "external_id = $1"}
       RETURNING id`,
      [id]
    );
    if (!res.rows[0]) return null;
    return this.findById(res.rows[0].id);
  },

  async setHidden(id, isHidden, hiddenReason = null) {
    const res = await query(
      `UPDATE listings
       SET is_hidden = $1, hidden_reason = $2, updated_at = NOW()
       WHERE ${isUuid(id) ? "id = $3" : "external_id = $3"}
       RETURNING id`,
      [Boolean(isHidden), isHidden ? hiddenReason || "Hidden by moderation" : null, id]
    );
    if (!res.rows[0]) return null;
    return this.findById(res.rows[0].id);
  },

  async deleteById(id) {
    const res = await query(
      `DELETE FROM listings WHERE ${isUuid(id) ? "id = $1" : "external_id = $1"} RETURNING id`,
      [id]
    );
    return res.rowCount > 0;
  },
};

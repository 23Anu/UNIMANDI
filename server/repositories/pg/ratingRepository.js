import { query, withTransaction } from "../../config/pg.js";

const mapRatingRow = (r) => ({
  id: r.id,
  dealListingId: r.deal_listing_id,
  fromUserId: r.from_user_id,
  toUserId: r.to_user_id,
  rating: Number(r.rating),
  tags: r.tags || [],
  comment: r.comment || "",
  createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
});

export const ratingRepo = {
  async findByDealAndFromUser(dealListingId, fromUserId) {
    const res = await query(
      "SELECT * FROM ratings WHERE deal_listing_id = $1 AND from_user_id = $2 LIMIT 1",
      [dealListingId, fromUserId]
    );
    return res.rows[0] ? mapRatingRow(res.rows[0]) : null;
  },

  async createAndRecalculate({ dealListingId, fromUserId, toUserId, rating, tags, comment }) {
    return withTransaction(async (client) => {
      const ins = await client.query(
        `INSERT INTO ratings (deal_listing_id, from_user_id, to_user_id, rating, tags, comment)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          dealListingId,
          fromUserId,
          toUserId,
          Number(rating),
          tags || ["On time", "Item as described"],
          comment || "Smooth deal!",
        ]
      );

      const avgRes = await client.query(
        "SELECT ROUND(AVG(rating)::numeric, 1) AS avg_score FROM ratings WHERE to_user_id = $1",
        [toUserId]
      );
      const updatedTrustScore = Number(avgRes.rows[0]?.avg_score || rating);
      await client.query("UPDATE users SET trust_score = $1 WHERE id = $2", [
        updatedTrustScore,
        toUserId,
      ]);

      return {
        rating: mapRatingRow(ins.rows[0]),
        updatedTrustScore,
      };
    });
  },

  async listForUser(userId) {
    const res = await query(
      "SELECT * FROM ratings WHERE to_user_id = $1 ORDER BY created_at DESC",
      [userId]
    );
    const reviews = res.rows.map(mapRatingRow);
    const total = reviews.length;
    const avg =
      total > 0 ? (reviews.reduce((sum, r) => sum + r.rating, 0) / total).toFixed(1) : "5.0";

    const tagCounts = {};
    reviews.forEach((r) => {
      (r.tags || []).forEach((tag) => {
        tagCounts[tag] = (tagCounts[tag] || 0) + 1;
      });
    });

    return {
      userId,
      averageRating: Number(avg),
      totalReviews: total,
      tagCounts,
      reviews,
    };
  },
};

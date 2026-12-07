import { query } from "../../config/pg.js";

export const safetyRepo = {
  async createReport({ reporterId, targetType, targetId, reason, description }) {
    const res = await query(
      `INSERT INTO reports (reporter_id, target_type, target_id, reason, description)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [reporterId, targetType, targetId, reason, description || ""]
    );
    const r = res.rows[0];
    return {
      id: r.id,
      reporterId: r.reporter_id,
      targetType: r.target_type,
      targetId: r.target_id,
      reason: r.reason,
      description: r.description,
      status: r.status,
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
    };
  },

  async blockUser({ blockerId, blockedId }) {
    const res = await query(
      `INSERT INTO blocks (blocker_id, blocked_id)
       VALUES ($1, $2)
       ON CONFLICT (blocker_id, blocked_id) DO NOTHING
       RETURNING id`,
      [blockerId, blockedId]
    );
    return { created: res.rowCount > 0 };
  },
};

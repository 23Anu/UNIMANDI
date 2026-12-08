import { query } from "../../config/pg.js";
import { isUuid } from "../../utils/uuid.js";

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

  async listReports({ status } = {}) {
    const where = status && status !== "All" ? "WHERE r.status = $1::report_status" : "";
    const params = status && status !== "All" ? [status] : [];
    const res = await query(
      `SELECT r.*, u.name AS reporter_name
       FROM reports r
       LEFT JOIN users u ON u.id = r.reporter_id
       ${where}
       ORDER BY r.created_at DESC`,
      params
    );
    return res.rows.map((r) => ({
      id: r.id,
      reporterId: r.reporter_id,
      reporterName: r.reporter_name || r.reporter_id,
      targetType: r.target_type,
      targetId: r.target_id,
      reason: r.reason,
      description: r.description,
      status: r.status,
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
    }));
  },

  async updateReportStatus(id, { status }) {
    const res = await query(
      `UPDATE reports SET status = $1::report_status
       WHERE ${isUuid(id) ? "id = $2" : "external_id = $2"}
       RETURNING *`,
      [status, id]
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      reporterId: r.reporter_id,
      targetType: r.target_type,
      targetId: r.target_id,
      reason: r.reason,
      description: r.description,
      status: r.status,
      updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : r.updated_at,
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

  async unblockUser({ blockerId, blockedId }) {
    const res = await query(
      "DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2",
      [blockerId, blockedId]
    );
    return res.rowCount > 0;
  },

  async listBlockedIds(userId) {
    if (!userId) return [];
    const res = await query(
      `SELECT blocked_id AS other_id FROM blocks WHERE blocker_id = $1
       UNION
       SELECT blocker_id AS other_id FROM blocks WHERE blocked_id = $1`,
      [userId]
    );
    return res.rows.map((r) => r.other_id);
  },

  async isBlockedBetween(userA, userB) {
    if (!userA || !userB) return false;
    const res = await query(
      `SELECT 1 FROM blocks
       WHERE (blocker_id = $1 AND blocked_id = $2)
          OR (blocker_id = $2 AND blocked_id = $1)
       LIMIT 1`,
      [userA, userB]
    );
    return res.rowCount > 0;
  },
};

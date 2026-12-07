import { query } from "../../config/pg.js";

export const pushRepo = {
  async upsertSubscription({ userId, endpoint, keys }) {
    const res = await query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (endpoint) DO UPDATE SET
         user_id = EXCLUDED.user_id,
         p256dh = EXCLUDED.p256dh,
         auth = EXCLUDED.auth
       RETURNING *`,
      [userId, endpoint, keys.p256dh, keys.auth]
    );
    const r = res.rows[0];
    return {
      id: r.id,
      userId: r.user_id,
      endpoint: r.endpoint,
      keys: { p256dh: r.p256dh, auth: r.auth },
    };
  },

  async removeByEndpoint(endpoint, userId) {
    const res = await query(
      "DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2",
      [endpoint, userId]
    );
    return res.rowCount > 0;
  },

  async listForUser(userId) {
    const res = await query("SELECT * FROM push_subscriptions WHERE user_id = $1", [userId]);
    return res.rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      endpoint: r.endpoint,
      keys: { p256dh: r.p256dh, auth: r.auth },
    }));
  },
};

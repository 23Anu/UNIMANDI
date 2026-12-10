import { pushSubscriptions, saveDB } from "../../data/store.js";

export const pushRepo = {
  async upsertSubscription({ userId, endpoint, keys }) {
    const existing = pushSubscriptions.find((s) => s.endpoint === endpoint);
    if (existing) {
      existing.userId = userId;
      existing.keys = keys;
      existing.updatedAt = new Date().toISOString();
      saveDB();
      return existing;
    }

    const record = {
      id: `push_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId,
      endpoint,
      keys,
      createdAt: new Date().toISOString(),
    };
    pushSubscriptions.push(record);
    saveDB();
    return record;
  },

  async removeByEndpoint(endpoint, userId) {
    const idx = pushSubscriptions.findIndex(
      (s) => s.endpoint === endpoint && (!userId || s.userId === userId)
    );
    if (idx !== -1) {
      pushSubscriptions.splice(idx, 1);
      saveDB();
      return true;
    }
    return false;
  },

  async listForUser(userId) {
    return pushSubscriptions.filter((s) => s.userId === userId);
  },
};

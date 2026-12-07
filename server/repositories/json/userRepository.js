import { users, saveDB } from "../../data/store.js";

export const userRepo = {
  async findById(id) {
    return users.find((u) => u.id === id) || null;
  },

  async findByEmail(email) {
    if (!email) return null;
    const lower = email.toLowerCase();
    return users.find((u) => u.email?.toLowerCase() === lower) || null;
  },

  async findMerchant() {
    return users.find((u) => u.role === "merchant" || u.id === "user_kampus_store") || null;
  },

  async listAll() {
    return [...users];
  },

  async create(userData) {
    const record = {
      id: userData.id || `user_${Date.now()}`,
      campusId: userData.campusId || process.env.DEFAULT_CAMPUS_SLUG || "nit-pune",
      ...userData,
      createdAt: userData.createdAt || new Date().toISOString(),
    };
    users.unshift(record);
    saveDB();
    return record;
  },

  async updateById(id, updates) {
    const index = users.findIndex((u) => u.id === id);
    if (index === -1) return null;
    users[index] = {
      ...users[index],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    saveDB();
    return users[index];
  },

  async incrementDealsCount(userId) {
    const user = users.find((u) => u.id === userId);
    if (user) {
      user.dealsCount = (user.dealsCount || 0) + 1;
      saveDB();
    }
  },
};

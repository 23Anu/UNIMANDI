import crypto from "crypto";
import {
  users,
  listings,
  chats,
  ratings,
  blockedUsers,
  wishlistItems,
  pushSubscriptions,
  saveDB,
} from "../../data/store.js";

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
      id: userData.id || `user_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      campusId: userData.campusId || process.env.DEFAULT_CAMPUS_SLUG || "nit-pune",
      isBanned: false,
      bannedReason: "",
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

  async hasLockedDealBetween(userA, userB) {
    if (!userA || !userB || userA === userB) return false;
    return chats.some((c) => {
      const pairMatches =
        (c.buyerId === userA && c.sellerId === userB) ||
        (c.buyerId === userB && c.sellerId === userA);
      return (
        pairMatches &&
        Boolean(c.dealConfirmation?.buyerConfirmed && c.dealConfirmation?.sellerConfirmed)
      );
    });
  },

  async deleteAccountAndData(userId) {
    const userIdx = users.findIndex((u) => u.id === userId);
    if (userIdx === -1) return false;

    for (let i = listings.length - 1; i >= 0; i--) {
      if (listings[i].userId === userId) listings.splice(i, 1);
    }
    for (let i = chats.length - 1; i >= 0; i--) {
      if (chats[i].buyerId === userId || chats[i].sellerId === userId) chats.splice(i, 1);
    }
    for (let i = ratings.length - 1; i >= 0; i--) {
      if (ratings[i].fromUserId === userId || ratings[i].toUserId === userId) ratings.splice(i, 1);
    }
    for (let i = blockedUsers.length - 1; i >= 0; i--) {
      if (blockedUsers[i].blockerId === userId || blockedUsers[i].blockedId === userId) {
        blockedUsers.splice(i, 1);
      }
    }
    for (let i = wishlistItems.length - 1; i >= 0; i--) {
      if (wishlistItems[i].userId === userId) wishlistItems.splice(i, 1);
    }
    for (let i = pushSubscriptions.length - 1; i >= 0; i--) {
      if (pushSubscriptions[i].userId === userId) pushSubscriptions.splice(i, 1);
    }
    users.splice(userIdx, 1);
    saveDB();
    return true;
  },
};

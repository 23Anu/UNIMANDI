import { wishlistItems, listings, saveDB } from "../../data/store.js";
import { RepoError } from "../errors.js";

export const wishlistRepo = {
  async listForUser(userId) {
    const entries = wishlistItems
      .filter((w) => w.userId === userId)
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    const validListingIds = [];
    const validListings = [];
    for (const entry of entries) {
      const item = listings.find((l) => l.id === entry.listingId);
      if (item) {
        validListingIds.push(item.id);
        validListings.push(item);
      }
    }
    return { listingIds: validListingIds, listings: validListings };
  },

  async add(userId, listingId) {
    const item = listings.find((l) => l.id === listingId);
    if (!item) {
      throw new RepoError(404, "LISTING_NOT_FOUND", "Listing not found.");
    }

    const exists = wishlistItems.some((w) => w.userId === userId && w.listingId === item.id);
    if (!exists) {
      wishlistItems.unshift({
        id: `wish_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId,
        listingId: item.id,
        createdAt: new Date().toISOString(),
      });
      saveDB();
    }
    return this.listForUser(userId);
  },

  async remove(userId, listingId) {
    const idx = wishlistItems.findIndex(
      (w) => w.userId === userId && w.listingId === listingId
    );
    if (idx !== -1) {
      wishlistItems.splice(idx, 1);
      saveDB();
    }
    return this.listForUser(userId);
  },
};

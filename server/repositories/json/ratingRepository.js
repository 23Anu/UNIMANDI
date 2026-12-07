import { ratings, users, saveDB } from "../../data/store.js";

export const ratingRepo = {
  async findByDealAndFromUser(dealListingId, fromUserId) {
    return (
      ratings.find((r) => r.dealListingId === dealListingId && r.fromUserId === fromUserId) || null
    );
  },

  async createAndRecalculate({ dealListingId, fromUserId, toUserId, rating, tags, comment }) {
    const newRating = {
      id: `rat_${Date.now()}`,
      dealListingId,
      fromUserId,
      toUserId,
      rating: Number(rating),
      tags: tags || ["On time", "Item as described"],
      comment: comment || "Smooth deal!",
      createdAt: new Date().toISOString(),
    };

    ratings.push(newRating);

    const targetRatings = ratings.filter((r) => r.toUserId === toUserId);
    const avg = targetRatings.reduce((sum, r) => sum + r.rating, 0) / targetRatings.length;

    const targetUser = users.find((u) => u.id === toUserId);
    if (targetUser) {
      targetUser.trustScore = Math.round(avg * 10) / 10;
    }

    saveDB();
    return {
      rating: newRating,
      updatedTrustScore: targetUser ? targetUser.trustScore : Number(rating),
    };
  },

  async listForUser(userId) {
    const userRatings = ratings.filter((r) => r.toUserId === userId);
    const total = userRatings.length;
    const avg =
      total > 0 ? (userRatings.reduce((sum, r) => sum + r.rating, 0) / total).toFixed(1) : "5.0";

    const tagCounts = {};
    userRatings.forEach((r) => {
      (r.tags || []).forEach((tag) => {
        tagCounts[tag] = (tagCounts[tag] || 0) + 1;
      });
    });

    return {
      userId,
      averageRating: Number(avg),
      totalReviews: total,
      tagCounts,
      reviews: userRatings,
    };
  },
};

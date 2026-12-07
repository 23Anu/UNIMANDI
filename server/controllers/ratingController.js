import { ratings, users, chats, saveDB } from "../data/store.js";
import { sendError } from "../utils/errors.js";

export const submitRating = (req, res) => {
  const fromUserId = req.user.id;
  const { toUserId, dealListingId, rating, tags, comment } = req.body;

  if (fromUserId === toUserId) {
    return sendError(res, 400, "SELF_RATING_NOT_ALLOWED", "You cannot rate yourself.");
  }

  // Verify a completed two-sided deal exists between fromUserId and toUserId for this listing
  const completedDeal = chats.find(
    (c) =>
      c.listingId === dealListingId &&
      c.dealConfirmation?.buyerConfirmed &&
      c.dealConfirmation?.sellerConfirmed &&
      ((c.buyerId === fromUserId && c.sellerId === toUserId) ||
        (c.sellerId === fromUserId && c.buyerId === toUserId))
  );

  if (!completedDeal) {
    return sendError(
      res,
      403,
      "DEAL_NOT_COMPLETED",
      "You can only rate a user after completing a confirmed deal together."
    );
  }

  const alreadyRated = ratings.some(
    (r) => r.dealListingId === dealListingId && r.fromUserId === fromUserId
  );
  if (alreadyRated) {
    return sendError(
      res,
      409,
      "ALREADY_RATED",
      "You have already submitted a rating for this deal."
    );
  }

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

  return res.status(201).json({
    success: true,
    rating: newRating,
    updatedTrustScore: targetUser ? targetUser.trustScore : rating,
  });
};

export const getUserRatingSummary = (req, res) => {
  const { userId } = req.params;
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

  return res.json({
    userId,
    averageRating: Number(avg),
    totalReviews: total,
    tagCounts,
    reviews: userRatings,
  });
};

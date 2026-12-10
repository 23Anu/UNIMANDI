import { ratingRepo, dealRepo } from "../repositories/index.js";
import { sendError } from "../utils/errors.js";

export const submitRating = async (req, res) => {
  const fromUserId = req.user.id;
  const { toUserId, dealListingId, rating, tags, comment } = req.body;

  if (fromUserId === toUserId) {
    return sendError(res, 400, "SELF_RATING_NOT_ALLOWED", "You cannot rate yourself.");
  }

  const completed = await dealRepo.hasCompletedDeal(dealListingId, fromUserId, toUserId);
  if (!completed) {
    return sendError(
      res,
      403,
      "DEAL_NOT_COMPLETED",
      "You can only rate a user after completing a confirmed deal together."
    );
  }

  const existing = await ratingRepo.findByDealAndFromUser(dealListingId, fromUserId);
  if (existing) {
    return sendError(
      res,
      409,
      "ALREADY_RATED",
      "You have already submitted a rating for this deal."
    );
  }

  const result = await ratingRepo.createAndRecalculate({
    dealListingId,
    fromUserId,
    toUserId,
    rating,
    tags,
    comment,
  });

  return res.status(201).json({
    success: true,
    rating: result.rating,
    updatedTrustScore: result.updatedTrustScore,
  });
};

export const getUserRatingSummary = async (req, res) => {
  const { userId } = req.params;
  const summary = await ratingRepo.listForUser(userId);
  return res.json(summary);
};

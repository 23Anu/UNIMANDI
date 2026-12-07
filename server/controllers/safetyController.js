import { safetyRepo } from "../repositories/index.js";
import { sendError } from "../utils/errors.js";

export const reportListingOrUser = async (req, res) => {
  const reporterId = req.user.id;
  const { targetType, targetId, reason, description } = req.body;

  const report = await safetyRepo.createReport({
    reporterId,
    targetType,
    targetId,
    reason,
    description,
  });

  return res.status(201).json({
    success: true,
    message: "Report submitted. Campus safety moderators will review it.",
    report,
  });
};

export const blockUser = async (req, res) => {
  const { id } = req.params;
  const blockerId = req.user.id;

  if (blockerId === id) {
    return sendError(res, 400, "SELF_BLOCK_NOT_ALLOWED", "You cannot block yourself.");
  }

  await safetyRepo.blockUser({ blockerId, blockedId: id });

  return res.json({
    success: true,
    message: "User blocked. You will no longer see their listings or messages.",
  });
};

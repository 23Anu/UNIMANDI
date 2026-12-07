import { reports, blockedUsers, saveDB } from "../data/store.js";
import { sendError } from "../utils/errors.js";

export const reportListingOrUser = (req, res) => {
  const reporterId = req.user.id;
  const { targetType, targetId, reason, description } = req.body;

  const report = {
    id: `rep_${Date.now()}`,
    reporterId,
    targetType,
    targetId,
    reason,
    description: description || "",
    status: "Pending Review",
    createdAt: new Date().toISOString(),
  };

  reports.push(report);
  saveDB();

  return res.status(201).json({
    success: true,
    message: "Report submitted. Campus safety moderators will review it.",
    report,
  });
};

export const blockUser = (req, res) => {
  const { id } = req.params;
  const currentUserId = req.user.id;

  if (currentUserId === id) {
    return sendError(res, 400, "SELF_BLOCK_NOT_ALLOWED", "You cannot block yourself.");
  }

  const alreadyBlocked = blockedUsers.some(
    (b) => b.blockerId === currentUserId && b.blockedId === id
  );

  if (!alreadyBlocked) {
    blockedUsers.push({
      blockerId: currentUserId,
      blockedId: id,
      createdAt: new Date().toISOString(),
    });
    saveDB();
  }

  return res.json({
    success: true,
    message: "User blocked. You will no longer see their listings or messages.",
  });
};

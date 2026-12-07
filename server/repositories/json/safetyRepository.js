import { reports, blockedUsers, saveDB } from "../../data/store.js";

export const safetyRepo = {
  async createReport({ reporterId, targetType, targetId, reason, description }) {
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
    return report;
  },

  async blockUser({ blockerId, blockedId }) {
    const exists = blockedUsers.some(
      (b) => b.blockerId === blockerId && b.blockedId === blockedId
    );
    if (!exists) {
      blockedUsers.push({
        blockerId,
        blockedId,
        createdAt: new Date().toISOString(),
      });
      saveDB();
      return { created: true };
    }
    return { created: false };
  },
};

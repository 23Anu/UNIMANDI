import { reports, blockedUsers, users, listings, saveDB } from "../../data/store.js";

export const safetyRepo = {
  async createReport({ reporterId, targetType, targetId, reason, description }) {
    const report = {
      id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      reporterId,
      targetType,
      targetId,
      reason,
      description: description || "",
      status: "Pending Review",
      createdAt: new Date().toISOString(),
    };
    reports.unshift(report);
    saveDB();
    return report;
  },

  async listReports({ status } = {}) {
    let list = [...reports];
    if (status && status !== "All") {
      list = list.filter((r) => r.status === status);
    }
    list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return list.map((r) => {
      const reporter = users.find((u) => u.id === r.reporterId);
      const targetListing =
        r.targetType === "listing" ? listings.find((l) => l.id === r.targetId) : null;
      const targetUser =
        r.targetType === "user"
          ? users.find((u) => u.id === r.targetId)
          : targetListing
            ? users.find((u) => u.id === targetListing.userId)
            : null;
      return {
        ...r,
        reporterName: reporter?.name || r.reporterId,
        targetListingTitle: targetListing?.title || null,
        targetListingHidden: Boolean(targetListing?.isHidden),
        targetUserName: targetUser?.name || null,
        targetUserId: targetUser?.id || (r.targetType === "user" ? r.targetId : null),
      };
    });
  },

  async updateReportStatus(id, { status, resolutionNote = "" }) {
    const rep = reports.find((r) => r.id === id);
    if (!rep) return null;
    rep.status = status;
    rep.resolutionNote = resolutionNote;
    rep.updatedAt = new Date().toISOString();
    saveDB();
    return rep;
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

  async unblockUser({ blockerId, blockedId }) {
    const idx = blockedUsers.findIndex(
      (b) => b.blockerId === blockerId && b.blockedId === blockedId
    );
    if (idx !== -1) {
      blockedUsers.splice(idx, 1);
      saveDB();
      return true;
    }
    return false;
  },

  async listBlockedIds(userId) {
    if (!userId) return [];
    const ids = new Set();
    for (const b of blockedUsers) {
      if (b.blockerId === userId) ids.add(b.blockedId);
      if (b.blockedId === userId) ids.add(b.blockerId);
    }
    return Array.from(ids);
  },

  async isBlockedBetween(userA, userB) {
    if (!userA || !userB) return false;
    return blockedUsers.some(
      (b) =>
        (b.blockerId === userA && b.blockedId === userB) ||
        (b.blockerId === userB && b.blockedId === userA)
    );
  },
};

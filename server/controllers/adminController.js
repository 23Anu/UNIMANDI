import bcrypt from "bcryptjs";
import { safetyRepo, listingRepo, userRepo, ratingRepo, storeRepo } from "../repositories/index.js";
import { sendError } from "../utils/errors.js";

const sanitizeUser = (user) => {
  if (!user) return null;
  const {
    password: _pw,
    passwordHash: _pwh,
    resetToken: _rt,
    resetTokenExpiry: _rte,
    tokenVersion: _tv,
    ...safe
  } = user;
  return safe;
};

const listAllAdminListings = async () => {
  const all = [];
  let cursor = null;
  let hasMore = true;
  while (hasMore) {
    const page = await listingRepo.listPaginated({ includeModerated: true, limit: 100, cursor });
    all.push(...page.listings);
    cursor = page.nextCursor;
    hasMore = Boolean(page.hasMore && cursor);
  }
  return all;
};

export const getAdminStats = async (_req, res) => {
  const [usersList, allListings, reports, orders] = await Promise.all([
    userRepo.listAll(),
    listAllAdminListings(),
    safetyRepo.listReports({}),
    storeRepo.listOrders({}),
  ]);

  const hiddenListings = allListings.filter((l) => l.isHidden).length;
  const expiredListings = allListings.filter((l) => l.isExpired).length;
  const bannedUsers = usersList.filter((u) => u.isBanned).length;
  const pendingReports = reports.filter((r) => r.status === "Pending Review").length;

  return res.json({
    stats: {
      totalUsers: usersList.length,
      bannedUsers,
      totalListings: allListings.length,
      hiddenListings,
      expiredListings,
      totalReports: reports.length,
      pendingReports,
      storeOrders: Array.isArray(orders) ? orders.length : 0,
    },
  });
};

export const getAdminReports = async (req, res) => {
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const reports = await safetyRepo.listReports({ status });
  return res.json({ reports });
};

export const updateAdminReport = async (req, res) => {
  const { id } = req.params;
  const { status, moderatorNote } = req.body;
  const updated = await safetyRepo.updateReportStatus(id, {
    status,
    resolutionNote: moderatorNote || "",
  });
  if (!updated) {
    return sendError(res, 404, "REPORT_NOT_FOUND", "Report not found.");
  }
  return res.json({ success: true, report: updated });
};

export const getAdminListings = async (req, res) => {
  const search = typeof req.query.search === "string" ? req.query.search : undefined;
  const result = await listingRepo.listPaginated({
    includeModerated: true,
    search,
    limit: 100,
  });
  return res.json(result);
};

export const setListingVisibility = async (req, res) => {
  const { id } = req.params;
  const { isHidden, reason } = req.body;
  const updated = await listingRepo.setHidden(id, isHidden, reason);
  if (!updated) {
    return sendError(res, 404, "LISTING_NOT_FOUND", "Listing not found.");
  }
  return res.json({ success: true, listing: updated });
};

export const getAdminUsers = async (_req, res) => {
  const usersList = await userRepo.listAll();
  return res.json({ users: usersList.map(sanitizeUser) });
};

export const banOrUnbanUser = async (req, res) => {
  const { id } = req.params;
  if (id === req.user.id) {
    return sendError(res, 400, "SELF_BAN_NOT_ALLOWED", "You cannot ban your own admin account.");
  }

  const existing = await userRepo.findById(id);
  if (!existing) {
    return sendError(res, 404, "USER_NOT_FOUND", "User not found.");
  }

  const { isBanned, reason } = req.body;
  const updated = await userRepo.updateById(existing.id, {
    isBanned: Boolean(isBanned),
    bannedReason: isBanned ? reason || "Suspended by campus safety moderation" : "",
    bannedAt: isBanned ? new Date().toISOString() : null,
    tokenVersion: Number(existing.tokenVersion || 0) + 1,
  });

  return res.json({ success: true, user: sanitizeUser(updated) });
};

export const getAdminUserHistory = async (req, res) => {
  const { id } = req.params;
  const user = await userRepo.findById(id);
  if (!user) {
    return sendError(res, 404, "USER_NOT_FOUND", "User not found.");
  }

  const [userListingsRes, allReports, ratingSummary] = await Promise.all([
    listingRepo.listPaginated({ userId: user.id, includeModerated: true, limit: 100 }),
    safetyRepo.listReports({}),
    ratingRepo.listForUser(user.id),
  ]);

  const userListings = userListingsRes.listings;
  const reportsAgainst = allReports.filter(
    (r) => r.targetUserId === user.id || (r.targetType === "user" && r.targetId === user.id)
  );
  const reportsFiled = allReports.filter((r) => r.reporterId === user.id);

  return res.json({
    user: sanitizeUser(user),
    listings: userListings,
    reportsAgainst,
    reportsFiled,
    ratings: ratingSummary.reviews,
  });
};

export const resetStoreOperatorPasscode = async (req, res) => {
  const { newPasscode } = req.body;
  let merchant = await userRepo.findMerchant();
  if (!merchant) {
    merchant = await userRepo.create({
      id: "user_kampus_store",
      name: "SAC Store Operator",
      email: "store@unimandi.campus",
      phone: "",
      role: "merchant",
      avatar: "https://ui-avatars.com/api/?name=SAC+Store&background=FF5A1F&color=fff&bold=true",
      college: "UniMandi Campus",
      branch: "SAC Administration",
      year: "Staff",
      isVerified: true,
      isProfileComplete: true,
      trustScore: 5.0,
      dealsCount: 0,
    });
  }

  const passwordHash = await bcrypt.hash(newPasscode.trim(), 12);
  await userRepo.updateById(merchant.id, {
    passwordHash,
    tokenVersion: Number(merchant.tokenVersion || 0) + 1,
  });

  return res.json({
    success: true,
    message: "SAC Store operator passcode has been reset.",
  });
};

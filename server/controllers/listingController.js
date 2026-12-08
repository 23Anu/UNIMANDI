import { listingRepo, safetyRepo } from "../repositories/index.js";
import { broadcastNewListing } from "../socket.js";
import { sendError } from "../utils/errors.js";

export const getListings = async (req, res) => {
  const queryParams = req.validated?.query || req.query;
  const excludedUserIds = req.user?.id ? await safetyRepo.listBlockedIds(req.user.id) : [];
  const result = await listingRepo.listPaginated({
    ...queryParams,
    excludedUserIds,
    includeOwnUserId: req.user?.id || null,
  });
  if (typeof res.setHeader === "function") {
    res.setHeader(
      "Cache-Control",
      req.user ? "private, max-age=15" : "public, max-age=30, stale-while-revalidate=60"
    );
    res.setHeader("Vary", "Authorization, Cookie");
  }
  return res.json(result);
};

export const getListingById = async (req, res) => {
  const { id } = req.params;
  const listing = await listingRepo.findById(id, { incrementViews: true });
  if (!listing) {
    return sendError(res, 404, "LISTING_NOT_FOUND", "Listing not found.");
  }

  const isOwnerOrAdmin =
    Boolean(req.user?.id && req.user.id === listing.userId) || req.user?.role === "admin";
  if ((listing.isHidden || listing.seller?.isBanned || listing.isExpired) && !isOwnerOrAdmin) {
    return sendError(res, 404, "LISTING_NOT_FOUND", "Listing is no longer available.");
  }

  if (req.user?.id && req.user.id !== listing.userId) {
    const blocked = await safetyRepo.isBlockedBetween(req.user.id, listing.userId);
    if (blocked) {
      return sendError(res, 403, "USER_BLOCKED", "This listing is unavailable.");
    }
  }

  return res.json(listing);
};

export const createListing = async (req, res) => {
  const enrichedNewListing = await listingRepo.create({
    ...req.body,
    userId: req.user.id,
  });

  broadcastNewListing(enrichedNewListing);

  return res.status(201).json({
    success: true,
    listing: enrichedNewListing,
  });
};

export const updateListing = async (req, res) => {
  const { id } = req.params;
  const existing = await listingRepo.findById(id);
  if (!existing) {
    return sendError(res, 404, "LISTING_NOT_FOUND", "Listing not found.");
  }

  if (existing.userId !== req.user.id && req.user.role !== "admin") {
    return sendError(res, 403, "FORBIDDEN", "You can only edit your own listings.");
  }

  const updated = await listingRepo.updateById(existing.id, req.body);
  return res.json({ success: true, listing: updated });
};

export const updateListingStatus = async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  const existing = await listingRepo.findById(id);
  if (!existing) {
    return sendError(res, 404, "LISTING_NOT_FOUND", "Listing not found.");
  }

  if (existing.userId !== req.user.id && req.user.role !== "admin") {
    return sendError(res, 403, "FORBIDDEN", "You can only update status on your own listings.");
  }

  const updated = await listingRepo.updateStatus(existing.id, status);
  return res.json({ success: true, listing: updated });
};

export const renewListing = async (req, res) => {
  const { id } = req.params;
  const existing = await listingRepo.findById(id);
  if (!existing) {
    return sendError(res, 404, "LISTING_NOT_FOUND", "Listing not found.");
  }

  if (existing.userId !== req.user.id && req.user.role !== "admin") {
    return sendError(res, 403, "FORBIDDEN", "You can only renew your own listings.");
  }

  const updated = await listingRepo.renew(existing.id);
  return res.json({ success: true, listing: updated });
};

export const deleteListing = async (req, res) => {
  const { id } = req.params;
  const existing = await listingRepo.findById(id);
  if (!existing) {
    return sendError(res, 404, "LISTING_NOT_FOUND", "Listing not found.");
  }

  if (existing.userId !== req.user.id && req.user.role !== "admin") {
    return sendError(res, 403, "FORBIDDEN", "You can only delete your own listings.");
  }

  await listingRepo.deleteById(existing.id);
  return res.json({ success: true, message: "Listing removed successfully" });
};

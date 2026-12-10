import { userRepo, listingRepo, ratingRepo } from "../repositories/index.js";
import { clearAuthCookie } from "../middleware/auth.js";
import { sendError } from "../utils/errors.js";

const toPublicUser = (user) => ({
  id: user.id,
  name: user.name,
  college: user.college,
  branch: user.branch,
  year: user.year,
  avatar: user.avatar,
  role: user.role || "student",
  isVerified: Boolean(user.isVerified),
  trustScore: user.trustScore,
  dealsCount: user.dealsCount || 0,
  createdAt: user.createdAt,
});

const sanitizeSelfUser = (user) => {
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

export const getUserProfile = async (req, res) => {
  const { id } = req.params;
  const user = await userRepo.findById(id);
  if (!user) {
    return sendError(res, 404, "USER_NOT_FOUND", "User not found.");
  }

  const [listingsCount, ratingSummary] = await Promise.all([
    listingRepo.countByUserId(user.id),
    ratingRepo.listForUser(user.id),
  ]);

  const isSelfOrAdmin = req.user?.id === user.id || req.user?.role === "admin";
  const hasLockedDeal =
    !isSelfOrAdmin && req.user?.id
      ? await userRepo.hasLockedDealBetween(req.user.id, user.id)
      : false;

  const baseUser = isSelfOrAdmin
    ? sanitizeSelfUser(user)
    : {
        ...toPublicUser(user),
        contactUnlocked: hasLockedDeal,
        ...(hasLockedDeal
          ? {
              phone: user.phone || "",
              hostel: user.hostel || user.buildingName || "",
              pickupLocation: user.pickupLocation || "",
            }
          : {}),
      };

  return res.json({
    ...baseUser,
    listingsCount,
    ratingsReceived: ratingSummary.reviews,
  });
};

export const updateUserProfile = async (req, res) => {
  const { id } = req.params;

  if (req.user.id !== id && req.user.role !== "admin") {
    return sendError(res, 403, "FORBIDDEN", "You can only update your own profile.");
  }

  const existing = await userRepo.findById(id);
  if (!existing) {
    return sendError(res, 404, "USER_NOT_FOUND", "User not found.");
  }

  const {
    name,
    branch,
    year,
    semester,
    avatar,
    bio,
    college,
    rollNo,
    phone,
    addressType,
    roomNo,
    buildingName,
    streetArea,
    landmark,
    city,
    state,
    pincode,
    pickupLocation,
    fullAddress,
    hostel,
  } = req.body;

  const updated = await userRepo.updateById(existing.id, {
    ...(name !== undefined && { name }),
    ...(branch !== undefined && { branch }),
    ...(year !== undefined && { year }),
    ...(semester !== undefined && { semester }),
    ...(avatar !== undefined && { avatar }),
    ...(bio !== undefined && { bio }),
    ...(college !== undefined && { college }),
    ...(rollNo !== undefined && { rollNo }),
    ...(phone !== undefined && { phone }),
    ...(addressType !== undefined && { addressType }),
    ...(roomNo !== undefined && { roomNo }),
    ...(buildingName !== undefined && { buildingName }),
    ...(streetArea !== undefined && { streetArea }),
    ...(landmark !== undefined && { landmark }),
    ...(city !== undefined && { city }),
    ...(state !== undefined && { state }),
    ...(pincode !== undefined && { pincode }),
    ...(pickupLocation !== undefined && { pickupLocation }),
    ...(fullAddress !== undefined && { fullAddress }),
    ...(hostel !== undefined && { hostel }),
    isAddressVerified: Boolean(
      fullAddress || buildingName || pickupLocation || existing.isAddressVerified
    ),
  });

  return res.json({ success: true, user: sanitizeSelfUser(updated) });
};

export const getUserRatings = async (req, res) => {
  const { id } = req.params;
  const summary = await ratingRepo.listForUser(id);
  return res.json({ ratings: summary.reviews });
};

export const deleteMyAccount = async (req, res) => {
  const deleted = await userRepo.deleteAccountAndData(req.user.id);
  if (!deleted) {
    return sendError(res, 404, "USER_NOT_FOUND", "Account not found.");
  }
  clearAuthCookie(res);
  return res.json({
    success: true,
    message: "Your account and personal marketplace data have been permanently deleted.",
  });
};

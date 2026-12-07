import { users, ratings, listings, saveDB } from "../data/store.js";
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
  const { password: _pw, resetToken: _rt, resetTokenExpiry: _rte, ...safe } = user;
  return safe;
};

export const getUserProfile = (req, res) => {
  const { id } = req.params;
  const user = users.find((u) => u.id === id);
  if (!user) {
    return sendError(res, 404, "USER_NOT_FOUND", "User not found.");
  }

  const userListings = listings.filter((l) => l.userId === id);
  const userRatings = ratings.filter((r) => r.toUserId === id);

  const isSelfOrAdmin = req.user?.id === id || req.user?.role === "admin";
  const baseUser = isSelfOrAdmin ? sanitizeSelfUser(user) : toPublicUser(user);

  return res.json({
    ...baseUser,
    listingsCount: userListings.length,
    ratingsReceived: userRatings,
  });
};

export const updateUserProfile = (req, res) => {
  const { id } = req.params;

  if (req.user.id !== id && req.user.role !== "admin") {
    return sendError(res, 403, "FORBIDDEN", "You can only update your own profile.");
  }

  const userIndex = users.findIndex((u) => u.id === id);
  if (userIndex === -1) {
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

  users[userIndex] = {
    ...users[userIndex],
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
      fullAddress || buildingName || pickupLocation || users[userIndex].isAddressVerified
    ),
    updatedAt: new Date().toISOString(),
  };

  saveDB();
  return res.json({ success: true, user: sanitizeSelfUser(users[userIndex]) });
};

export const getUserRatings = (req, res) => {
  const { id } = req.params;
  const userRatings = ratings.filter((r) => r.toUserId === id);
  return res.json({ ratings: userRatings });
};

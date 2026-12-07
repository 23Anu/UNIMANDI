import crypto from "crypto";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import { users, saveDB } from "../data/store.js";
import { getJwtSecret, getStorePass, getAllowedEmailDomains } from "../config/env.js";
import { setAuthCookie, clearAuthCookie } from "../middleware/auth.js";
import { sendError } from "../utils/errors.js";

const getGoogleClient = () => {
  const clientId = process.env.GOOGLE_CLIENT_ID || "";
  return { clientId, client: new OAuth2Client(clientId) };
};

const sanitizeUser = (user) => {
  if (!user) return null;
  const { password: _pw, resetToken: _rt, resetTokenExpiry: _rte, ...safeUser } = user;
  return safeUser;
};

const timingSafeEqualString = (a, b) => {
  const hashA = crypto.createHash("sha256").update(String(a)).digest();
  const hashB = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
};

// ─── Token Helper (7-day expiry) ─────────────────────────────────────────────
const generateToken = (user) =>
  jwt.sign(
    { id: user.id, email: user.email, role: user.role || "student" },
    getJwtSecret(),
    { expiresIn: "7d" }
  );

// ─── GOOGLE VERIFY (Primary Student Auth) ────────────────────────────────────
export const googleVerify = async (req, res) => {
  try {
    const { credential } = req.body;
    const { clientId, client } = getGoogleClient();

    if (!clientId) {
      return sendError(res, 500, "AUTH_NOT_CONFIGURED", "Google OAuth is not configured on the server.");
    }

    let payload;
    try {
      const ticket = await client.verifyIdToken({
        idToken: credential,
        audience: clientId,
      });
      payload = ticket.getPayload();
    } catch (verifyErr) {
      console.error("Google token verification failed:", verifyErr.message);
      return sendError(res, 401, "INVALID_GOOGLE_TOKEN", "Invalid Google token. Please try signing in again.");
    }

    const { sub: googleId, email, email_verified: emailVerified, name, picture: avatar } = payload || {};

    if (!email || !emailVerified) {
      return sendError(res, 400, "UNVERIFIED_GOOGLE_EMAIL", "Google account must have a verified email address.");
    }

    const normalizedEmail = email.toLowerCase();
    const emailDomain = normalizedEmail.split("@")[1] || "";
    const allowedDomains = getAllowedEmailDomains();

    if (allowedDomains.length === 0 || !allowedDomains.includes(emailDomain)) {
      const domainHint =
        allowedDomains.length > 0
          ? `Allowed college domain(s): ${allowedDomains.join(", ")}.`
          : "No college email domains are currently configured.";
      return sendError(
        res,
        403,
        "DOMAIN_NOT_ALLOWED",
        `Only official college Google accounts can sign in to UniMandi. ${domainHint}`
      );
    }

    let user = users.find((u) => u.email?.toLowerCase() === normalizedEmail);

    if (!user) {
      user = {
        id: `user_${Date.now()}`,
        googleId,
        name: name || normalizedEmail.split("@")[0],
        email: normalizedEmail,
        phone: "",
        college: "",
        branch: "",
        year: "",
        semester: "",
        rollNo: "",
        addressType: "Campus Hostel / Dorm",
        roomNo: "",
        buildingName: "",
        streetArea: "",
        landmark: "",
        city: "",
        state: "",
        pincode: "",
        pickupLocation: "",
        fullAddress: "",
        hostel: "",
        role: "student",
        isVerified: true,
        isEmailVerified: true,
        isPhoneVerified: false,
        isAddressVerified: false,
        avatar:
          avatar ||
          `https://ui-avatars.com/api/?name=${encodeURIComponent(name || "Student")}&background=FF5A1F&color=fff`,
        trustScore: 5.0,
        dealsCount: 0,
        isProfileComplete: false,
        createdAt: new Date().toISOString(),
      };
      users.unshift(user);
      saveDB();
    } else {
      user.googleId = googleId;
      user.isVerified = true;
      user.isEmailVerified = true;
      if (avatar && !user.avatar?.includes("ui-avatars")) {
        user.avatar = avatar;
      }
      saveDB();
    }

    const token = generateToken(user);
    setAuthCookie(res, token);

    return res.json({ success: true, user: sanitizeUser(user) });
  } catch (err) {
    console.error("Google verify error:", err);
    return sendError(res, 500, "AUTH_ERROR", "Authentication failed. Please try again.");
  }
};

// ─── GET MY PROFILE (from JWT) ────────────────────────────────────────────────
export const getMe = (req, res) => {
  const user = users.find((u) => u.id === req.user.id);
  if (!user) {
    return sendError(res, 404, "USER_NOT_FOUND", "User not found.");
  }
  return res.json({ success: true, user: sanitizeUser(user) });
};

// ─── COMPLETE PROFILE (Post-Google Onboarding) ───────────────────────────────
export const completeProfile = (req, res) => {
  const userIndex = users.findIndex((u) => u.id === req.user.id);
  if (userIndex === -1) {
    return sendError(res, 404, "USER_NOT_FOUND", "User not found.");
  }

  // Only allowlisted profile fields from Zod-validated body (never role, isVerified, trustScore, email, id)
  const existing = users[userIndex];
  const {
    name,
    avatar,
    bio,
    college,
    rollNo,
    branch,
    year,
    semester,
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
    phone,
  } = req.body;

  users[userIndex] = {
    ...existing,
    name,
    branch,
    year,
    ...(avatar !== undefined && { avatar }),
    ...(bio !== undefined && { bio }),
    ...(college !== undefined && { college }),
    ...(rollNo !== undefined && { rollNo }),
    ...(semester !== undefined && { semester }),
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
    ...(phone !== undefined && { phone }),
    isAddressVerified: Boolean(fullAddress || buildingName || pickupLocation),
    isProfileComplete: true,
    updatedAt: new Date().toISOString(),
  };

  saveDB();
  return res.json({ success: true, user: sanitizeUser(users[userIndex]), message: "Profile completed!" });
};

// ─── GET ALL USERS (Admin Only) ──────────────────────────────────────────────
export const getAllUsers = (_req, res) => {
  const safeUsers = users.map(sanitizeUser);
  return res.json({ users: safeUsers });
};

// ─── STORE OPERATOR LOGIN (Passcode-based) ────────────────────────────────────
export const storeLogin = (req, res) => {
  try {
    const { passcode } = req.body;
    const expectedPass = getStorePass();

    if (!timingSafeEqualString(passcode.trim(), expectedPass)) {
      return sendError(res, 401, "INVALID_PASSCODE", "Invalid store passcode. Access denied.");
    }

    let merchant = users.find((u) => u.role === "merchant" || u.id === "user_kampus_store");
    if (!merchant) {
      merchant = {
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
        createdAt: new Date().toISOString(),
      };
      users.unshift(merchant);
      saveDB();
    }

    const token = generateToken(merchant);
    setAuthCookie(res, token);

    return res.json({ success: true, user: sanitizeUser(merchant) });
  } catch (err) {
    console.error("Store login error:", err);
    return sendError(res, 500, "STORE_LOGIN_ERROR", "Store login failed.");
  }
};

// ─── LOGOUT (Clears httpOnly cookie) ─────────────────────────────────────────
export const logout = (_req, res) => {
  clearAuthCookie(res);
  return res.json({ success: true, message: "Signed out successfully." });
};

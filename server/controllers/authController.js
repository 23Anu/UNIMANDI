import crypto from "crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import { userRepo, safetyRepo } from "../repositories/index.js";
import {
  getJwtSecret,
  getStorePass,
  getAllowedEmailDomains,
  isAllEmailDomainsAllowed,
} from "../config/env.js";
import { setAuthCookie, clearAuthCookie } from "../middleware/auth.js";
import { sendError } from "../utils/errors.js";
import { verifyTurnstileToken } from "../utils/captcha.js";

const getGoogleClient = () => {
  const clientId = process.env.GOOGLE_CLIENT_ID || "";
  return { clientId, client: new OAuth2Client(clientId) };
};

const sanitizeUser = (user) => {
  if (!user) return null;
  const {
    password: _pw,
    passwordHash: _pwh,
    resetToken: _rt,
    resetTokenExpiry: _rte,
    tokenVersion: _tv,
    ...safeUser
  } = user;
  return safeUser;
};

const timingSafeEqualString = (a, b) => {
  const hashA = crypto.createHash("sha256").update(String(a)).digest();
  const hashB = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
};

const generateToken = (user) =>
  jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role || "student",
      tv: Number(user.tokenVersion || 0),
    },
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

    if (
      !isAllEmailDomainsAllowed() &&
      (allowedDomains.length === 0 || !allowedDomains.includes(emailDomain))
    ) {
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

    let user = await userRepo.findByEmail(normalizedEmail);

    if (user && user.isBanned) {
      return sendError(
        res,
        403,
        "ACCOUNT_BANNED",
        user.bannedReason || "Your account has been suspended by campus safety moderation."
      );
    }

    if (!user) {
      const captchaCheck = await verifyTurnstileToken(req.body.captchaToken, req.ip);
      if (!captchaCheck.ok) {
        return sendError(
          res,
          400,
          "CAPTCHA_FAILED",
          captchaCheck.message || "Human verification failed. Please complete the CAPTCHA challenge."
        );
      }

      user = await userRepo.create({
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
      });
    } else {
      user = await userRepo.updateById(user.id, {
        googleId,
        isVerified: true,
        isEmailVerified: true,
        ...(avatar && !user.avatar?.includes("ui-avatars") ? { avatar } : {}),
      });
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
export const getMe = async (req, res) => {
  const user = await userRepo.findById(req.user.id);
  if (!user) {
    return sendError(res, 404, "USER_NOT_FOUND", "User not found.");
  }
  if (typeof res.setHeader === "function") {
    res.setHeader("Cache-Control", "no-store");
  }
  return res.json({ success: true, user: sanitizeUser(user) });
};

// ─── COMPLETE PROFILE (Post-Google Onboarding) ───────────────────────────────
export const completeProfile = async (req, res) => {
  const existing = await userRepo.findById(req.user.id);
  if (!existing) {
    return sendError(res, 404, "USER_NOT_FOUND", "User not found.");
  }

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

  const updated = await userRepo.updateById(existing.id, {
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
  });

  return res.json({ success: true, user: sanitizeUser(updated), message: "Profile completed!" });
};

// ─── GET ALL USERS (Admin Only) ──────────────────────────────────────────────
export const getAllUsers = async (_req, res) => {
  const all = await userRepo.listAll();
  return res.json({ users: all.map(sanitizeUser) });
};

const ensureMerchantAccount = async () => {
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
  return merchant;
};

export const verifyMerchantPasscode = async (candidate, merchant) => {
  if (merchant?.passwordHash) {
    return bcrypt.compare(candidate, merchant.passwordHash);
  }
  return timingSafeEqualString(candidate, getStorePass());
};

// ─── STORE OPERATOR LOGIN (Passcode-based) ────────────────────────────────────
export const storeLogin = async (req, res) => {
  try {
    const { passcode } = req.body;
    let merchant = await userRepo.findMerchant();
    const isValid = await verifyMerchantPasscode(passcode.trim(), merchant);

    if (!isValid) {
      return sendError(res, 401, "INVALID_PASSCODE", "Invalid store passcode. Access denied.");
    }

    if (!merchant) {
      merchant = await ensureMerchantAccount();
    }

    const token = generateToken(merchant);
    setAuthCookie(res, token);

    return res.json({ success: true, user: sanitizeUser(merchant) });
  } catch (err) {
    console.error("Store login error:", err);
    return sendError(res, 500, "STORE_LOGIN_ERROR", "Store login failed.");
  }
};

// ─── STORE OPERATOR CHANGE PASSCODE (Authenticated) ──────────────────────────
export const changeStorePasscode = async (req, res) => {
  const { currentPasscode, newPasscode } = req.body;
  const merchant = await ensureMerchantAccount();

  const matchesCurrent = await verifyMerchantPasscode(currentPasscode.trim(), merchant);
  if (!matchesCurrent) {
    return sendError(res, 401, "INVALID_PASSCODE", "Current passcode is incorrect.");
  }

  const passwordHash = await bcrypt.hash(newPasscode.trim(), 12);
  const nextVersion = Number(merchant.tokenVersion || 0) + 1;
  const updatedMerchant = await userRepo.updateById(merchant.id, {
    passwordHash,
    tokenVersion: nextVersion,
  });

  const refreshedToken = generateToken(updatedMerchant || { ...merchant, tokenVersion: nextVersion });
  setAuthCookie(res, refreshedToken);

  return res.json({
    success: true,
    message: "SAC Store operator passcode updated successfully.",
  });
};

// ─── STORE OPERATOR FORGOT PASSCODE (Queues Admin Alert) ─────────────────────
export const requestStorePasscodeReset = async (req, res) => {
  const { contactEmail, note, captchaToken } = req.body;
  const captchaCheck = await verifyTurnstileToken(captchaToken, req.ip);
  if (!captchaCheck.ok) {
    return sendError(
      res,
      400,
      "CAPTCHA_FAILED",
      captchaCheck.message || "Human verification failed. Please complete the CAPTCHA challenge."
    );
  }

  const details = [
    contactEmail ? `Contact: ${contactEmail}` : null,
    note ? `Note: ${note}` : null,
  ]
    .filter(Boolean)
    .join(" | ");

  await safetyRepo.createReport({
    reporterId: "store_operator_portal",
    targetType: "user",
    targetId: "user_kampus_store",
    reason: "SAC Store Passcode Reset Requested",
    description: details || "SAC Store counter operator requested an Admin passcode reset.",
  });

  return res.json({
    success: true,
    message:
      "Passcode reset request logged for Campus Admins. Ask an Admin to set a new passcode in /admin.",
  });
};

// ─── LOGOUT (Clears httpOnly cookie) ─────────────────────────────────────────
export const logout = (_req, res) => {
  clearAuthCookie(res);
  return res.json({ success: true, message: "Signed out successfully." });
};

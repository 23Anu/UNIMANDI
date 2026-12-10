import jwt from "jsonwebtoken";
import { getJwtSecret } from "../config/env.js";
import { userRepo } from "../repositories/index.js";
import { sendError } from "../utils/errors.js";

export const AUTH_COOKIE_NAME = "unimandi_token";
export const VALID_ROLES = new Set(["student", "merchant", "admin"]);

export const parseCookies = (cookieHeader = "") => {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== "string") return out;
  cookieHeader.split(";").forEach((part) => {
    const idx = part.indexOf("=");
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  });
  return out;
};

export const extractTokenFromRequest = (req) => {
  const cookies = parseCookies(req.headers?.cookie);
  if (cookies[AUTH_COOKIE_NAME]) {
    return cookies[AUTH_COOKIE_NAME];
  }
  const authHeader = req.headers?.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  return null;
};

export const verifyJwtToken = async (token) => {
  const decoded = jwt.verify(token, getJwtSecret());
  if (!decoded?.id) {
    throw new Error("Invalid token payload");
  }

  const dbUser = await userRepo.findById(decoded.id);
  const role = VALID_ROLES.has(dbUser?.role)
    ? dbUser.role
    : VALID_ROLES.has(decoded.role)
      ? decoded.role
      : "student";

  const tokenVersion = Number(dbUser?.tokenVersion || 0);
  const claimVersion = Number(decoded.tv || 0);
  const isVersionRevoked = Boolean(dbUser && claimVersion !== tokenVersion);

  return {
    id: dbUser?.id || decoded.id,
    email: dbUser?.email || decoded.email || "",
    role,
    exists: Boolean(dbUser),
    isBanned: Boolean(dbUser?.isBanned),
    bannedReason: dbUser?.bannedReason || null,
    isVersionRevoked,
  };
};

export const setAuthCookie = (res, token) => {
  const isProd = process.env.NODE_ENV === "production";
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });
};

export const clearAuthCookie = (res) => {
  const isProd = process.env.NODE_ENV === "production";
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    path: "/",
  });
};

export const authenticateJWT = async (req, res, next) => {
  const token = extractTokenFromRequest(req);
  if (!token) {
    return sendError(res, 401, "UNAUTHORIZED", "Authentication required. Please sign in.");
  }

  try {
    const authUser = await verifyJwtToken(token);
    if (!authUser.exists) {
      return sendError(res, 401, "UNAUTHORIZED", "Account no longer exists. Please sign in again.");
    }
    if (authUser.isBanned) {
      return sendError(
        res,
        403,
        "ACCOUNT_BANNED",
        authUser.bannedReason || "Your account has been suspended by campus safety moderation."
      );
    }
    if (authUser.isVersionRevoked) {
      return sendError(
        res,
        401,
        "SESSION_REVOKED",
        "Your session is no longer valid. Please sign in again."
      );
    }
    req.user = { id: authUser.id, email: authUser.email, role: authUser.role };
    return next();
  } catch {
    return sendError(res, 401, "INVALID_TOKEN", "Invalid or expired session. Please sign in again.");
  }
};

export const optionalJWT = async (req, _res, next) => {
  const token = extractTokenFromRequest(req);
  if (!token) return next();
  try {
    const authUser = await verifyJwtToken(token);
    if (authUser.exists && !authUser.isBanned && !authUser.isVersionRevoked) {
      req.user = { id: authUser.id, email: authUser.email, role: authUser.role };
    }
  } catch {
    // Ignore invalid optional token for public endpoints
  }
  return next();
};

export const requireRole = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return sendError(res, 401, "UNAUTHORIZED", "Authentication required.");
  }
  if (!allowedRoles.includes(req.user.role)) {
    return sendError(
      res,
      403,
      "FORBIDDEN",
      "You do not have permission to perform this action."
    );
  }
  return next();
};

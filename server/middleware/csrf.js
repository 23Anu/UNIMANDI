import { AUTH_COOKIE_NAME, parseCookies } from "./auth.js";
import { sendError } from "../utils/errors.js";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const EXEMPT_WEBHOOK_PATHS = new Set([
  "/api/store/webhook/razorpay",
  "/api/deals/webhook/razorpay",
]);

const extractOrigin = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  try {
    return new URL(rawUrl).origin;
  } catch {
    return null;
  }
};

/**
 * Defense-in-depth CSRF protection for cookie-authenticated endpoints (SameSite=None in prod).
 * Allows trusted CORS/same-host origins and Bearer API clients; blocks cross-site form posts
 * and untrusted browser origins on mutating requests.
 */
export const createCsrfOriginMiddleware = (allowedOrigins = []) => {
  const allowSet = new Set(Array.isArray(allowedOrigins) ? allowedOrigins : []);

  return (req, res, next) => {
    if (!MUTATING_METHODS.has(req.method)) {
      return next();
    }

    const fullPath = (req.originalUrl || req.url || "").split("?")[0];
    if (EXEMPT_WEBHOOK_PATHS.has(fullPath)) {
      return next();
    }

    const host = req.get("host");
    const sameHostOrigins = new Set(
      host ? [`${req.protocol}://${host}`, `https://${host}`, `http://${host}`] : []
    );

    const originHeader = extractOrigin(req.headers.origin);
    const refererOrigin = extractOrigin(req.headers.referer);
    const sourceOrigin = originHeader || refererOrigin;

    if (sourceOrigin && !allowSet.has(sourceOrigin) && !sameHostOrigins.has(sourceOrigin)) {
      return sendError(
        res,
        403,
        "CSRF_FORBIDDEN",
        "Request origin is not authorized for state-changing actions."
      );
    }

    const cookies = parseCookies(req.headers?.cookie);
    const hasAuthCookie = Boolean(cookies[AUTH_COOKIE_NAME]);
    const hasBearerHeader = Boolean(req.headers?.authorization?.startsWith("Bearer "));

    if (hasAuthCookie && !hasBearerHeader) {
      const isUploadRoute = fullPath.startsWith("/api/upload");
      const contentType = String(req.headers["content-type"] || "").toLowerCase();
      if (
        (!isUploadRoute &&
          contentType &&
          !contentType.startsWith("application/json")) ||
        contentType.startsWith("application/x-www-form-urlencoded") ||
        contentType.startsWith("text/plain")
      ) {
        return sendError(
          res,
          403,
          "CSRF_FORBIDDEN",
          "Unsupported content type for authenticated browser request."
        );
      }

      if (process.env.NODE_ENV === "production" && !sourceOrigin) {
        return sendError(
          res,
          403,
          "CSRF_FORBIDDEN",
          "Missing trusted Origin or Referer header on authenticated request."
        );
      }
    }

    return next();
  };
};

import express from "express";
import {
  googleVerify,
  getMe,
  completeProfile,
  getAllUsers,
  storeLogin,
  changeStorePasscode,
  requestStorePasscodeReset,
  logout,
} from "../controllers/authController.js";
import { authenticateJWT, requireRole } from "../middleware/auth.js";
import { storePasscodeLimiter, forgotPasscodeLimiter } from "../middleware/rateLimiters.js";
import { validate } from "../middleware/validate.js";
import { asyncHandler } from "../utils/errors.js";
import {
  googleVerifySchema,
  storeLoginSchema,
  storeChangePasscodeSchema,
  storeForgotPasscodeSchema,
  completeProfileSchema,
} from "../validators/schemas.js";

const router = express.Router();

// ── Google OAuth (Primary Student Auth) ──────────────────────────────────────
router.post("/google-verify", validate({ body: googleVerifySchema }), asyncHandler(googleVerify));

// ── Store Operator Passcode Auth & Reset ─────────────────────────────────────
router.post(
  "/store-login",
  storePasscodeLimiter,
  validate({ body: storeLoginSchema }),
  asyncHandler(storeLogin)
);
router.post(
  "/store-forgot-passcode",
  forgotPasscodeLimiter,
  validate({ body: storeForgotPasscodeSchema }),
  asyncHandler(requestStorePasscodeReset)
);
router.post(
  "/store-change-passcode",
  authenticateJWT,
  requireRole("merchant", "admin"),
  validate({ body: storeChangePasscodeSchema }),
  asyncHandler(changeStorePasscode)
);

// ── Logout ───────────────────────────────────────────────────────────────────
router.post("/logout", logout);

// ── Session & Profile ────────────────────────────────────────────────────────
router.get("/me", authenticateJWT, asyncHandler(getMe));
router.post(
  "/complete-profile",
  authenticateJWT,
  validate({ body: completeProfileSchema }),
  asyncHandler(completeProfile)
);
router.get("/users", authenticateJWT, requireRole("admin"), asyncHandler(getAllUsers));

export default router;

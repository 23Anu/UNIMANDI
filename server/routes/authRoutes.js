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
import {
  googleVerifySchema,
  storeLoginSchema,
  storeChangePasscodeSchema,
  storeForgotPasscodeSchema,
  completeProfileSchema,
} from "../validators/schemas.js";

const router = express.Router();

// ── Google OAuth (Primary Student Auth) ──────────────────────────────────────
router.post("/google-verify", validate({ body: googleVerifySchema }), googleVerify);

// ── Store Operator Passcode Auth & Reset ─────────────────────────────────────
router.post(
  "/store-login",
  storePasscodeLimiter,
  validate({ body: storeLoginSchema }),
  storeLogin
);
router.post(
  "/store-forgot-passcode",
  forgotPasscodeLimiter,
  validate({ body: storeForgotPasscodeSchema }),
  requestStorePasscodeReset
);
router.post(
  "/store-change-passcode",
  authenticateJWT,
  requireRole("merchant", "admin"),
  validate({ body: storeChangePasscodeSchema }),
  changeStorePasscode
);

// ── Logout ───────────────────────────────────────────────────────────────────
router.post("/logout", logout);

// ── Session & Profile ────────────────────────────────────────────────────────
router.get("/me", authenticateJWT, getMe);
router.post(
  "/complete-profile",
  authenticateJWT,
  validate({ body: completeProfileSchema }),
  completeProfile
);
router.get("/users", authenticateJWT, requireRole("admin"), getAllUsers);

export default router;

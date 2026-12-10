import express from "express";
import {
  getAdminStats,
  getAdminReports,
  updateAdminReport,
  getAdminListings,
  setListingVisibility,
  getAdminUsers,
  banOrUnbanUser,
  getAdminUserHistory,
  resetStoreOperatorPasscode,
} from "../controllers/adminController.js";
import { authenticateJWT, requireRole } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { asyncHandler } from "../utils/errors.js";
import {
  adminIdParamSchema,
  adminReportUpdateSchema,
  adminHideListingSchema,
  adminBanUserSchema,
  adminResetStorePasscodeSchema,
} from "../validators/schemas.js";

const router = express.Router();

router.use(authenticateJWT, requireRole("admin"));

router.get("/stats", asyncHandler(getAdminStats));
router.get("/reports", asyncHandler(getAdminReports));
router.patch(
  "/reports/:id",
  validate({ params: adminIdParamSchema, body: adminReportUpdateSchema }),
  asyncHandler(updateAdminReport)
);
router.get("/listings", asyncHandler(getAdminListings));
router.patch(
  "/listings/:id/visibility",
  validate({ params: adminIdParamSchema, body: adminHideListingSchema }),
  asyncHandler(setListingVisibility)
);
router.get("/users", asyncHandler(getAdminUsers));
router.patch(
  "/users/:id/ban",
  validate({ params: adminIdParamSchema, body: adminBanUserSchema }),
  asyncHandler(banOrUnbanUser)
);
router.get("/users/:id/history", validate({ params: adminIdParamSchema }), asyncHandler(getAdminUserHistory));
router.post(
  "/store/reset-passcode",
  validate({ body: adminResetStorePasscodeSchema }),
  asyncHandler(resetStoreOperatorPasscode)
);

export default router;

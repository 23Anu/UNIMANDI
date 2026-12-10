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
import {
  adminIdParamSchema,
  adminReportUpdateSchema,
  adminHideListingSchema,
  adminBanUserSchema,
  adminResetStorePasscodeSchema,
} from "../validators/schemas.js";

const router = express.Router();

router.use(authenticateJWT, requireRole("admin"));

router.get("/stats", getAdminStats);
router.get("/reports", getAdminReports);
router.patch(
  "/reports/:id",
  validate({ params: adminIdParamSchema, body: adminReportUpdateSchema }),
  updateAdminReport
);
router.get("/listings", getAdminListings);
router.patch(
  "/listings/:id/visibility",
  validate({ params: adminIdParamSchema, body: adminHideListingSchema }),
  setListingVisibility
);
router.get("/users", getAdminUsers);
router.patch(
  "/users/:id/ban",
  validate({ params: adminIdParamSchema, body: adminBanUserSchema }),
  banOrUnbanUser
);
router.get("/users/:id/history", validate({ params: adminIdParamSchema }), getAdminUserHistory);
router.post(
  "/store/reset-passcode",
  validate({ body: adminResetStorePasscodeSchema }),
  resetStoreOperatorPasscode
);

export default router;

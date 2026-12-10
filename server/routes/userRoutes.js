import express from "express";
import {
  getUserProfile,
  updateUserProfile,
  getUserRatings,
  deleteMyAccount,
} from "../controllers/userController.js";
import { authenticateJWT } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { asyncHandler } from "../utils/errors.js";
import { userIdParamSchema, updateUserProfileSchema } from "../validators/schemas.js";

const router = express.Router();

router.delete("/me", authenticateJWT, asyncHandler(deleteMyAccount));
router.get("/:id", authenticateJWT, validate({ params: userIdParamSchema }), asyncHandler(getUserProfile));
router.put(
  "/:id",
  authenticateJWT,
  validate({ params: userIdParamSchema, body: updateUserProfileSchema }),
  asyncHandler(updateUserProfile)
);
router.get("/:id/ratings", authenticateJWT, validate({ params: userIdParamSchema }), asyncHandler(getUserRatings));

export default router;

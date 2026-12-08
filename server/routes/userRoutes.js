import express from "express";
import {
  getUserProfile,
  updateUserProfile,
  getUserRatings,
  deleteMyAccount,
} from "../controllers/userController.js";
import { authenticateJWT } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { userIdParamSchema, updateUserProfileSchema } from "../validators/schemas.js";

const router = express.Router();

router.delete("/me", authenticateJWT, deleteMyAccount);
router.get("/:id", authenticateJWT, validate({ params: userIdParamSchema }), getUserProfile);
router.put(
  "/:id",
  authenticateJWT,
  validate({ params: userIdParamSchema, body: updateUserProfileSchema }),
  updateUserProfile
);
router.get("/:id/ratings", authenticateJWT, validate({ params: userIdParamSchema }), getUserRatings);

export default router;

import express from "express";
import { submitRating, getUserRatingSummary } from "../controllers/ratingController.js";
import { authenticateJWT } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { submitRatingSchema, ratingUserParamSchema } from "../validators/schemas.js";

const router = express.Router();

router.post("/", authenticateJWT, validate({ body: submitRatingSchema }), submitRating);
router.get("/:userId", validate({ params: ratingUserParamSchema }), getUserRatingSummary);

export default router;

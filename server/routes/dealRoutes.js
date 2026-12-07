import express from "express";
import { confirmDeal } from "../controllers/dealController.js";
import { authenticateJWT } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { dealListingParamSchema, confirmDealSchema } from "../validators/schemas.js";

const router = express.Router();

router.post(
  "/:listingId/confirm",
  authenticateJWT,
  validate({ params: dealListingParamSchema, body: confirmDealSchema }),
  confirmDeal
);

export default router;

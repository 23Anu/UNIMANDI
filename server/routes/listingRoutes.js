import express from "express";
import {
  getListings,
  getListingById,
  createListing,
  updateListing,
  updateListingStatus,
  renewListing,
  deleteListing,
} from "../controllers/listingController.js";
import { authenticateJWT, optionalJWT } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { createListingUserLimiter } from "../middleware/rateLimiters.js";
import {
  listingIdParamSchema,
  getListingsQuerySchema,
  createListingSchema,
  updateListingSchema,
  updateListingStatusSchema,
} from "../validators/schemas.js";

const router = express.Router();

router.get("/", optionalJWT, validate({ query: getListingsQuerySchema }), getListings);
router.get("/:id", optionalJWT, validate({ params: listingIdParamSchema }), getListingById);
router.post(
  "/",
  authenticateJWT,
  createListingUserLimiter,
  validate({ body: createListingSchema }),
  createListing
);
router.put(
  "/:id",
  authenticateJWT,
  validate({ params: listingIdParamSchema, body: updateListingSchema }),
  updateListing
);
router.patch(
  "/:id/status",
  authenticateJWT,
  validate({ params: listingIdParamSchema, body: updateListingStatusSchema }),
  updateListingStatus
);
router.post(
  "/:id/renew",
  authenticateJWT,
  validate({ params: listingIdParamSchema }),
  renewListing
);
router.delete("/:id", authenticateJWT, validate({ params: listingIdParamSchema }), deleteListing);

export default router;

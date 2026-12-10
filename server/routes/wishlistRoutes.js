import express from "express";
import {
  getWishlist,
  addToWishlist,
  removeFromWishlist,
} from "../controllers/wishlistController.js";
import { authenticateJWT } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { asyncHandler } from "../utils/errors.js";
import { wishlistAddSchema, wishlistParamSchema } from "../validators/schemas.js";

const router = express.Router();

router.get("/", authenticateJWT, asyncHandler(getWishlist));
router.post("/", authenticateJWT, validate({ body: wishlistAddSchema }), asyncHandler(addToWishlist));
router.delete(
  "/:listingId",
  authenticateJWT,
  validate({ params: wishlistParamSchema }),
  asyncHandler(removeFromWishlist)
);

export default router;

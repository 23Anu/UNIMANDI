import express from "express";
import {
  getWishlist,
  addToWishlist,
  removeFromWishlist,
} from "../controllers/wishlistController.js";
import { authenticateJWT } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { wishlistAddSchema, wishlistParamSchema } from "../validators/schemas.js";

const router = express.Router();

router.get("/", authenticateJWT, getWishlist);
router.post("/", authenticateJWT, validate({ body: wishlistAddSchema }), addToWishlist);
router.delete(
  "/:listingId",
  authenticateJWT,
  validate({ params: wishlistParamSchema }),
  removeFromWishlist
);

export default router;

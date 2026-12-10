import express from "express";
import {
  confirmDeal,
  createDealPaymentOrder,
  verifyDealPayment,
  redeemDealPass,
} from "../controllers/dealController.js";
import { authenticateJWT } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { pickupVerifyUserLimiter } from "../middleware/rateLimiters.js";
import { asyncHandler } from "../utils/errors.js";
import {
  dealListingParamSchema,
  dealChatParamSchema,
  confirmDealSchema,
  createDealPaymentOrderSchema,
  verifyDealPaymentSchema,
  redeemDealPassSchema,
} from "../validators/schemas.js";

const router = express.Router();

router.post(
  "/:chatId/create-payment-order",
  authenticateJWT,
  validate({ params: dealChatParamSchema, body: createDealPaymentOrderSchema }),
  asyncHandler(createDealPaymentOrder)
);

router.post(
  "/:chatId/verify-payment",
  authenticateJWT,
  validate({ params: dealChatParamSchema, body: verifyDealPaymentSchema }),
  asyncHandler(verifyDealPayment)
);

router.post(
  "/:chatId/redeem",
  authenticateJWT,
  pickupVerifyUserLimiter,
  validate({ params: dealChatParamSchema, body: redeemDealPassSchema }),
  asyncHandler(redeemDealPass)
);

router.post(
  "/:listingId/confirm",
  authenticateJWT,
  validate({ params: dealListingParamSchema, body: confirmDealSchema }),
  asyncHandler(confirmDeal)
);

export default router;

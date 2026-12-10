import express from "express";
import {
  getProducts,
  createProduct,
  updateProduct,
  getOrders,
  createOrder,
  createPaymentOrder,
  verifyPayment,
  confirmCounterPayment,
  markOrderReady,
  verifyPickup,
  cancelOrder,
} from "../controllers/storeController.js";
import { authenticateJWT, requireRole } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { pickupVerifyUserLimiter } from "../middleware/rateLimiters.js";
import {
  getProductsQuerySchema,
  createProductSchema,
  productIdParamSchema,
  updateProductSchema,
  getOrdersQuerySchema,
  createPaymentOrderSchema,
  createOrderSchema,
  verifyPaymentSchema,
  orderIdParamSchema,
  verifyPickupParamSchema,
  verifyPickupSchema,
  cancelOrderSchema,
} from "../validators/schemas.js";

const router = express.Router();

router.get("/products", validate({ query: getProductsQuerySchema }), getProducts);
router.post(
  "/products",
  authenticateJWT,
  requireRole("merchant", "admin"),
  validate({ body: createProductSchema }),
  createProduct
);
router.patch(
  "/products/:id",
  authenticateJWT,
  requireRole("merchant", "admin"),
  validate({ params: productIdParamSchema, body: updateProductSchema }),
  updateProduct
);
router.get("/orders", authenticateJWT, validate({ query: getOrdersQuerySchema }), getOrders);
router.post("/orders", authenticateJWT, validate({ body: createOrderSchema }), createOrder);
router.post(
  "/create-payment-order",
  authenticateJWT,
  validate({ body: createPaymentOrderSchema }),
  createPaymentOrder
);
router.post(
  "/verify-payment",
  authenticateJWT,
  validate({ body: verifyPaymentSchema }),
  verifyPayment
);
router.patch(
  "/orders/:id/confirm-payment",
  authenticateJWT,
  requireRole("merchant", "admin"),
  validate({ params: orderIdParamSchema }),
  confirmCounterPayment
);
router.patch(
  "/orders/:id/ready",
  authenticateJWT,
  requireRole("merchant", "admin"),
  validate({ params: orderIdParamSchema }),
  markOrderReady
);
router.patch(
  "/orders/:id/pickup",
  authenticateJWT,
  requireRole("merchant", "admin"),
  pickupVerifyUserLimiter,
  validate({ params: verifyPickupParamSchema, body: verifyPickupSchema }),
  verifyPickup
);
router.patch(
  "/orders/:id/cancel",
  authenticateJWT,
  requireRole("merchant", "admin"),
  validate({ params: orderIdParamSchema, body: cancelOrderSchema }),
  cancelOrder
);

export default router;

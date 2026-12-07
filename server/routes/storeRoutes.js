import express from "express";
import {
  getProducts,
  createProduct,
  getOrders,
  createOrder,
  createPaymentOrder,
  verifyPickup,
} from "../controllers/storeController.js";
import { authenticateJWT, requireRole } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  getProductsQuerySchema,
  createProductSchema,
  getOrdersQuerySchema,
  createPaymentOrderSchema,
  createOrderSchema,
  verifyPickupParamSchema,
  verifyPickupSchema,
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
router.get("/orders", authenticateJWT, validate({ query: getOrdersQuerySchema }), getOrders);
router.post("/orders", authenticateJWT, validate({ body: createOrderSchema }), createOrder);
router.post(
  "/create-payment-order",
  authenticateJWT,
  validate({ body: createPaymentOrderSchema }),
  createPaymentOrder
);
router.patch(
  "/orders/:id/pickup",
  authenticateJWT,
  requireRole("merchant", "admin"),
  validate({ params: verifyPickupParamSchema, body: verifyPickupSchema }),
  verifyPickup
);

export default router;

import express from "express";
import { getVapidKey, subscribePush, unsubscribePush } from "../controllers/pushController.js";
import { authenticateJWT } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { pushSubscribeSchema, pushUnsubscribeSchema } from "../validators/schemas.js";

const router = express.Router();

router.get("/vapid-public-key", getVapidKey);
router.post("/subscribe", authenticateJWT, validate({ body: pushSubscribeSchema }), subscribePush);
router.post(
  "/unsubscribe",
  authenticateJWT,
  validate({ body: pushUnsubscribeSchema }),
  unsubscribePush
);

export default router;

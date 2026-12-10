import express from "express";
import {
  getChatsForUser,
  startOrGetChat,
  getMessages,
  sendMessage,
  markChatRead,
  makeOffer,
  respondOffer,
} from "../controllers/chatController.js";
import { authenticateJWT } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { sendMessageUserLimiter, offerUserLimiter } from "../middleware/rateLimiters.js";
import {
  chatIdParamSchema,
  getChatsQuerySchema,
  getMessagesQuerySchema,
  startChatSchema,
  sendMessageSchema,
  makeOfferSchema,
  respondOfferSchema,
} from "../validators/schemas.js";

const router = express.Router();

router.use(authenticateJWT);

router.get("/", validate({ query: getChatsQuerySchema }), getChatsForUser);
router.post("/", validate({ body: startChatSchema }), startOrGetChat);
router.get(
  "/:id/messages",
  validate({ params: chatIdParamSchema, query: getMessagesQuerySchema }),
  getMessages
);
router.post(
  "/:id/messages",
  sendMessageUserLimiter,
  validate({ params: chatIdParamSchema, body: sendMessageSchema }),
  sendMessage
);
router.post("/:id/read", validate({ params: chatIdParamSchema }), markChatRead);
router.post(
  "/:id/offer",
  offerUserLimiter,
  validate({ params: chatIdParamSchema, body: makeOfferSchema }),
  makeOffer
);
router.post(
  "/:id/offer/respond",
  offerUserLimiter,
  validate({ params: chatIdParamSchema, body: respondOfferSchema }),
  respondOffer
);

export default router;

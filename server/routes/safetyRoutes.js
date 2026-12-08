import express from "express";
import {
  reportListingOrUser,
  blockUser,
  unblockUser,
  listBlockedUsers,
} from "../controllers/safetyController.js";
import { authenticateJWT } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { reportSchema, blockUserParamSchema } from "../validators/schemas.js";

const router = express.Router();

router.use(authenticateJWT);

router.post("/reports", validate({ body: reportSchema }), reportListingOrUser);
router.get("/blocks", listBlockedUsers);
router.post("/users/:id/block", validate({ params: blockUserParamSchema }), blockUser);
router.delete("/users/:id/block", validate({ params: blockUserParamSchema }), unblockUser);

export default router;

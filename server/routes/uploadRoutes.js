import express from "express";
import multer from "multer";
import { authenticateJWT } from "../middleware/auth.js";
import { uploadImageBuffer } from "../services/storageService.js";
import { sendError } from "../utils/errors.js";

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only JPEG, PNG, WEBP, and GIF images are allowed"), false);
    }
  },
});

const router = express.Router();

router.use(authenticateJWT);

// Single image upload -> Supabase Storage (or local fallback in dev)
router.post("/single", upload.single("image"), async (req, res, next) => {
  try {
    if (!req.file) {
      return sendError(res, 400, "NO_FILE", "No image file provided.");
    }
    const result = await uploadImageBuffer(req.file, req.user.id);
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// Multiple image upload (up to 5 images per listing)
router.post("/multiple", upload.array("images", 5), async (req, res, next) => {
  try {
    if (!req.files || req.files.length === 0) {
      return sendError(res, 400, "NO_FILES", "No image files provided.");
    }
    const results = await Promise.all(
      req.files.map((file) => uploadImageBuffer(file, req.user.id))
    );
    return res.json({
      success: true,
      urls: results.map((r) => r.url),
      count: results.length,
      storage: results[0]?.storage || "supabase",
    });
  } catch (err) {
    return next(err);
  }
});

router.use((err, _req, res, _next) => {
  return sendError(res, 400, "UPLOAD_ERROR", err.message || "File upload failed.");
});

export default router;

import fs from "fs";
import path from "path";
import crypto from "crypto";
import sharp from "sharp";
import { fileURLToPath } from "url";
import { getSupabase, isSupabaseConfigured } from "../config/supabase.js";
import { assertValidImageBuffer } from "../utils/fileSecurity.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const localUploadDir = path.join(__dirname, "../uploads");

/**
 * Strip EXIF/GPS metadata and normalize image to clean WebP using sharp.
 * Magic-byte verification runs first so disguised files are rejected cleanly.
 */
export const sanitizeAndProcessImage = async (buffer) => {
  assertValidImageBuffer(buffer);
  return sharp(buffer, { failOn: "error", limitInputPixels: 25_000_000 })
    .rotate()
    .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 84 })
    .toBuffer();
};

export const uploadImageBuffer = async (file, userId = "anon") => {
  const sanitizedBuffer = await sanitizeAndProcessImage(file.buffer);
  const safeUserSegment = String(userId || "anon").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  const randomName = `${Date.now()}-${crypto.randomBytes(12).toString("hex")}.webp`;
  const objectPath = `listings/${safeUserSegment}/${randomName}`;

  if (isSupabaseConfigured()) {
    const supabase = getSupabase();
    const bucket = process.env.SUPABASE_STORAGE_BUCKET || "unimandi-uploads";

    const { error } = await supabase.storage.from(bucket).upload(objectPath, sanitizedBuffer, {
      contentType: "image/webp",
      upsert: false,
    });

    if (error) {
      throw new Error(`Supabase Storage upload failed: ${error.message}`);
    }

    const { data: publicData } = supabase.storage.from(bucket).getPublicUrl(objectPath);
    return {
      url: publicData.publicUrl,
      filename: randomName,
      storage: "supabase",
      size: sanitizedBuffer.length,
    };
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("Supabase Storage must be configured for file uploads in production.");
  }

  if (!fs.existsSync(localUploadDir)) {
    fs.mkdirSync(localUploadDir, { recursive: true });
  }
  const destPath = path.join(localUploadDir, randomName);
  fs.writeFileSync(destPath, sanitizedBuffer);

  return {
    url: `/uploads/${randomName}`,
    filename: randomName,
    storage: "local-dev",
    size: sanitizedBuffer.length,
  };
};

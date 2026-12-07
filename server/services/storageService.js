import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { getSupabase, isSupabaseConfigured } from "../config/supabase.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const localUploadDir = path.join(__dirname, "../uploads");

const MIME_TO_EXT = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

export const uploadImageBuffer = async (file, userId = "anon") => {
  const ext = MIME_TO_EXT[file.mimetype] || ".jpg";
  const randomName = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${ext}`;
  const objectPath = `listings/${userId}/${randomName}`;

  if (isSupabaseConfigured()) {
    const supabase = getSupabase();
    const bucket = process.env.SUPABASE_STORAGE_BUCKET || "unimandi-uploads";

    const { error } = await supabase.storage.from(bucket).upload(objectPath, file.buffer, {
      contentType: file.mimetype,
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
      size: file.size,
    };
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("Supabase Storage must be configured for file uploads in production.");
  }

  if (!fs.existsSync(localUploadDir)) {
    fs.mkdirSync(localUploadDir, { recursive: true });
  }
  const destPath = path.join(localUploadDir, randomName);
  fs.writeFileSync(destPath, file.buffer);

  return {
    url: `/uploads/${randomName}`,
    filename: randomName,
    storage: "local-dev",
    size: file.size,
  };
};

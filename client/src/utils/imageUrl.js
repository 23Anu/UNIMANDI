const SUPABASE_TRANSFORM_ENABLED = import.meta.env.VITE_SUPABASE_IMAGE_TRANSFORM === "true";

/**
 * Rewrite Supabase Storage public URLs to Supabase Image Transformation CDN
 * when enabled, and enforce compact responsive width/quality for Unsplash URLs.
 */
export const getOptimizedImageUrl = (url, { width = 640, quality = 80 } = {}) => {
  if (!url || typeof url !== "string") return url;

  if (SUPABASE_TRANSFORM_ENABLED && url.includes("/storage/v1/object/public/")) {
    const transformed = url.replace(
      "/storage/v1/object/public/",
      "/storage/v1/render/image/public/"
    );
    const sep = transformed.includes("?") ? "&" : "?";
    return `${transformed}${sep}width=${width}&quality=${quality}`;
  }

  if (url.includes("images.unsplash.com")) {
    try {
      const parsed = new URL(url);
      parsed.searchParams.set("w", String(width));
      parsed.searchParams.set("q", String(quality));
      parsed.searchParams.set("auto", "format");
      parsed.searchParams.set("fit", "crop");
      return parsed.toString();
    } catch {
      return url;
    }
  }

  return url;
};

const SUPABASE_TRANSFORM_ENABLED = import.meta.env.VITE_SUPABASE_IMAGE_TRANSFORM === "true";

/**
 * Rewrite Supabase Storage public URLs to Supabase Image Transformation CDN
 * when enabled, and append responsive width/quality hints for Unsplash URLs.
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

  if (url.includes("images.unsplash.com") && !url.includes("w=")) {
    const sep = url.includes("?") ? "&" : "?";
    return `${url}${sep}w=${width}&q=${quality}&auto=format&fit=crop`;
  }

  return url;
};

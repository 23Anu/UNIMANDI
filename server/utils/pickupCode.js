import crypto from "crypto";

export const generateCryptographicPickupCode = () => {
  const token = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `UM-${token}`;
};

export const normalizePickupCode = (raw = "") => {
  const trimmed = String(raw).trim().toUpperCase();
  if (!trimmed) return "";
  if (trimmed.startsWith("UM-") || trimmed.startsWith("KM-") || trimmed.startsWith("TN-")) {
    return trimmed;
  }
  return `UM-${trimmed}`;
};

export const hashPickupCode = (code) => {
  const normalized = normalizePickupCode(code);
  if (!normalized) return "";
  return crypto.createHash("sha256").update(normalized).digest("hex");
};

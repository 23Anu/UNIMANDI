import crypto from "crypto";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (val) => typeof val === "string" && UUID_REGEX.test(val);

/**
 * Deterministic UUIDv5-style mapping from any string ID (for idempotent JSON -> PG migration).
 */
export const toDeterministicUuid = (namespace, legacyId) => {
  if (isUuid(legacyId)) return legacyId.toLowerCase();
  const hash = crypto
    .createHash("sha256")
    .update(`unimandi:${namespace}:${String(legacyId)}`)
    .digest("hex");
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    `5${hash.slice(13, 16)}`,
    `${((parseInt(hash.slice(16, 18), 16) & 0x3f) | 0x80).toString(16).padStart(2, "0")}${hash.slice(18, 20)}`,
    hash.slice(20, 32),
  ].join("-");
};

export const encodeCursor = (obj) => {
  if (!obj) return null;
  return Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
};

export const decodeCursor = (cursor) => {
  if (!cursor || typeof cursor !== "string") return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
};

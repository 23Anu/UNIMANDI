import { normalizePickupCode } from "./pickupCode.js";

/**
 * Extract normalized pass code from either manual entry ("UM-A1B2C3D4" / "A1B2C3D4")
 * or scanned QR payload ("UNIMANDI-DEAL-UM-A1B2C3D4-<chatId>").
 */
export const extractDealPassCode = (raw = "") => {
  const trimmed = String(raw || "").trim().toUpperCase();
  if (!trimmed) return "";
  const qrMatch = trimmed.match(/^UNIMANDI-DEAL-((?:UM|KM|TN)-[A-Z0-9]+)-/);
  if (qrMatch) {
    return qrMatch[1];
  }
  return normalizePickupCode(trimmed);
};

/**
 * Role-scoped deal & pass projection so buyer receives full QR/code
 * while seller receives pass status + masked hint until handover redemption.
 */
export const sanitizeDealForUser = (deal, userId, chat = null) => {
  if (!deal) return null;
  const buyerId = deal.buyerId || chat?.buyerId;
  const sellerId = deal.sellerId || chat?.sellerId;
  const isBuyer = Boolean(userId && buyerId === userId);
  const isSeller = Boolean(userId && sellerId === userId);

  const code = deal.passCode || "";
  const maskedCode = code
    ? `${"•".repeat(Math.max(0, code.length - 4))}${code.slice(-4)}`
    : null;

  let pass = null;
  if (deal.passStatus === "active" || deal.passStatus === "redeemed") {
    if (isBuyer) {
      pass = {
        status: deal.passStatus,
        passCode: code,
        qrDataPayload: deal.qrDataPayload || null,
        issuedAt: deal.passIssuedAt || null,
        redeemedAt: deal.redeemedAt || null,
      };
    } else if (isSeller) {
      pass = {
        hasPass: true,
        status: deal.passStatus,
        maskedCode,
        issuedAt: deal.passIssuedAt || null,
        redeemedAt: deal.redeemedAt || null,
      };
    }
  }

  return {
    agreedPrice: deal.agreedPrice ?? chat?.finalAmount ?? null,
    paymentStatus: deal.paymentStatus || "unpaid",
    razorpayOrderId: isBuyer ? deal.razorpayOrderId || null : null,
    paidAt: deal.paidAt || null,
    redeemedAt: deal.redeemedAt || null,
    pass,
  };
};

/**
 * Strip secret handover pass codes & payment IDs when broadcasting chat updates to shared rooms.
 */
export const sanitizeChatForBroadcast = (chat) => {
  if (!chat) return null;
  return {
    ...chat,
    deal: sanitizeDealForUser(chat.deal, null, chat),
  };
};

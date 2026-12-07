const BLOCKED_TERMS = [
  "fuck",
  "shit",
  "bitch",
  "asshole",
  "bastard",
  "scam",
  "phishing",
  "send otp",
  "share otp",
  "telegram.me",
  "t.me/",
];

/**
 * Basic profanity and spam/scam filter for chat messages.
 * Returns { allowed: boolean, reason?: string }.
 */
export const validateChatMessageText = (rawText) => {
  if (typeof rawText !== "string") {
    return { allowed: false, reason: "Message must be text." };
  }
  const text = rawText.trim();
  if (!text) {
    return { allowed: false, reason: "Message cannot be empty." };
  }
  if (text.length > 2000) {
    return { allowed: false, reason: "Message exceeds 2000 characters." };
  }

  // Block excessive repeated-character spam (e.g. "aaaaaaaaaaaaaaa...")
  if (/(.)\1{19,}/.test(text)) {
    return { allowed: false, reason: "Message flagged as repetitive spam." };
  }

  const lower = text.toLowerCase();
  for (const term of BLOCKED_TERMS) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = term.includes(".") || term.includes("/") || term.includes(" ")
      ? new RegExp(escaped, "i")
      : new RegExp(`\\b${escaped}\\b`, "i");
    if (regex.test(lower)) {
      return {
        allowed: false,
        reason: "Message blocked by campus safety filter (inappropriate language or unsafe link).",
      };
    }
  }

  return { allowed: true };
};

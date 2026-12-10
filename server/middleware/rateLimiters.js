import rateLimit, { ipKeyGenerator } from "express-rate-limit";

const rateLimitHandler = (message) => (_req, res) =>
  res.status(429).json({
    error: {
      code: "RATE_LIMITED",
      message,
    },
  });

export const globalIpLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler("Too many requests from this IP, please try again after 1 minute."),
});

export const authIpLimiter = rateLimit({
  windowMs: 2 * 60 * 1000,
  max: 40,
  skip: (req) => req.path === "/me",
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler("Too many authentication attempts, please try again after 2 minutes."),
});

export const storePasscodeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 6,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler(
    "Too many store passcode attempts. Please wait 15 minutes before trying again."
  ),
});

export const forgotPasscodeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler(
    "Too many passcode reset requests. Please wait 15 minutes before trying again."
  ),
});

const userKeyGenerator = (req) => req.user?.id || ipKeyGenerator(req.ip);

export const uploadUserLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 30,
  keyGenerator: userKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler("Too many image uploads. Please wait a few minutes."),
});

export const createListingUserLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyGenerator: userKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler("You are posting listings too quickly. Please wait a few minutes."),
});

export const sendMessageUserLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: userKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler("You are sending messages too fast. Please slow down."),
});

export const offerUserLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  keyGenerator: userKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler("Too many offer actions. Please wait before sending another offer."),
});

export const pickupVerifyUserLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 20,
  keyGenerator: userKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler("Too many pickup verification attempts. Please wait a few minutes."),
});

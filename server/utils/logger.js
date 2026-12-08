import pino from "pino";

const isProd = process.env.NODE_ENV === "production";

export const logger = pino({
  level: process.env.LOG_LEVEL || (isProd ? "info" : "info"),
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "password",
      "token",
      "credential",
    ],
    censor: "[REDACTED]",
  },
  base: {
    service: "unimandi-server",
    env: process.env.NODE_ENV || "development",
  },
});

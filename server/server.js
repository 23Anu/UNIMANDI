import express from "express";
import http from "http";
import crypto from "crypto";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import path from "path";
import dotenv from "dotenv";
import { fileURLToPath } from "url";

import { validateEnv, getCorsOrigins } from "./config/env.js";
import { pingPostgres, isPostgresConfigured } from "./config/pg.js";
import { isSupabaseConfigured } from "./config/supabase.js";
import { getActiveDriver } from "./repositories/index.js";
import { initSocket } from "./socket.js";
import { globalIpLimiter, authIpLimiter } from "./middleware/rateLimiters.js";
import { createCsrfOriginMiddleware } from "./middleware/csrf.js";
import { sendError } from "./utils/errors.js";
import { logger } from "./utils/logger.js";
import { extractTokenFromRequest, verifyJwtToken } from "./middleware/auth.js";

import authRoutes from "./routes/authRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import listingRoutes from "./routes/listingRoutes.js";
import chatRoutes from "./routes/chatRoutes.js";
import dealRoutes from "./routes/dealRoutes.js";
import ratingRoutes from "./routes/ratingRoutes.js";
import safetyRoutes from "./routes/safetyRoutes.js";
import storeRoutes from "./routes/storeRoutes.js";
import uploadRoutes from "./routes/uploadRoutes.js";
import pushRoutes from "./routes/pushRoutes.js";
import wishlistRoutes from "./routes/wishlistRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import { razorpayWebhook } from "./controllers/storeController.js";
import { dealRazorpayWebhook } from "./controllers/dealController.js";

dotenv.config();
validateEnv();

let sentryClient = null;
if (process.env.SENTRY_DSN) {
  try {
    const Sentry = await import("@sentry/node");
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      environment: process.env.NODE_ENV || "development",
      tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE || 0.1),
    });
    sentryClient = Sentry;
  } catch {
    /* ignore optional Sentry init failure */
  }
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set("trust proxy", 1);
const httpServer = http.createServer(app);
httpServer.keepAliveTimeout = 65_000;
httpServer.headersTimeout = 66_000;
const PORT = process.env.PORT || 5000;

// Initialize Live WebSockets (authenticated)
initSocket(httpServer);

// Security Headers & Gzip/Brotli Compression
app.use(
  helmet({
    crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          "https://accounts.google.com",
          "https://apis.google.com",
          "https://checkout.razorpay.com",
          "https://challenges.cloudflare.com",
          "https://www.googletagmanager.com",
        ],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://accounts.google.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
        imgSrc: ["'self'", "data:", "blob:", "https:"],
        connectSrc: [
          "'self'",
          ...(process.env.NODE_ENV === "production" ? ["wss:"] : ["ws:", "wss:"]),
          "https://accounts.google.com",
          "https://oauth2.googleapis.com",
          "https://api.razorpay.com",
          "https://lumberjack.razorpay.com",
          "https://*.supabase.co",
          "https://*.ingest.sentry.io",
          "https://www.google-analytics.com",
        ],
        frameSrc: [
          "'self'",
          "https://accounts.google.com",
          "https://api.razorpay.com",
          "https://checkout.razorpay.com",
          "https://challenges.cloudflare.com",
        ],
      },
    },
  })
);
app.use(compression());

// Strict CORS Allowlist
const allowedOrigins = getCorsOrigins();
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  })
);

// Razorpay Webhooks MUST receive exact raw body BEFORE express.json() for HMAC verification
app.post(
  "/api/store/webhook/razorpay",
  express.raw({ type: "application/json", limit: "256kb" }),
  razorpayWebhook
);
app.post(
  "/api/deals/webhook/razorpay",
  express.raw({ type: "application/json", limit: "256kb" }),
  dealRazorpayWebhook
);

// Request Body Size Limits (images upload via multipart /api/upload to object storage)
app.use(express.json({ limit: "1mb" }));

// Defense-in-depth CSRF Origin/Content-Type check for cookie-authenticated mutations
app.use("/api", createCsrfOriginMiddleware(allowedOrigins));

// Rate Limiting & Anti-Spam
app.use("/api", globalIpLimiter);
app.use("/api/auth", authIpLimiter);

// Serve Uploaded Files statically in local dev fallback with HTTP cache headers
app.use(
  "/uploads",
  express.static(path.join(__dirname, "uploads"), {
    maxAge: "7d",
    etag: true,
  })
);

// Request ID + Structured Pino Request Logging
app.use((req, res, next) => {
  const reqId = req.headers["x-request-id"] || crypto.randomUUID();
  req.id = String(reqId);
  req.log = logger.child({ reqId: req.id });
  res.setHeader("X-Request-Id", req.id);

  const startedAt = Date.now();
  res.on("finish", () => {
    if (process.env.NODE_ENV === "test") return;
    req.log.info(
      {
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs: Date.now() - startedAt,
      },
      "http_request"
    );
  });
  next();
});

// Uptime-monitor-ready Health Check with DB status
app.get("/api/health", async (req, res) => {
  const driver = getActiveDriver();
  const pgConnected = await pingPostgres();
  const dbHealthy = driver === "pg" ? pgConnected : true;
  res.setHeader("Cache-Control", "no-store");

  const healthToken = process.env.HEALTH_CHECK_TOKEN;
  const isDetailedAllowed =
    process.env.NODE_ENV !== "production" ||
    (healthToken && req.headers["x-health-token"] === healthToken);

  if (!isDetailedAllowed) {
    return res.status(dbHealthy ? 200 : 503).json({
      status: dbHealthy ? "ok" : "degraded",
      db: {
        status: dbHealthy ? "up" : "down",
      },
      timestamp: new Date().toISOString(),
    });
  }

  return res.status(dbHealthy ? 200 : 503).json({
    status: dbHealthy ? "ok" : "degraded",
    app: "UNIMANDI Live Campus Platform",
    version: "2.1.0-PROD",
    environment: process.env.NODE_ENV || "development",
    realtime: "Socket.io Active",
    dbDriver: driver,
    pgConnected,
    db: {
      driver,
      status: dbHealthy ? "up" : "down",
      pgConnected,
    },
    supabaseConfigured: isSupabaseConfigured(),
    sentryConfigured: Boolean(process.env.SENTRY_DSN),
    memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// Runtime Pre-Launch Mode status (evaluated server-side with optional HttpOnly admin bypass)
app.get("/api/site-config", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const rawFlag = (process.env.PRE_LAUNCH_MODE || "").trim().toLowerCase();
  const preLaunchMode = rawFlag === "true" ? true : rawFlag === "false" ? false : null;

  let canBypass = false;
  const token = extractTokenFromRequest(req);
  if (token) {
    try {
      const authUser = await verifyJwtToken(token);
      if (
        authUser.exists &&
        !authUser.isBanned &&
        !authUser.isVersionRevoked &&
        (authUser.role === "admin" || authUser.role === "merchant")
      ) {
        canBypass = true;
      }
    } catch {
      /* unauthenticated or expired token */
    }
  }

  return res.json({ preLaunchMode, canBypass });
});

// Register API Routes
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/listings", listingRoutes);
app.use("/api/chats", chatRoutes);
app.use("/api/deals", dealRoutes);
app.use("/api/ratings", ratingRoutes);
app.use("/api/safety", safetyRoutes);
app.use("/api/store", storeRoutes);
app.use("/api/upload", uploadRoutes);
app.use("/api/push", pushRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api/admin", adminRoutes);

// Return JSON 404 for unmatched API endpoints instead of falling through to SPA HTML
app.use("/api", (_req, res) => {
  return sendError(res, 404, "NOT_FOUND", "API endpoint not found.");
});

// Serve Frontend client (Production unified setup) with long-lived asset caching
const clientBuildPath = path.join(__dirname, "../client/dist");
app.use(
  "/assets",
  express.static(path.join(clientBuildPath, "assets"), {
    maxAge: "365d",
    immutable: true,
  })
);
app.use(express.static(clientBuildPath, { maxAge: "1h", etag: true }));

// Catch-all route to serve React app for unresolved routes (Client-side routing)
app.get("*", (_req, res) => {
  res.sendFile(path.join(clientBuildPath, "index.html"));
});

// Error handling middleware
app.use((err, req, res, _next) => {
  if (err?.message === "Not allowed by CORS") {
    return sendError(res, 403, "CORS_FORBIDDEN", "Origin is not allowed by CORS policy.");
  }
  if (sentryClient) {
    sentryClient.captureException(err);
  }
  logger.error({ reqId: req?.id, err: err?.message, stack: err?.stack }, "Unhandled Server Error");
  const message =
    process.env.NODE_ENV === "production"
      ? "Internal Server Error"
      : err?.message || "Internal Server Error";
  return sendError(res, err?.status || 500, "INTERNAL_ERROR", message);
});

// Connect to Database & Start Server
const startServer = async () => {
  if (isPostgresConfigured()) {
    const ok = await pingPostgres();
    if (ok) {
      logger.info("Supabase PostgreSQL Connected Successfully");
    } else {
      logger.error("DATABASE_URL is configured but Postgres ping failed");
      if (process.env.NODE_ENV === "production") {
        process.exit(1);
      }
    }
  }

  httpServer.listen(PORT, () => {
    logger.info(
      { port: PORT, driver: getActiveDriver() },
      `UNIMANDI Server running on http://localhost:${PORT}`
    );
  });
};

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMainModule) {
  startServer();
}

export { app, httpServer, startServer };

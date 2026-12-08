import express from "express";
import http from "http";
import cors from "cors";
import helmet from "helmet";
import path from "path";
import dotenv from "dotenv";
import { fileURLToPath } from "url";

import { validateEnv, getCorsOrigins } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { pingPostgres, isPostgresConfigured } from "./config/pg.js";
import { isSupabaseConfigured } from "./config/supabase.js";
import { getActiveDriver } from "./repositories/index.js";
import { initSocket } from "./socket.js";
import { globalIpLimiter, authIpLimiter } from "./middleware/rateLimiters.js";
import { sendError } from "./utils/errors.js";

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

dotenv.config();
validateEnv();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set("trust proxy", 1);
const httpServer = http.createServer(app);
const PORT = process.env.PORT || 5000;

// Initialize Live WebSockets (authenticated)
initSocket(httpServer);

// Security Headers
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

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

// Razorpay Webhook MUST receive exact raw body BEFORE express.json() for HMAC verification
app.post(
  "/api/store/webhook/razorpay",
  express.raw({ type: "application/json", limit: "256kb" }),
  razorpayWebhook
);

// Request Body Size Limits (images upload via multipart /api/upload to object storage)
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// Rate Limiting & Anti-Spam
app.use("/api", globalIpLimiter);
app.use("/api/auth", authIpLimiter);

// Serve Uploaded Files statically in local dev fallback
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// Request logging middleware
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  next();
});

// Health check endpoint
app.get("/api/health", async (_req, res) => {
  const pgConnected = await pingPostgres();
  res.json({
    status: "ok",
    app: "UNIMANDI Live Campus Platform",
    version: "2.1.0-PROD",
    realtime: "Socket.io Active",
    dbDriver: getActiveDriver(),
    pgConnected,
    supabaseConfigured: isSupabaseConfigured(),
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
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

// Serve Frontend client (Production unified setup)
const clientBuildPath = path.join(__dirname, "../client/dist");
app.use(express.static(clientBuildPath));

// Catch-all route to serve React app for unresolved routes (Client-side routing)
app.get("*", (_req, res) => {
  res.sendFile(path.join(clientBuildPath, "index.html"));
});

// Error handling middleware
app.use((err, _req, res, _next) => {
  if (err?.message === "Not allowed by CORS") {
    return sendError(res, 403, "CORS_FORBIDDEN", "Origin is not allowed by CORS policy.");
  }
  console.error("Server Error:", err);
  const message =
    process.env.NODE_ENV === "production"
      ? "Internal Server Error"
      : err?.message || "Internal Server Error";
  return sendError(res, err?.status || 500, "INTERNAL_ERROR", message);
});

// Connect to Database & Start Server
const startServer = async () => {
  await connectDB();
  if (isPostgresConfigured()) {
    const ok = await pingPostgres();
    if (ok) {
      console.log("🐘 Supabase PostgreSQL Connected Successfully!");
    } else {
      console.error("⚠️ DATABASE_URL is configured but Postgres ping failed.");
      if (process.env.NODE_ENV === "production") {
        process.exit(1);
      }
    }
  }

  httpServer.listen(PORT, () => {
    console.log(`🚀 UNIMANDI Server running on http://localhost:${PORT} [driver=${getActiveDriver()}]`);
    console.log(`⚡ Real-time Socket.io Gateway active on port ${PORT}`);
    console.log(`🛡️ Helmet, strict CORS, Zod validation & Rate Limiting active`);
  });
};

startServer();

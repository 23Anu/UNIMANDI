import dotenv from "dotenv";

dotenv.config();

const KNOWN_DEFAULT_SECRETS = new Set([
  "unimandi_super_secret_jwt_key_2026",
  "SACSTORE2026",
  "your_jwt_secret_key_here",
  "your_jwt_secret_key",
  "secret",
  "changeme",
  "password",
  "default",
  "123456",
]);

const isWeakOrDefault = (val) => {
  if (!val || typeof val !== "string") return true;
  const trimmed = val.trim();
  if (trimmed.length < 16) return true;
  return KNOWN_DEFAULT_SECRETS.has(trimmed);
};

export const validateEnv = () => {
  const isProd = process.env.NODE_ENV === "production";
  const errors = [];

  if (!process.env.JWT_SECRET) {
    errors.push("JWT_SECRET is required in environment variables.");
  } else if (isProd && isWeakOrDefault(process.env.JWT_SECRET)) {
    errors.push(
      "JWT_SECRET must be at least 16 characters and must not match a known default in production."
    );
  }

  if (!process.env.STORE_PASS) {
    errors.push("STORE_PASS is required in environment variables.");
  } else if (isProd && isWeakOrDefault(process.env.STORE_PASS)) {
    errors.push(
      "STORE_PASS must be at least 16 characters and must not match a known default in production."
    );
  }

  if (isProd && !process.env.ALLOWED_EMAIL_DOMAINS?.trim()) {
    errors.push("ALLOWED_EMAIL_DOMAINS must be configured in production.");
  }

  if (isProd && !process.env.CORS_ORIGINS?.trim()) {
    errors.push("CORS_ORIGINS must be configured in production.");
  }

  if (isProd && !process.env.GOOGLE_CLIENT_ID?.trim()) {
    errors.push("GOOGLE_CLIENT_ID must be configured in production.");
  }

  if (isProd && process.env.REQUIRE_CAPTCHA === "true" && !process.env.TURNSTILE_SECRET_KEY?.trim()) {
    errors.push("TURNSTILE_SECRET_KEY must be configured when REQUIRE_CAPTCHA=true in production.");
  }

  if ((process.env.DB_DRIVER || "").toLowerCase() === "pg" && !process.env.DATABASE_URL?.trim()) {
    errors.push("DATABASE_URL is required when DB_DRIVER=pg.");
  }

  if (isProd) {
    const warnings = [];
    if (!process.env.TURNSTILE_SECRET_KEY?.trim()) {
      warnings.push("TURNSTILE_SECRET_KEY not set — first-time signup CAPTCHA verification is disabled.");
    }
    if (!process.env.RAZORPAY_KEY_ID?.trim() || !process.env.RAZORPAY_KEY_SECRET?.trim()) {
      warnings.push("RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET not set — online payments disabled.");
    }
    if (!process.env.RAZORPAY_WEBHOOK_SECRET?.trim()) {
      warnings.push("RAZORPAY_WEBHOOK_SECRET not set — payment webhooks disabled.");
    }
    if (!process.env.SUPABASE_URL?.trim() || !(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_KEY?.trim())) {
      warnings.push("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set — uploads will fail in production.");
    }
    if (warnings.length > 0) {
      console.warn(`⚠️  Production configuration warnings:\n- ${warnings.join("\n- ")}`);
    }
  }

  if (errors.length > 0) {
    const message = `Startup environment check failed:\n- ${errors.join("\n- ")}`;
    if (isProd || !process.env.JWT_SECRET || !process.env.STORE_PASS) {
      throw new Error(message);
    }
    console.warn(`⚠️  ${message}`);
  }
};

export const getJwtSecret = () => {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET environment variable is not set.");
  }
  return process.env.JWT_SECRET;
};

export const getStorePass = () => {
  if (!process.env.STORE_PASS) {
    throw new Error("STORE_PASS environment variable is not set.");
  }
  return process.env.STORE_PASS;
};

export const getAllowedEmailDomains = () =>
  (process.env.ALLOWED_EMAIL_DOMAINS || "")
    .split(",")
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);

export const isAllEmailDomainsAllowed = () => {
  const domains = getAllowedEmailDomains();
  return domains.includes("*") || domains.includes("all");
};

export const getCorsOrigins = () => {
  const configured = (process.env.CORS_ORIGINS || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  if (configured.length > 0) return configured;
  if (process.env.NODE_ENV === "production") return [];
  return ["http://localhost:3000", "http://127.0.0.1:3000"];
};

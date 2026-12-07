import { Pool } from "pg";
import dotenv from "dotenv";

dotenv.config();

let pool = null;

export const isPostgresConfigured = () => {
  const driver = (process.env.DB_DRIVER || "").toLowerCase();
  if (driver === "json") return false;
  if (driver === "pg" || driver === "postgres") return Boolean(process.env.DATABASE_URL);
  return Boolean(process.env.DATABASE_URL);
};

export const getPool = () => {
  if (!pool && process.env.DATABASE_URL) {
    const useSsl =
      process.env.PGSSL === "true" ||
      process.env.NODE_ENV === "production" ||
      process.env.DATABASE_URL.includes("supabase.co") ||
      process.env.DATABASE_URL.includes("pooler.supabase.com");

    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    pool.on("error", (err) => {
      console.error("Postgres pool error:", err.message);
    });
  }
  return pool;
};

export const query = async (text, params = []) => {
  const p = getPool();
  if (!p) {
    throw new Error("DATABASE_URL is not configured for Postgres queries.");
  }
  return p.query(text, params);
};

export const withTransaction = async (fn) => {
  const p = getPool();
  if (!p) {
    throw new Error("DATABASE_URL is not configured for Postgres transactions.");
  }
  const client = await p.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};

export const pingPostgres = async () => {
  if (!isPostgresConfigured()) return false;
  try {
    await query("SELECT 1");
    return true;
  } catch {
    return false;
  }
};

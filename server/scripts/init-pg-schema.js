import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { getPool } from "../config/pg.js";
import { toDeterministicUuid } from "../utils/uuid.js";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCHEMA_FILE = path.join(__dirname, "../db/schema.sql");

/**
 * Idempotently applies PostgreSQL DDL from server/db/schema.sql and ensures
 * the default campus row exists. Safe to run on every pre-deploy hook.
 */
const main = async () => {
  if (!process.env.DATABASE_URL) {
    console.log("ℹ️  DATABASE_URL not set — skipping Postgres schema init.");
    return;
  }

  const sql = fs.readFileSync(SCHEMA_FILE, "utf-8");
  const pool = getPool();
  await pool.query(sql);

  const campusSlug = process.env.DEFAULT_CAMPUS_SLUG || "nit-pune";
  const campusUuid = toDeterministicUuid("campus", campusSlug);
  await pool.query(
    `INSERT INTO campuses (id, slug, name)
     VALUES ($1, $2, $3)
     ON CONFLICT (slug) DO NOTHING`,
    [campusUuid, campusSlug, "National Institute of Technology, Pune"]
  );

  console.log(`✅ Postgres schema verified (default campus: ${campusSlug})`);
  await pool.end();
};

main().catch((err) => {
  console.error("❌ Postgres schema initialization failed:", err.message);
  process.exit(1);
});

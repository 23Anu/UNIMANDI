# UniMandi Deployment & Supabase Setup Guide (`docs/DEPLOY.md`)

## 1. Architecture Overview
- **Database:** Local development uses the JSON repository (`DB_DRIVER=json` -> `server/data/campus_db.json`). Production uses **Supabase PostgreSQL** (`DB_DRIVER=pg` + `DATABASE_URL`).
- **Object Storage:** Uploaded listing images go through `POST /api/upload/single` and `POST /api/upload/multiple` into **Supabase Storage** (`SUPABASE_STORAGE_BUCKET`). Only URLs are stored in the database.
- **Frontend:** Vite + React SPA deployed on **Vercel** (`client/`).
- **Backend:** Node.js + Express + Socket.io deployed on **Render** or **Railway** (`server/`).

---

## 2. Supabase Setup (PostgreSQL + Storage)

1. **Create a Supabase project** in [supabase.com](https://supabase.com).
2. **Apply the schema:**
   - Open Supabase **SQL Editor**, paste the contents of `server/db/schema.sql`, and run it.
   - Or run via `psql`:
     ```bash
     psql "$DATABASE_URL" -f server/db/schema.sql
     ```
3. **Create the Storage bucket:**
   - Go to **Storage → New bucket**.
   - Name it `unimandi-uploads` (or match `SUPABASE_STORAGE_BUCKET`).
   - Mark it **Public** so listing photo URLs load directly in student browsers.
4. **Collect Supabase credentials:**
   - `DATABASE_URL`: **Project Settings → Database → Connection string (URI)** (use Session/Transaction pooler URI if serverless, or Direct URI on Render).
   - `SUPABASE_URL`: **Project Settings → API → Project URL**.
   - `SUPABASE_SERVICE_ROLE_KEY`: **Project Settings → API → `service_role` secret key** (never expose to the client).

---

## 3. One-Time Data Migration (JSON → Postgres)

Always run a dry run first:
```bash
cd server
node scripts/migrate-json-to-pg.js --dry-run
```

Then run the idempotent live import with `DATABASE_URL` set:
```bash
DATABASE_URL="postgresql://..." node scripts/migrate-json-to-pg.js
```
> Note: Any legacy inline `data:` base64 image strings in `campus_db.json` are skipped by the migrator; new uploads via the UI automatically go to Supabase Storage URLs.

---

## 4. Environment Variables

### Backend (`server/.env` / Render / Railway)
| Variable | Required in Prod | Description |
|---|---|---|
| `NODE_ENV` | Yes | Set to `production` |
| `PORT` | Yes | Server port (default `5000`) |
| `DB_DRIVER` | Yes | `pg` in production (`json` for local dev) |
| `DATABASE_URL` | Yes (if `pg`) | Supabase PostgreSQL connection URI |
| `JWT_SECRET` | Yes | Random secret (`>= 16` chars, never a default) |
| `STORE_PASS` | Yes | Strong Store Operator passcode (`>= 16` chars, never a default) |
| `ALLOWED_EMAIL_DOMAINS` | Yes | Comma-separated college domains (e.g. `nitp.ac.in`) or `*` to allow all Google accounts |
| `CORS_ORIGINS` | Yes | Comma-separated frontend origins (e.g. `https://unimandi.vercel.app`) |
| `GOOGLE_CLIENT_ID` | Yes | Google OAuth 2.0 Web Client ID |
| `SUPABASE_URL` | Yes | Supabase Project URL (for Storage) |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase Service Role Key (for Storage uploads) |
| `SUPABASE_STORAGE_BUCKET` | Optional | Defaults to `unimandi-uploads` |
| `DEFAULT_CAMPUS_SLUG` | Optional | Defaults to `nit-pune` |
| `RAZORPAY_KEY_ID` | Yes | Razorpay Key ID (`rzp_live_...` for launch) |
| `RAZORPAY_KEY_SECRET` | Yes | Razorpay Key Secret |
| `RAZORPAY_WEBHOOK_SECRET` | Yes | Razorpay Webhook Signing Secret (`POST /api/store/webhook/razorpay`) |
| `VAPID_PUBLIC_KEY` | Optional | Web Push VAPID public key (`npx web-push generate-vapid-keys`) |
| `VAPID_PRIVATE_KEY` | Optional | Web Push VAPID private key |
| `VAPID_SUBJECT` | Optional | Contact `mailto:` URI for Web Push |
| `TURNSTILE_SECRET_KEY` | Recommended | Cloudflare Turnstile secret key for first-time signup CAPTCHA verification |
| `REQUIRE_CAPTCHA` | Optional | Set `true` to fail closed if `TURNSTILE_SECRET_KEY` is missing |
| `SENTRY_DSN` | Recommended | Sentry DSN for server exception tracking |
| `LOG_LEVEL` | Optional | Pino log level (`info` default) |

### Frontend (`client/.env.local` / Vercel)
| Variable | Required | Description |
|---|---|---|
| `VITE_GOOGLE_CLIENT_ID` | Yes | Same Google OAuth 2.0 Client ID |
| `VITE_RAZORPAY_KEY_ID` | Yes | Razorpay Public Key ID |
| `VITE_TURNSTILE_SITE_KEY` | Optional | Cloudflare Turnstile public site key matching `TURNSTILE_SECRET_KEY` |
| `VITE_SENTRY_DSN` | Recommended | Sentry DSN for client error boundary tracking |
| `VITE_GA_MEASUREMENT_ID` | Optional | Google Analytics 4 measurement ID (`G-...`) |
| `VITE_POSTHOG_KEY` | Optional | PostHog project key (used if `window.posthog` is initialized) |
| `VITE_SUPABASE_IMAGE_TRANSFORM` | Optional | Set `true` to use Supabase `/render/image/public` image transforms |
| `VITE_SAC_UPI_ID` | Recommended | Official SAC Store UPI VPA for counter QR display |
| `VITE_API_BASE_URL` | Prod only | Backend API URL (e.g. `https://api.unimandi.in/api`) |
| `VITE_SOCKET_URL` | Prod only | Backend Socket.io origin (e.g. `https://api.unimandi.in`) |

---

## 5. Health Check Verification
Verify `GET /api/health`:
- Confirm `status: "ok"`
- Confirm `dbDriver: "pg"`
- Confirm `pgConnected: true`
- Confirm `supabaseConfigured: true`

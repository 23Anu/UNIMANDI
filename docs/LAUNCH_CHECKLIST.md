# UniMandi Public Launch Checklist (`docs/LAUNCH_CHECKLIST.md`)

Complete and sign off every item below before announcing the public campus URL.

---

## 1. Environment Variables & Secrets
- [ ] `NODE_ENV=production` on backend host (Render / Railway)
- [ ] `DB_DRIVER=pg` and `DATABASE_URL` pointing to production Supabase Postgres (SSL enabled)
- [ ] Strong `JWT_SECRET` (≥ 32 random chars) and `STORE_PASS` (≥ 16 random chars) set — never dev defaults
- [ ] `GOOGLE_CLIENT_ID` (server) and `VITE_GOOGLE_CLIENT_ID` (client) match production Google OAuth 2.0 Web Client ID
- [ ] Authorized JavaScript Origins in Google Cloud Console include production Vercel domain (`https://<domain>`)
- [ ] `ALLOWED_EMAIL_DOMAINS` restricted strictly to approved institutional student email domains
- [ ] `CORS_ORIGINS` set strictly to production frontend origin(s) (`https://<domain>`)
- [ ] `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and public `SUPABASE_STORAGE_BUCKET` configured
- [ ] `TURNSTILE_SECRET_KEY` + `REQUIRE_CAPTCHA=true` (server) and `VITE_TURNSTILE_SITE_KEY` (client) configured
- [ ] `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` set for Web Push notifications
- [ ] `SENTRY_DSN` (server), `VITE_SENTRY_DSN` (client), and `VITE_GA_MEASUREMENT_ID` / `VITE_POSTHOG_KEY` set

---

## 2. Database Backups & Restore Verification
- [ ] Automated daily backups / Point-in-Time Recovery (PITR) enabled in Supabase Project Settings → Database → Backups
- [ ] Schema (`server/db/schema.sql`) applied cleanly to production Postgres
- [ ] **Dry-run migration & restore tested:**
  1. Take a snapshot / `pg_dump "$DATABASE_URL"` into a staging database
  2. Verify row counts for `users`, `listings`, `chats`, `store_products`, `store_orders`
  3. Confirm `/api/health` returns `db.status: "up"` and `pgConnected: true` against staging restore

---

## 3. Security, Rate Limits & Upload Protection
- [ ] `helmet`, strict CORS, compression, and Pino request logging (`X-Request-Id`) verified on `/api/health`
- [ ] Rate limiters active (`/api` global IP, `/api/auth`, `/api/listings` per-user, `/api/chats` message limiter)
- [ ] Image upload magic-byte verification and `sharp` EXIF/GPS stripping verified against Supabase Storage bucket
- [ ] `GET /api/users/:id` verified to hide peer `phone` and `hostel` until two-sided deal lock (`dealConfirmation`)

---

## 4. Payments (Razorpay Live Mode)
- [ ] Switch `RAZORPAY_KEY_ID` (`rzp_live_...`), `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `VITE_RAZORPAY_KEY_ID` to **Live** keys
- [ ] Razorpay Dashboard webhook configured to `https://<api-domain>/api/store/webhook/razorpay` for `payment.captured` and `order.paid`
- [ ] Perform ₹1 live end-to-end SAC Store checkout test -> verify `Paid` transition, single stock decrement, and single QR pickup pass issuance

---

## 5. Domain, HTTPS & PWA
- [ ] Custom domain pointed to Vercel (`client`) and Render/Railway (`server`) with valid TLS certificates (`https://`)
- [ ] Verify `/manifest.webmanifest`, `/sw.js`, `/offline.html`, and PWA installability on Chrome Android / Desktop
- [ ] Verify uptime monitor (BetterStack / UptimeRobot) polling `GET https://<api-domain>/api/health` every 60s (alerting on non-200 / `status: "degraded"`)

---

## 6. Admin Accounts & Initial Seed Data
- [ ] Promote designated faculty/student safety moderators to `role = 'admin'` in `users` table
- [ ] Confirm `/admin` Moderation Panel loads stats, report queue, listing hide/restore, and user ban controls for admins and rejects students (`403`)
- [ ] Load curated SAC Store products (`node server/scripts/migrate-json-to-pg.js` or Merchant Dashboard) and initial campus marketplace listings
- [ ] Smoke-test legal & help pages: `/about`, `/faq`, `/terms`, `/privacy`, `/contact`, and **"Delete my account and data"** on a throwaway test user

---

## 7. Rollback Plan
1. **Frontend rollback (Vercel):** Promote the immediately preceding healthy deployment in Vercel Dashboard → Deployments → Instant Rollback (`< 30s`).
2. **Backend rollback (Render / Railway):** Re-deploy / rollback to the previous tagged Docker/Git release from `main`.
3. **Database rollback (Supabase):** If a schema/data issue occurs, restore the pre-launch snapshot (`pg_restore`) taken in Section 2, verify `/api/health`, and communicate maintenance notice via campus social channels.
4. **Emergency payment pause:** Temporarily clear `RAZORPAY_KEY_ID` / toggle store items out of stock via Merchant Dashboard while keeping read-only browse online.

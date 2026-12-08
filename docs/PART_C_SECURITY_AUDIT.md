# UniMandi Part C — Independent Security Review & QA Launch Report

**Auditor Role:** Independent Security Reviewer & QA Lead  
**Branch:** `launch-hardening`  
**Audit Date:** 2026-12-08  
**Baseline Audited Against:** [`docs/AUDIT.md`](AUDIT.md) and [`docs/LAUNCH_CHECKLIST.md`](LAUNCH_CHECKLIST.md)

---

## 1. Re-Audit Against `docs/AUDIT.md` (All 26 Findings)

| # | Original Finding (`docs/AUDIT.md`) | Status | Evidence (Verified File & Lines) |
|---|---|---|---|
| 1 | No auth / role middleware on API routes | **Fixed** | `authenticateJWT`, `optionalJWT`, `requireRole` in `server/middleware/auth.js:84-137`; enforced on `/api/users`, `/api/listings` mutations, `/api/chats`, `/api/deals`, `/api/ratings`, `/api/safety`, `/api/store` mutations & `/orders`, `/api/upload`, `/api/admin`. |
| 2 | Client-spoofable acting user IDs (`userId`/`senderId`/`buyerId`/`studentId`) | **Fixed** | Derived strictly from `req.user.id` / `socket.user.id` in `server/controllers/listingController.js:31`, `chatController.js:29,120,217`, `dealController.js:28`, `storeController.js:87,266`, `ratingController.js:5`, `safetyController.js:5,25`, and `server/socket.js:82,140,247,308,399`. |
| 3 | Privilege escalation & mass assignment (`complete-profile`, `PUT /listings/:id`) | **Fixed** | Zod schemas (`server/validators/schemas.js:18-63,115-145`) + `validate()` middleware strip/reject unallowed fields (`role`, `isVerified`, `userId`, `trustScore`). |
| 4 | Public PII dumps (`/auth/users`, `/users/:id`, `/chats/:id/messages`, `/store/orders`) | **Fixed** | `/api/auth/users` requires `admin` (`server/routes/authRoutes.js:37`); `GET /api/users/:id` hides phone/hostel unless self, admin, or `hasLockedDealBetween` (`server/controllers/userController.js:24-66`); chat peers use `toPublicChatPeer` (`server/repositories/json/chatRepository.js:135-136`); `/api/store/orders` scopes non-staff to `req.user.id` (`server/controllers/storeController.js:77-79`). |
| 5 | Hardcoded fallback `JWT_SECRET` & `STORE_PASS` | **Fixed** | `server/config/env.js:24-77` enforces required env vars, rejects `KNOWN_DEFAULT_SECRETS` / `< 16` chars in production, and throws if missing. |
| 6 | Payment/order tampering, missing webhook, personal UPI ID `8830653841@ybl` | **Fixed** (UPI fixed in Part C) | Server computes prices & stock (`storeController.js:101,269`, `storeRepository.js:98-127`); `verifyPayment` validates Razorpay HMAC (`storeController.js:167-180`); raw-body webhook verifies signature + `eventId` idempotency (`server/server.js:72-76`, `storeController.js:204-251`); crypto pickup codes (`storeRepository.js:277-332`). Hardcoded `8830653841@ybl` in `UpiQrPayment.jsx:12` replaced with `VITE_SAC_UPI_ID` and fake client fallback removed in `MessageThread.jsx:264-272` during Part C. |
| 7 | Unauthenticated Socket.io & open rooms | **Fixed** | `io.use` verifies JWT from cookie/handshake & blocks banned accounts (`server/socket.js:64-79`); `join_chat` enforces `isParticipant` (`server/socket.js:91-99`). |
| 8 | Non-transactional deal locking / double-sell race | **Fixed** | `withListingLock` per-listing async mutex in `server/repositories/json/dealRepository.js:5-100` & SQL `FOR UPDATE` transactions in PG repo prevent double-confirmation and double `dealsCount` increments. |
| 9 | Ephemeral JSON-only DB (`store.js`) | **Fixed** | Dual repository pattern (`server/repositories/index.js`) with full PostgreSQL schema (`server/db/schema.sql`) and `server/repositories/pg/*`, plus migration script `server/scripts/migrate-json-to-pg.js`. (`campus_db.json` remains local dev default until `DB_DRIVER=pg` is configured in prod.) |
| 10 | No college email domain enforcement | **Fixed** | `googleVerify` validates `ALLOWED_EMAIL_DOMAINS` (`server/controllers/authController.js:62-77`, `403 DOMAIN_NOT_ALLOWED`). |
| 11 | Missing `zod` input validation & inconsistent errors | **Fixed** | Centralized `validate()` middleware and `sendError()` envelope (`server/utils/errors.js:4-10`, `server/validators/schemas.js`). |
| 12 | Unrestricted CORS (`*`) & missing `helmet` | **Fixed** | Strict `getCorsOrigins()` allowlist on Express (`server/server.js:59-70`) and Socket.io (`server/socket.js:49-56`), plus `helmet` (`server/server.js:53-57`). |
| 13 | Unauthenticated & SVG-vulnerable local uploads | **Fixed** | `POST /api/upload/*` requires `authenticateJWT` (`server/routes/uploadRoutes.js:28`), checks `ALLOWED_MIME_TYPES` (`7-12`), verifies magic bytes (`server/utils/fileSecurity.js`), strips EXIF/GPS and converts to randomized `.webp` via `sharp` (`server/services/storageService.js:17-50`), uploading to Supabase Storage in production. |
| 14 | Rules of Hooks bugs (`MessageThread.jsx`, `DealReceiptModal.jsx`) & `Navbar.jsx` crash | **Fixed** (remaining `isMe` bug fixed in Part C) | `DealReceiptModal.jsx` and `Navbar.jsx` fixed earlier; pre-existing undefined `isMe` runtime crash on pending seller offers in `MessageThread.jsx:538,690` fixed in Part C. |
| 15 | Ratings & Safety bypass / route mismatches | **Fixed** | `submitRating` requires `dealRepo.hasCompletedDeal` and blocks duplicates (`server/controllers/ratingController.js:12-30`); `/api/ratings/:userId` and `/api/safety/*` match client `api.js:228-249`; `ReportBlockModal.jsx` and `RatingModal.jsx` call live APIs. Note: `GET /api/ratings/:userId` (`ratingRoutes.js:10`) intentionally remains public for trust previews and omits PII. |
| 16 | Insecure offer rules | **Fixed** | Positive bounds, 24h expiry, Sold/Rented check, pending-offer conflict (`409`), and seller-only response enforced in `chatRepository.js:234-310` and reinforced in `server/socket.js:237-335`. |
| 17 | JWT in `localStorage` with 30-day TTL | **Fixed** | JWT TTL reduced to `7d` (`authController.js:31`), issued in `httpOnly`, `SameSite`, `Secure` (prod) cookie (`server/middleware/auth.js:63-72`); `AuthContext.jsx` clears legacy `localStorage` tokens. |
| 18 | `updateUserProfile` missing `saveDB()` | **Fixed** | `userRepo.updateById` calls `saveDB()` (`server/repositories/json/userRepository.js:36-46`). |
| 19 | Leftover `"Tanish"` / `tn_prod_*` / `TN-*` branding | **Partially fixed** | Client components (`SacStoreView`, `MerchantDashboard`) renamed; legacy seed IDs `tn_prod_1..4` and `"TN-849201"` still remain in `server/data/store.js:256-319` and `campus_db.json` for backward compatibility with existing JSON test fixtures. |
| 20 | Client-side fake order/auth fallbacks | **Fixed** (`MessageThread` fallback fixed in Part C) | `AuthContext` and `StoreContext` propagate real API errors; remaining fake `"Ready for Pickup"` fallback in `MessageThread.jsx:264-272` removed in Part C. |
| 21 | Pre-deal privacy exposure (phone/hostel) | **Fixed** | `userController.js:35-56` & `ProfilePage.jsx:88-99` gate `phone`/`hostel`/`pickupLocation` behind two-sided deal lock (`hasLockedDealBetween`). |
| 22 | Full-table JS pagination / sorting | **Fixed** | Cursor-based pagination implemented in `listingRepository.js` and `chatRepository.js` (REST + SQL CTE). |
| 23 | No CAPTCHA on signup & no account deletion | **Fixed** | Cloudflare Turnstile integrated (`captcha.js`, `LoginScreen.jsx`); `DELETE /api/users/me` (`userController.js:132-141`, `ProfileView.jsx`) implemented. |
| 24 | Dead code (`ProfileSetupScreen.jsx`, unused `server/models/*`, `server_log.txt`, lint warnings) | **Partially fixed** | ESLint errors reduced to **0** across all audited client/server source files; however, unused `client/src/components/auth/ProfileSetupScreen.jsx`, `server/models/*`, and `server/server_log.txt` remain on disk (retained/ignored per non-destructive working rule). |
| 25 | Direct `console.log` calls | **Partially fixed** | HTTP request & error logging uses structured `pino` with `X-Request-Id` and header redaction (`server/utils/logger.js`, `server/server.js:103-124`); a few startup/DB status `console.log` / `console.error` calls remain in `config/db.js`, `data/store.js`, and error `catch` blocks. |
| 26 | Missing PWA, observability, tests, CI/CD | **Fixed** | Manifest, offline fallback, service worker, Sentry, GA4/PostHog analytics, Vitest + Supertest (`api.vitest.test.js`), Playwright E2E (`smoke.spec.js`), GitHub Actions (`ci.yml`), and `LAUNCH_CHECKLIST.md` added in Phase 9. |

---

## 2. Re-Audit Against `docs/LAUNCH_CHECKLIST.md`

Code-level safeguards for all 7 checklist sections are verified in place (`helmet`, CORS, rate limiters, compression, Sentry/Pino hooks, Razorpay HMAC/webhook idempotency, Turnstile CAPTCHA, `/api/health` DB check, rollback procedures). Sections requiring **live infrastructure credentials/actions at cutover** (`NODE_ENV=production`, `DB_DRIVER=pg` on Supabase, backup restore drill on staging Postgres, Razorpay `rzp_live_*` keys, custom HTTPS domain, initial admin role promotion) remain **pending operational cutover** as expected for a pre-launch repository.

---

## 3. Abuse & Attack Simulation (15 Cases — Verified Blocked or Fixed)

| # | Abuse / Attack Vector | Result | Blocking Mechanism / Part C Fix |
|---|---|---|---|
| 1 | **IDOR on private chats** (`GET /api/chats/:id/messages` or `POST .../messages` by 3rd user) | **Blocked (403)** | `isChatParticipant` check derives identity from JWT (`chatController.js:94-96,133-135`), verified by Vitest `api.vitest.test.js:165-169`. |
| 2 | **IDOR on store orders & pickup passes** (`GET /api/store/orders?studentId=<victim>` or `POST /verify-payment` on victim's order) | **Blocked (Scoped / 403)** | `getOrders` ignores client `studentId` for students (`storeController.js:77-79`); `verifyPayment` rejects mismatched `existingOrder.studentId !== req.user.id` with `403 FORBIDDEN` (`storeController.js:159-161`). |
| 3 | **Store checkout price tampering** (client sends `price: 1` or negative quantity) | **Blocked (Server-priced / 400)** | `calculateOrderFromItems` ignores client prices/totals and recalculates from DB product prices inside `storeRepository.js:98-127`; Zod enforces `quantity >= 1` (`schemas.js:228-231`), verified in `phase3.test.mjs`. |
| 4 | **Fake Razorpay payment / tampered HMAC** (`POST /api/store/verify-payment` with forged signature) | **Blocked (400)** | Constant-time `crypto.timingSafeEqual` HMAC verification (`storeController.js:167-180`), verified in `api.vitest.test.js:244-260`. |
| 5 | **Replayed Razorpay webhook** (sending captured `payment.captured` event multiple times to drain stock) | **Blocked (Idempotent 200)** | Exact raw-body HMAC verification (`server.js:72-76`, `storeController.js:219-221`) + `webhookEvents` / `eventId` deduplication (`storeController.js:230-248`), verified in `api.vitest.test.js:310-325`. |
| 6 | **Socket.io room hijack** (`register_user` or `join_chat` with victim's ID) | **Blocked (Auth / 403)** | Handshake JWT required (`socket.js:64-79`); `register_user` binds strictly to `socket.user.id` (`socket.js:84-86`); `join_chat` rejects non-participants (`socket.js:91-99`). |
| 7 | **Upload of disguised file / SVG Stored XSS** (`.svg` or `.pdf` renamed `.jpg` with `Content-Type: image/jpeg`) | **Blocked (400)** | `ALLOWED_MIME_TYPES` blocks SVG (`uploadRoutes.js:7-12`); `assertValidImageBuffer` inspects JPEG/PNG/GIF/WebP magic bytes (`fileSecurity.js`); `sharp` re-encodes to `.webp` stripping EXIF/GPS (`storageService.js:17-24`), verified in `phase8.test.mjs:92-110`. |
| 8 | **Offer spam & negative/self-accepted offers** (HTTP & WebSocket flood) | **Blocked (Fixed WS gap in Part C)** | REST `offerUserLimiter` + Zod + `chatRepository.js:234-310` block invalid/pending/buyer-accepted offers; **Part C fix** added per-user WebSocket rate limiters (`20 offers / 15m`, `30 msgs / 60s`), `1..500000` amount bounds, and block checks in `server/socket.js:10-23,121,228-244,318-336`. |
| 9 | **Double deal confirmation & double `dealsCount` race** (parallel `POST /api/deals/:id/confirm` or `confirm_deal` socket race) | **Blocked (409 / Mutex)** | `withListingLock` / PG `FOR UPDATE` serializes concurrent locks (`dealRepository.js:7-24,85-94`); **Part C fix** also added `safetyRepo.isBlockedBetween` enforcement in `dealController.js:11-23` & `socket.js:391-399`, verified in `api.vitest.test.js:206-226`. |
| 10 | **Brute-forcing 6-digit SAC Store pickup codes** (`PATCH /api/store/orders/:id/pickup`) | **Blocked (403 / 429)** | Restricted to `requireRole("merchant", "admin")` + `pickupVerifyUserLimiter` (`20 attempts / 5 min`, `storeRoutes.js:78-84`); single-use SHA-256 hashed codes (`storeRepository.js:277-332`). |
| 11 | **XSS in chat/listing text & `javascript:` avatar URLs** | **Blocked (Fixed avatar URL gap in Part C)** | Zero `dangerouslySetInnerHTML` / `innerHTML` in `client/src`; React JSX auto-escapes text nodes; `validateChatMessageText` filters phishing/spam (`textFilter.js:19-51`); **Part C fix** added `safeAvatarUrlSchema` (`https://`, `http://`, `/uploads/`) to `completeProfileSchema` & `updateUserProfileSchema` (`validators/schemas.js:5-16,30,56`), verified by `api.vitest.test.js`. |
| 12 | **Token theft via XSS (`localStorage`)** | **Blocked (httpOnly cookie)** | JWT issued exclusively in `httpOnly`, `SameSite` cookie (`server/middleware/auth.js:63-72`) with `7d` expiry; client removes legacy `localStorage` tokens (`AuthContext.jsx:34`). |
| 13 | **Listing / privilege mass-assignment & role spoof** (`role: "admin"` via `/complete-profile` or `PUT /users/:id`) | **Blocked (400 / Picked fields)** | `validate()` strips/rejects unknown fields via Zod and controllers explicitly destructure allowed profile fields (`authController.js:169-215`, `userController.js:68-120`). |
| 14 | **Client-side fabricated payment / personal UPI ID bypass** | **Fixed in Part C** | `UpiQrPayment.jsx:12` now reads `VITE_SAC_UPI_ID` instead of personal `8830653841@ybl`; `MessageThread.jsx:264-272` no longer fabricates a `"Ready for Pickup"` QR pass if `storeApi.createOrder` fails. |
| 15 | **Banned account reuse & blocked-user evasion** | **Blocked (403)** | `authenticateJWT` (`auth.js:94-101`), `googleVerify` (`authController.js:81-87`), and `socket.js:71-73` reject banned users (`403 ACCOUNT_BANNED`); blocked pairs cannot view each other's listings or send messages/offers/confirmations (`phase8.test.mjs`). |

---

## 4. Final Verification Run (After All Part C Fixes)

- `server`: `npm test` (`vitest run`) — **5/5 passed** (`tests/api.vitest.test.js`).
- `server`: `npm run test:phases` (`phase2`, `phase3`, `phase4`, `phase6`, `phase7`, `phase8`) — **all passed (`exit 0`)**.
- `client`: `npm run build` (`vite build`) — **succeeded (`10.30s`)**.
- `client`: `npx playwright test` (mocked API via Chrome) — **2/2 E2E smoke tests passed (`14.6s`)**.
- `eslint`: **0 errors** across `server/**/*.js`, `UpiQrPayment.jsx`, and `MessageThread.jsx` (21 pre-existing unused-var warnings remain in `MessageThread.jsx`).

---

## 5. Final Recommendation: **CONDITIONAL GO**

**Verdict:** **GO for staging & controlled public launch**, **ONLY AFTER** completing the operational cutover items in [`docs/LAUNCH_CHECKLIST.md`](LAUNCH_CHECKLIST.md):

1. **Must complete before pointing students at production:**
   - Provision Supabase PostgreSQL (`DB_DRIVER=pg`), apply `server/db/schema.sql`, test a backup/restore drill, and switch off JSON file storage (`campus_db.json` is single-instance local dev only).
   - Rotate all local `.env` secrets (`JWT_SECRET`, `STORE_PASS`, Google OAuth, Razorpay `rzp_live_*` + webhook secret, `VITE_SAC_UPI_ID`, `TURNSTILE_SECRET_KEY`).
   - Run a ₹1 live Razorpay end-to-end payment + webhook + pickup verification test in production.
2. **Remaining non-blocking technical debt (low risk):**
   - Clean up legacy unused files (`ProfileSetupScreen.jsx`, `server/models/*`, `server/server_log.txt`) and legacy `tn_prod_*` seed IDs in `server/data/store.js` when retiring JSON mode.
   - Replace remaining startup `console.log`/`console.error` calls with `logger` and resolve the 21 unused-variable warnings in `MessageThread.jsx` / `ProfileView.jsx`.
   - Note that the in-memory WebSocket rate-limit map (`socketWindows` in `server/socket.js`) protects single-instance deployments; if scaling Node horizontally across multiple pods, back Socket.io & `express-rate-limit` with a shared Redis adapter/store.

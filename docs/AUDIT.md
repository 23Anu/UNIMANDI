# UniMandi Pre-Launch Security & Codebase Audit (`docs/AUDIT.md`)

**Branch:** `launch-hardening`  
**Audit Date:** 2026-12-07  
**Scope:** Full-stack audit of `/server` (Node.js + Express + Socket.io + JSON DB) and `/client` (React 18 + Vite + Tailwind CSS). No application source code was modified during Phase 0.

---

## 1. API Route Inventory & Authorization Audit

Global API rate limiters exist in `server/server.js:42-57` (`globalLimiter`: 300 req / 15 min on `/api`; `authLimiter`: 40 req / 15 min on `/api/auth`), and `cors({ origin: "*" })` is set at `server/server.js:37`. **No authentication middleware (`verifyToken` / `requireRole`) exists anywhere in the backend.**

| Method | Full Path | Route Definition | Controller | Auth Required? | Ownership / Role Check? | Trusts Client `userId` / Body / Query? | Key Risks |
|---|---|---|---|---|---|---|---|
| `GET` | `/api/health` | `server/server.js:69` | inline | No (Public) | N/A | No | Exposes `supabaseConfigured` boolean (`server/server.js:75`). |
| `POST` | `/api/auth/google-verify` | `server/routes/authRoutes.js:13` | `server/controllers/authController.js:18` | Public (login) | N/A | Verifies Google ID token (`credential`) | **High:** No college domain restriction (`ALLOWED_EMAIL_DOMAINS`); sets `isVerified: false` for new users (`authController.js:73`). |
| `POST` | `/api/auth/store-login` | `server/routes/authRoutes.js:16` | `server/controllers/authController.js:144` | Public (login) | N/A | Trusts `passcode` | **Critical:** Falls back to hardcoded default passcode `"SACSTORE2026"` (`authController.js:7`). |
| `GET` | `/api/auth/me` | `server/routes/authRoutes.js:19` | `server/controllers/authController.js:107` | **Yes** (manual `Bearer` parse) | Self (from JWT) | No (`decoded.id`) | Only route that verifies JWT, done inline rather than via reusable middleware. |
| `POST` | `/api/auth/complete-profile` | `server/routes/authRoutes.js:20` | `server/controllers/authController.js:127` | **No** | **No** | **YES** (`req.body.userId`, `authController.js:128`) | **Critical:** Unauthenticated + spreads `...profileData` directly onto user object (`authController.js:131`), enabling **privilege escalation** (`role: "merchant"`/`"admin"`, `isVerified: true`, `trustScore: 5`). |
| `GET` | `/api/auth/users` | `server/routes/authRoutes.js:21` | `server/controllers/authController.js:138` | **No** | **No** | No | **Critical:** Public PII dump (names, emails, phones, hostel rooms, roll numbers, addresses of all users). |
| `GET` | `/api/users/:id` | `server/routes/userRoutes.js:6` | `server/controllers/userController.js:3` | **No** | **No** | Uses `:id` param | **High:** Returns entire user record (`...user` at `userController.js:14`) including private phone, email, roomNo, fullAddress, and any sensitive fields. |
| `PUT` | `/api/users/:id` | `server/routes/userRoutes.js:7` | `server/controllers/userController.js:20` | **No** | **No** | Uses `:id` param (`userController.js:21`) | **Critical:** Anyone can overwrite any user's profile. Also **bug:** never calls `saveDB()`, so edits are lost on restart. |
| `GET` | `/api/users/:id/ratings` | `server/routes/userRoutes.js:8` | `server/controllers/userController.js:77` | No (Public) | N/A | Uses `:id` param | Exposes raw `fromUserId` / comments without validation. |
| `GET` | `/api/listings` | `server/routes/listingRoutes.js:13` | `server/controllers/listingController.js:4` | No (Public) | N/A | Query filters | Loads all listings into RAM and sorts in JS (`listingController.js:113`); does not filter out blocked users. |
| `GET` | `/api/listings/:id` | `server/routes/listingRoutes.js:14` | `server/controllers/listingController.js:118` | No (Public) | N/A | Uses `:id` param | Mutates `views` and writes entire JSON DB on every GET (`listingController.js:125-126`). |
| `POST` | `/api/listings` | `server/routes/listingRoutes.js:15` | `server/controllers/listingController.js:144` | **No** | **No** | **YES** (`req.body.userId`, `listingController.js:145`) | **Critical:** Unauthenticated listing creation; attacker can spoof `userId` to post as any user. |
| `PUT` | `/api/listings/:id` | `server/routes/listingRoutes.js:16` | `server/controllers/listingController.js:200` | **No** | **No** | Spreads `...req.body` (`listingController.js:209`) | **Critical:** Anyone can edit any listing, change `userId`/`price`/`status`. |
| `PATCH` | `/api/listings/:id/status` | `server/routes/listingRoutes.js:17` | `server/controllers/listingController.js:217` | **No** | **No** | Trusts `req.body.status` | **Critical:** Anyone can mark any listing `Sold` or `Rented Out`; no status enum validation. |
| `DELETE` | `/api/listings/:id` | `server/routes/listingRoutes.js:18` | `server/controllers/listingController.js:233` | **No** | **No** | Uses `:id` param | **Critical:** Anyone can delete any listing on the platform. |
| `GET` | `/api/chats` | `server/routes/chatRoutes.js:13` | `server/controllers/chatController.js:4` | **No** | **No** | **YES** (`req.query.userId`, `chatController.js:5`) | **Critical:** IDOR — passing `?userId=<target>` reads any user's private chats and messages. |
| `POST` | `/api/chats` | `server/routes/chatRoutes.js:14` | `server/controllers/chatController.js:38` | **No** | **No** | **YES** (`req.body.buyerId`, `chatController.js:39`) | **Critical:** Anyone can open or retrieve chats impersonating any `buyerId`. |
| `GET` | `/api/chats/:id/messages` | `server/routes/chatRoutes.js:15` | `server/controllers/chatController.js:123` | **No** | **No** | Uses `:id` param | **Critical:** IDOR — reads private chat, plus returns full unredacted `buyer` and `seller` user objects (`chatController.js:132-139`) including PII. |
| `POST` | `/api/chats/:id/messages` | `server/routes/chatRoutes.js:16` | `server/controllers/chatController.js:144` | **No** | **No** | **YES** (`req.body.senderId`, `chatController.js:146`) | **Critical:** Unauthenticated message injection; `senderId` spoofable; crashes with 500 if `text` is missing (`text.trim()` at `chatController.js:153`). |
| `POST` | `/api/chats/:id/offer` | `server/routes/chatRoutes.js:17` | `server/controllers/chatController.js:193` | **No** | **No** | **YES** (`req.body.offeredBy`, `chatController.js:195`) | **Critical:** Unauthenticated offer injection; no amount validation (accepts negative/`NaN`/0); overwrites existing active offers. |
| `POST` | `/api/chats/:id/offer/respond` | `server/routes/chatRoutes.js:18` | `server/controllers/chatController.js:246` | **No** | **No** | **YES** (`req.body.responderId`, `chatController.js:248`) | **Critical:** Offer proposer or third party can accept their own offer (`responderId` unchecked and spoofable). |
| `POST` | `/api/deals/:listingId/confirm` | `server/routes/dealRoutes.js:6` | `server/controllers/dealController.js:5` | **No** | **No** | **YES** (`req.body.userId`, `dealController.js:7`) | **Critical:** Anyone can confirm both buyer & seller sides by sending two requests with `buyerId` and `sellerId`, locking someone else's listing as `Sold`, plus setting arbitrary `agreedPrice`. No concurrency lock. |
| `GET` | `/api/store/products` | `server/routes/storeRoutes.js:13` | `server/controllers/storeController.js:21` | No (Public) | N/A | Query filters | Public catalog read (acceptable if intentional). |
| `POST` | `/api/store/products` | `server/routes/storeRoutes.js:14` | `server/controllers/storeController.js:39` | **No** | **No** (`merchant` role not checked) | Body fields | **Critical:** Any unauthenticated user can add fake products to the SAC Store. Missing `PUT`/`DELETE` product endpoints (edits/deletes in `StoreContext.jsx:251-259` are client-only). |
| `GET` | `/api/store/orders` | `server/routes/storeRoutes.js:15` | `server/controllers/storeController.js:67` | **No** | **No** | **YES** (`req.query.studentId`, `storeController.js:68`) | **Critical:** Unauthenticated access to all students' orders, roll numbers, pickup codes, and `qrDataPayload`s (enables pickup theft). |
| `POST` | `/api/store/create-payment-order` | `server/routes/storeRoutes.js:17` | `server/controllers/storeController.js:84` | **No** | **No** | **YES** (`req.body.studentId`, `req.body.totalAmount`, `storeController.js:85`) | **Critical:** Price tampering — server uses client-supplied `totalAmount` instead of recalculating from DB product prices. |
| `POST` | `/api/store/orders` | `server/routes/storeRoutes.js:16` | `server/controllers/storeController.js:135` | **No** | **No** | **YES** (`req.body.studentId`, `totalAmount`, `items`, `paymentId`, `razorpaySignature`) | **Critical:** Accepts any order as `"Paid & Verified"` without verifying `razorpaySignature` (`crypto` at `storeController.js:2` and `razorpaySignature` at `145` are unused!), trusts client prices, uses weak `Math.random()` 6-digit pickup code, no stock check before decrement. |
| `PATCH` | `/api/store/orders/:id/pickup` | `server/routes/storeRoutes.js:18` | `server/controllers/storeController.js:192` | **No** | **No** (`merchant` role not checked) | Body `pickupCode`/`qrPayload` | **Critical:** Any unauthenticated caller can mark any store order as picked up; no rate limit on brute-forcing 6-digit codes. |
| `POST` | `/api/ratings` | `server/routes/ratingRoutes.js:6` | `server/controllers/ratingController.js:3` | **No** | **No** | **YES** (`req.body.fromUserId`, `ratingController.js:4`) | **High:** Anyone can spam unlimited fake ratings for any user (`chats` imported at `ratingController.js:1` but deal completion is never checked); `rating` not bounded `1..5`. |
| `GET` | `/api/ratings/:userId` | `server/routes/ratingRoutes.js:7` | `server/controllers/ratingController.js:41` | No (Public) | N/A | Uses `:userId` param | **Bug:** `client/src/services/api.js:157` calls `/ratings/user/${userId}`, which hits `:userId` with literal `"user"`. |
| `POST` | `/api/safety/reports` | `server/routes/safetyRoutes.js:6` | `server/controllers/safetyController.js:3` | **No** | **No** | **YES** (`req.body.reporterId`, `safetyController.js:4`) | **High:** Unauthenticated; `reporterId` spoofable. **Bug:** `client/src/services/api.js:163` calls `/safety/report` (singular), returning 404; `ReportBlockModal.jsx:26-33` does not call the API at all. |
| `POST` | `/api/safety/users/:id/block` | `server/routes/safetyRoutes.js:7` | `server/controllers/safetyController.js:27` | **No** | **No** | **YES** (`req.body.currentUserId`, `safetyController.js:29`) | **High:** Unauthenticated; `currentUserId` spoofable; duplicates allowed. **Bug:** `client/src/services/api.js:168` calls `/safety/block/${targetUserId}` (mismatch -> 404). |
| `POST` | `/api/upload/single` | `server/routes/uploadRoutes.js:43` | inline Multer | **No** | **No** | File upload | **High:** Unauthenticated public file upload endpoint; disk storage exhaustion risk. |
| `POST` | `/api/upload/multiple` | `server/routes/uploadRoutes.js:58` | inline Multer | **No** | **No** | File upload | **High:** Unauthenticated public multi-file upload endpoint. |

---

## 2. Secrets, Credentials & Environment Configuration Audit

| Item | Location | Current State | Risk |
|---|---|---|---|
| Fallback `JWT_SECRET` | `server/controllers/authController.js:5` | `process.env.JWT_SECRET \|\| "unimandi_super_secret_jwt_key_2026"` | **Critical:** Hardcoded fallback allows forging valid JWTs for any user/role if env var is missing (and matches the value in local `server/.env:2`). |
| Fallback `STORE_PASS` | `server/controllers/authController.js:7` | `process.env.STORE_PASS \|\| "SACSTORE2026"` | **Critical:** Hardcoded weak default merchant passcode (`SACSTORE2026`) gives anyone full Store Operator access if `STORE_PASS` is unset. |
| Local `server/.env` | `server/.env:1-5` | Contains `JWT_SECRET=unimandi_super_secret_jwt_key_2026`, `GOOGLE_CLIENT_ID`, `RAZORPAY_KEY_ID` (`rzp_test_...`), `RAZORPAY_KEY_SECRET`. Ignored by `.gitignore:23`, not committed to git. | **Medium:** Rotate all keys before production; `STORE_PASS` and `ALLOWED_EMAIL_DOMAINS` are missing from `server/.env.example`. |
| Local `client/.env.local` | `client/.env.local:1-2` | Contains `VITE_GOOGLE_CLIENT_ID` and `VITE_RAZORPAY_KEY_ID`. Ignored by `.gitignore:17`. | **Low:** Public client IDs only, fine once rotated for production. |
| Hardcoded UPI VPA (Server) | `server/controllers/storeController.js:130` | `upiVpa: "unimandi.sac@icici"` | **Medium:** Hardcoded VPA instead of env var. |
| Hardcoded UPI ID (Client) | `client/src/components/common/UpiQrPayment.jsx:12-13` | `const UPI_ID = "8830653841@ybl"` | **High:** Personal phone-number UPI VPA hardcoded in client source (`upi://pay` QR goes to personal account). |
| Weak JWT Expiry | `server/controllers/authController.js:14` | `expiresIn: "30d"`, stored in `localStorage` (`client/src/context/AuthContext.jsx:51,68`) and `sessionStorage` (`AuthContext.jsx:31`). | **Medium:** Long 30-day token lifetime in `localStorage` (vulnerable to XSS exfiltration). |

---

## 3. Socket.io Authentication & Event Audit (`server/socket.js`)

Socket.io initializes at `server/socket.js:6-13` with `cors: { origin: "*" }` and **zero handshake authentication middleware**. Every event blindly trusts client-supplied IDs:

| Event | Location | Auth / Room Check? | Trusts Client ID? | Vulnerability |
|---|---|---|---|---|
| `connection` | `server/socket.js:15` | **No** (no JWT handshake check) | N/A | Any anonymous internet client can connect to Socket.io. |
| `register_user` | `server/socket.js:17-22` | **No** | **YES** (`userId`) | Any client can join `user_<victimId>` and eavesdrop on private `chat_notification` and `offer_notification` events. |
| `join_chat` | `server/socket.js:25-29` | **No** | No participant check | **Critical:** Any anonymous socket can join `chat_<anyId>` and receive live `new_message`, `offer_updated`, and `deal_status_updated` broadcasts. |
| `leave_chat` | `server/socket.js:32-36` | No | No | Leaves room `chat_<chatId>`. |
| `send_message` | `server/socket.js:39-101` | **No** | **YES** (`senderId`) | **Critical:** Unauthenticated message injection & sender impersonation; duplicates REST logic without auth. |
| `send_offer` | `server/socket.js:104-161` | **No** | **YES** (`offeredBy`) | **Critical:** Any socket can overwrite `chat.activeOffer` with arbitrary/negative amounts as any user. |
| `respond_offer` | `server/socket.js:164-224` | **No** | **YES** (`responderId`) | **Critical:** Any socket can accept/decline/counter an offer impersonating seller or buyer. |
| `confirm_deal` | `server/socket.js:227-308` | **No** | **YES** (`userId`) | **Critical:** Any socket can lock both sides of a deal and mark listings `Sold`/`Rented Out` without auth or DB transaction locking. |
| `typing` / `stop_typing` | `server/socket.js:311-317` | **No** | **YES** (`userId`, `userName`) | Unauthenticated room broadcast to `chat_<chatId>`. |

---

## 4. File Upload Paths & Validation Audit

1. **Upload Endpoints:** `POST /api/upload/single` (`server/routes/uploadRoutes.js:43-55`) and `POST /api/upload/multiple` (`server/routes/uploadRoutes.js:58-69`).
2. **Storage:** Local filesystem via `multer.diskStorage` to `server/uploads/` (`uploadRoutes.js:9-24`), served statically via `express.static` at `/uploads` (`server/server.js:60`). Ephemeral on Render/Railway redeploys.
3. **Current Validations (`uploadRoutes.js:26-38`):**
   - File size limit: `5 * 1024 * 1024` (5 MB per file, max 5 files on `/multiple`).
   - MIME type check: `file.mimetype.startsWith("image/")` (`uploadRoutes.js:27`) — **spoofable** via HTTP `Content-Type` header; no magic-byte inspection.
   - Filename extension: `path.extname(file.originalname) || ".jpg"` (`uploadRoutes.js:20`) — attacker can upload an `.svg` (stored XSS if served directly at `/uploads/*.svg`) or arbitrary extension while spoofing `image/png` MIME type.
   - No EXIF/GPS metadata stripping.
   - **No authentication** on either upload route (`server/routes/uploadRoutes.js:43,58`), and **no Multer error handler** (oversized/invalid files hit global 500 handler at `server/server.js:102-105` instead of 400).
4. **Client Usage:** `client/src/services/api.js:175-202` defines `uploadApi` (without sending `Authorization` header), though `PostItemModal.jsx` and `ProfileView.jsx` should be checked when wiring auth/Supabase Storage in Phases 1–2.

---

## 5. Inventory of `"Tanish"` References (to rename to `SacStore` / `MerchantDashboard`)

| File | Line(s) | Reference |
|---|---|---|
| `client/src/components/store/TanishStoreView.jsx` | Filename + `32, 178, 372` | Component `TanishStoreView` & comments `Official Tanish Store Header Banner`, `Student's Active Tanish Store Orders` |
| `client/src/components/store/TanishMerchantDashboard.jsx` | Filename + `24, 190` | Component `TanishMerchantDashboard` & placeholder `TN-849201` |
| `client/src/App.jsx` | `21-22, 206, 210, 212` | Imports & JSX usage of `TanishStoreView` / `TanishMerchantDashboard` + comment |
| `client/src/components/layout/MobileBottomNav.jsx` | `35` | Comment `{/* Tanish Store */}` |
| `client/src/context/StoreContext.jsx` | `9, 22, 35, 48, 186, 207, 241` | Product IDs `tn_prod_*`, comment `// Tanish Store Manager Verifies Order`, prefix `TN-${code}` |
| `server/controllers/storeController.js` | `201` | Prefix fallback ``o.pickupCode === `TN-${pickupCode}` `` |
| `server/data/store.js` | `256, 269, 282, 295, 312, 319, 330` | Seed IDs `tn_prod_1..4`, `pickupCode: "TN-849201"`, `qrDataPayload: "RENTIFY-TN-ORD101-USER3-VERIFIED-2026"` |
| `server/data/campus_db.json` | Seeded copies | Contains `tn_prod_1..4` and `TN-849201` |

---

## 6. Dead Code, Broken Wiring, `console.log`s, and TODOs

### Dead Code & Broken Wiring
- **Unused component:** `client/src/components/auth/ProfileSetupScreen.jsx` (166 lines) is never imported anywhere; replaced by `CompleteProfileScreen.jsx`.
- **Unused Mongoose schemas:** `server/models/User.js`, `server/models/Listing.js`, `server/models/Chat.js`, `server/models/Order.js` are never imported anywhere in `server/`.
- **Runtime crash in `Navbar.jsx`:** `client/src/components/layout/Navbar.jsx:29, 202, 207` destructures `registeredUsers` and `switchUser` from `useAuth()`, which are no longer exported by `client/src/context/AuthContext.jsx:119-129`. Clicking the navbar profile dropdown calls `registeredUsers.map(...)` on `undefined` -> runtime `TypeError`.
- **Route/client mismatches:**
  - `client/src/services/api.js:157` calls `/ratings/user/${userId}`, but `server/routes/ratingRoutes.js:7` listens on `/api/ratings/:userId`.
  - `client/src/services/api.js:163,168` calls `/safety/report` and `/safety/block/:id`, but `server/routes/safetyRoutes.js:6-7` listens on `/api/safety/reports` and `/api/safety/users/:id/block`.
  - `client/src/App.jsx:313-315` `RatingModal` `onSubmitRating` only runs `console.log("Rating submitted:", ratingData);` instead of calling `ratingApi.submitRating`.
  - `client/src/components/safety/ReportBlockModal.jsx:26-33` only sets local `isSubmitted` state; never calls `safetyApi`.
  - `client/src/components/store/TanishStoreView.jsx` / `StoreContext.jsx:160-183, 239-248, 251-259`: catches API failures and fabricates fake local orders/products (`KM-...`), masking backend errors; `updateStoreProduct` and `deleteStoreProduct` never call the backend.
- **Rules of Hooks violations (runtime crash risk):**
  - `client/src/components/chat/DealReceiptModal.jsx:32, 56` (`React.useState` called after `if (!isOpen || !chat) return null;`).
  - `client/src/components/chat/MessageThread.jsx:48-133` (15 `useState`/`useRef`/`useEffect` hooks called after early `return`).
- **Stale log file committed/left on disk:** `server/server_log.txt` (untracked/leftover log file).
- **TODOs / FIXMEs:** None found (`0` matches in `client/src` and `server`).

### `console.log` Statements
- `client/src/App.jsx:314` — `console.log("Rating submitted:", ratingData);`
- `client/src/services/socket.js:27, 35` — WebSocket connect/disconnect logs
- `server/server.js:64, 112, 113, 114` — Request & startup logs
- `server/config/db.js:12, 21` — DB status logs
- `server/config/supabase.js:14, 19` — Supabase status logs
- `server/controllers/authController.js:85, 93, 176` — Sign-in / registration logs (logs user emails)
- `server/controllers/storeController.js:15` — Razorpay init log
- `server/data/store.js:419, 422` — JSON DB load/create logs

---

## 7. ESLint & Prettier Baseline (Phase 0 Tooling)

Added root `.editorconfig`, `.prettierrc`, `.prettierignore`, `eslint.config.js`, and root `package.json` (`npm run lint`, `npm run format:check`).

- **ESLint (`npm run lint`):** **194 problems (37 errors, 157 warnings)** across `client/src` and `server/`:
  - **20 `react-hooks/rules-of-hooks` errors:** `DealReceiptModal.jsx` (1 error at line 56) and `MessageThread.jsx` (19 errors across lines 50–133).
  - **10 `react/no-unescaped-entities` errors:** `LoginScreen.jsx:157`, `ChatDrawer.jsx:108` (4), `MessageThread.jsx:531` (2), `UpiQrPayment.jsx:150`, `ReportBlockModal.jsx:52` (2), `TanishMerchantDashboard.jsx:171`.
  - **7 `no-empty` errors:** `TanishMerchantDashboard.jsx:73`, `AuthContext.jsx:43`, `ChatContext.jsx:267`, `ListingsContext.jsx:101,107`, `StoreContext.jsx:111,117`.
  - **157 warnings:** Unused imports/variables (`no-unused-vars`, including unused `crypto` & `razorpaySignature` in `server/controllers/storeController.js:2,145` and unused `chats` in `server/controllers/ratingController.js:1`), plus 4 `react-hooks/exhaustive-deps` warnings (`ChatDrawer.jsx:28`, `ChatContext.jsx:166`, `ListingsContext.jsx:20,69`).
- **Prettier (`npm run format:check`):** Formatting differences in **68 files**.

---

## 8. Risk-Ranked Fix List

### 🔴 Critical (Must fix before any public traffic — Phases 1, 2, 3)
1. **No authentication / authorization middleware on API routes** — All mutating and private read routes (listings, chats, offers, deals, users, store products/orders, ratings, safety, uploads) are open to unauthenticated callers (`server/routes/*.js`).
2. **Client-spoofable identity (`userId` / `senderId` / `buyerId` / `offeredBy` / `responderId` / `studentId`)** — All controllers read the acting user ID from `req.body` or `req.query` instead of a verified `req.user.id`.
3. **Privilege escalation & mass assignment** — `POST /api/auth/complete-profile` (`authController.js:131`) and `PUT /api/listings/:id` (`listingController.js:209`) spread unvalidated `req.body`, allowing any attacker to elevate `role` to `"merchant"`/`"admin"` or hijack listings.
4. **Public PII exposure (`GET /api/auth/users`, `GET /api/users/:id`, `GET /api/chats/:id/messages`, `GET /api/store/orders`)** — Leaks phone numbers, emails, hostel rooms, roll numbers, and active order pickup QR payloads.
5. **Hardcoded secrets / default credentials** — Fallback `JWT_SECRET` (`authController.js:5`) and `STORE_PASS = "SACSTORE2026"` (`authController.js:7`); no startup failure in `NODE_ENV=production`.
6. **Payment & order tampering (`storeController.js:84-222`)** — Server trusts client `totalAmount`, never verifies `razorpaySignature`, lacks a Razorpay webhook, trusts unverified UPI QR claims (`UpiQrPayment.jsx:12` also has a personal UPI ID), decrements stock non-atomically, and uses guessable `Math.random()` 6-digit pickup codes without verification rate limits.
7. **Unauthenticated Socket.io (`server/socket.js`)** — No JWT verification in handshake; any socket can join any `chat_<id>` or `user_<id>` room and forge messages, offers, or deal confirmations.
8. **Non-transactional deal locking (`dealController.js:5-104`, `socket.js:227-308`)** — Concurrent confirmations can double-sell; no check that `userId` is actually buyer/seller or that a deal cannot be confirmed twice.
9. **Ephemeral JSON file DB (`server/data/store.js`)** — `campus_db.json` does not survive container redeploys/scaling and has no transaction/locking guarantees.

### 🟠 High (Fix in Phases 1, 2, 4, 8)
10. **No college email domain enforcement** — `POST /api/auth/google-verify` (`authController.js:18-44`) accepts any Google account worldwide.
11. **Missing input validation (`zod`) & inconsistent error responses** — Controllers crash on malformed input (e.g. `text.trim()` when `text` is omitted at `chatController.js:153`).
12. **Unrestricted CORS (`origin: "*"`) & missing security headers (`helmet`)** — `server/server.js:37` and `server/socket.js:8`.
13. **Unauthenticated & SVG-vulnerable local file uploads (`server/routes/uploadRoutes.js`)** — Trusts `file.mimetype` and `originalname` extension, no magic-byte check, no EXIF stripping, stored on local disk.
14. **Rules of Hooks runtime bugs** — `MessageThread.jsx:48-133` and `DealReceiptModal.jsx:56` call hooks after early returns; `Navbar.jsx:202` calls `.map` on `undefined` `registeredUsers`.
15. **Ratings & Safety bypass / broken wiring** — `submitRating` never verifies a completed deal or prevents duplicate ratings (`ratingController.js:3`); client `api.js` URLs for ratings & safety don't match server routes; `App.jsx` and `ReportBlockModal.jsx` don't call the APIs.
16. **Insecure offer rules** — Offers have no positive bounds, no 24h expiry, allow offers on Sold/Rented items, and allow buyers/third parties to accept their own offers.

### 🟡 Medium (Fix in Phases 1, 4, 5, 6, 7, 8)
17. **JWT stored in `localStorage` with 30-day TTL** — Needs reduction to 7 days (and ideally `httpOnly`, `Secure`, `SameSite` cookie if approved).
18. **`updateUserProfile` missing `saveDB()`** (`userController.js:49-74`) — Profile updates vanish on restart.
19. **Leftover `"Tanish"` branding and `"RENTIFY"`/`"KM"` prefixes** across client & server (`TanishStoreView`, `TanishMerchantDashboard`, `tn_prod_*`, `TN-*`).
20. **Client-side silent fallbacks masking API failures** — `AuthContext.jsx:95-99` and `StoreContext.jsx:160-183` fabricate success/local orders when backend calls fail.
21. **Privacy exposure pre-deal** — Phone numbers and hostel room numbers exposed before deal confirmation.
22. **No pagination / full-table JS sorting** on `GET /api/listings` (`listingController.js:113`) and chat messages (`chatController.js:140`).
23. **No CAPTCHA on signup** and no account deletion flow.

### 🟢 Low (Fix in Phases 0–9)
24. **Dead code cleanup** — Unused `ProfileSetupScreen.jsx`, unused `server/models/*.js`, leftover `server/server_log.txt`, 157 ESLint unused-var/hook-deps warnings, and 68 unformatted files.
25. **Direct `console.log` calls** — Replace with structured logging (`pino`) with request IDs in Phase 9.
26. **Missing SEO/PWA/observability** — Manifest, service worker, Sentry, analytics, automated tests (`vitest`/`supertest`/Playwright), and CI/CD.

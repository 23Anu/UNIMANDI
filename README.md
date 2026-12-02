<p align="center">
  <img src="./client/public/logo.png" width="80" alt="UniMandi Logo" />
</p>

<h1 align="center">UNIMANDI</h1>
<h3 align="center">Buy · Sell · Rent · Connect — The Campus Peer-to-Peer Marketplace & SAC Store</h3>

<p align="center">
  <img src="https://img.shields.io/badge/React-18.3-blue?logo=react" />
  <img src="https://img.shields.io/badge/Vite-5.4-646CFF?logo=vite&logoColor=white" />
  <img src="https://img.shields.io/badge/Tailwind%20CSS-3.4-06B6D4?logo=tailwindcss&logoColor=white" />
  <img src="https://img.shields.io/badge/Node.js-ES%20Modules-green?logo=nodedotjs" />
  <img src="https://img.shields.io/badge/Express-4.19-000000?logo=express" />
  <img src="https://img.shields.io/badge/Socket.io-Realtime-black?logo=socketdotio" />
  <img src="https://img.shields.io/badge/Razorpay%20%26%20UPI-Payments-blue?logo=razorpay" />
  <img src="https://img.shields.io/badge/Google%20OAuth-2.0-red?logo=google" />
</p>

---

## 📋 Abstract

**UniMandi** is a full-stack, real-time peer-to-peer marketplace and campus essentials store designed exclusively for college campus ecosystems. It solves the recurring problem of students struggling to find, buy, sell, and rent academic resources — textbooks, lab equipment, electronics, calculators, drafting kits, and daily-use items — within their own campus community.

Unlike generic classifieds (OLX, Facebook Marketplace), UniMandi is hyper-localized to a single campus. It introduces a **trust-first architecture** where students sign in via **Google OAuth 2.0**, negotiate transparently through a built-in real-time offer and two-sided deal-lock protocol, and settle payments digitally via **Razorpay** or **instant scannable UPI QR codes**.

The platform comprises two integrated transactional engines:

1. **Peer-to-Peer Campus Marketplace (C2C)** — Students post items for rent or sale with multi-image uploads, browse smart branch/year-ranked feeds, negotiate prices in real-time Socket.io chat, lock two-sided deals with mutual confirmation, and generate digital deal receipts with post-deal peer ratings.
2. **UniMandi SAC Campus Store (B2C)** — An official Student Activity Center stationery & essentials pre-order system where students browse products, pay via Razorpay or UPI QR, and receive a **QR-code Pickup Pass (`UM-XXXXXX`)** verified on a dedicated **Store Operator Merchant Dashboard**.

---

## 🏗️ System Architecture

```
┌──────────────────────────────────────────────────────────────────────────┐
│                     CLIENT (React 18 + Vite + Tailwind)                  │
│                                                                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐ │
│  │ AuthContext  │  │ListingsCtx   │  │ ChatContext  │  │ StoreContext │ │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘ │
│         └─────────────────┴─────────────────┴─────────────────┘         │
│                                    │                                     │
│             API Service Layer (REST fetch + Socket.io client)            │
│   Google OAuth (@react-oauth/google) · Razorpay SDK · UPI QR (qrcode)    │
└────────────────────────────────────┬─────────────────────────────────────┘
                                     │ HTTP / WebSocket
┌────────────────────────────────────┴─────────────────────────────────────┐
│                      SERVER (Node.js + Express 4)                        │
│                                                                          │
│  Routes (9 modules): /auth · /users · /listings · /chats · /deals        │
│                      /ratings · /safety · /store · /upload               │
│                                                                          │
│  Middleware: JWT Auth · Rate Limiting (300/15m) · CORS · Multer (5MB)    │
│                                                                          │
│  Adaptive Persistence Layer:                                             │
│  ┌─────────────────────┐  ┌──────────────────┐  ┌─────────────────────┐ │
│  │ Campus JSON Engine  │  │ MongoDB Atlas    │  │ Supabase Postgres   │ │
│  │ (Default / Fallback)│  │ (Optional)       │  │ (Optional)          │ │
│  └─────────────────────┘  └──────────────────┘  └─────────────────────┘ │
│                                                                          │
│  External & Real-Time Services:                                          │
│  Google Auth ID Verify · Razorpay Orders/HMAC · Socket.io Gateway        │
└──────────────────────────────────────────────────────────────────────────┘
```

---

## 🧩 Technical Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Frontend** | React 18.3 + Vite 5.4 | Fast SPA with HMR and Vite `/api` dev proxy |
| **Styling** | Tailwind CSS 3.4 + CSS Custom Properties | Swiss Monochrome & Electric Orange (`#FF5A1F`) design system |
| **State Management** | React Context API (4 providers) | `AuthContext`, `ListingsContext`, `ChatContext`, `StoreContext` |
| **Authentication** | Google OAuth 2.0 (`@react-oauth/google`) + Store Passcode | Student Google login + SAC Store Operator passcode login |
| **Payments** | Razorpay Checkout.js + `qrcode.react` UPI QR | Razorpay orders/HMAC verification + instant UPI deep-link QR (`upi://pay`) |
| **Real-time** | Socket.io 4.8 (client + server) | Live chat, price offers, deal locks, typing indicators, live activity feed |
| **Backend** | Node.js (ES Modules) + Express 4.19 | RESTful API across 9 route modules + unified static `dist` serving |
| **Auth Tokens** | JSON Web Tokens (`jsonwebtoken`) | Stateless 30-day JWT session management |
| **Database** | Persistent Campus JSON Engine (`campus_db.json`) | Zero-config disk-synced store with optional MongoDB (`mongoose`) & Supabase |
| **File Uploads** | Multer 2.3 | Local image storage (`server/uploads`, max 5 MB, up to 5 images/listing) |
| **Security** | `express-rate-limit`, `cors`, `bcryptjs` | IP rate limiting, CORS, and input safeguards |
| **Icons** | Lucide React | Consistent vector iconography |

---

## 🔑 Core Features & Technical Depth

### 1. Dual Authentication — Student Google OAuth 2.0 & Store Operator Login
```
Student Flow:
  Google Sign-In → ID Token → POST /api/auth/google-verify
    → google-auth-library verifyIdToken()
      → Upsert user in DB → Issue 30-day JWT
        → First-time users complete academic & hostel profile (CompleteProfileScreen)

Store Operator Flow:
  Store Passcode → POST /api/auth/store-login (validated against STORE_PASS)
    → Issue merchant JWT → Opens SAC Merchant Dashboard
```
- **Zero-password student onboarding** via Google Identity Services.
- **Complete Profile flow** captures academic branch, year/semester, roll number, phone, and campus hostel/pickup details.
- **Role-aware routing** automatically opens the SAC Merchant Dashboard when logged in as a store operator.

---

### 2. Marketplace Listings Engine & Smart Relevance Scoring
```javascript
// Computed per-request in server/controllers/listingController.js
relevanceScore = 0;
if (userBranch && (listing.targetBranch === userBranch || listing.targetBranch === "All Branches")) relevanceScore += 50;
if (userYear && (listing.targetYear === userYear || listing.targetYear === "All Years"))         relevanceScore += 30;
if (seller?.isVerified)  relevanceScore += 15;
if (seller?.trustScore)  relevanceScore += seller.trustScore * 2;
```
- **Multi-dimensional filtering**: Category, subcategory, listing type (`Rent` / `Sell`), price range (`minPrice`–`maxPrice`), status, location, gender target, and keyword search.
- **Multi-image upload**: Up to 5 listing images via Multer (`/api/upload/multiple`).
- **Real-time feed updates**: New listings and live activity events broadcast immediately via Socket.io (`LiveActivityTicker`, `LiveActivityToast`).
- **Status lifecycle**: `Available` → `Sold` / `Rented Out`.

---

### 3. Real-Time Chat, Price Negotiation & Two-Sided Deal Lock
```
Buyer                                    Seller
  │  1. Start Chat on Listing               │
  │────────────────────────────────────────►│
  │  2. Live Messages + Typing + QuickReply │
  │◄───────────────────────────────────────►│
  │  3. Price Offer (₹ amount + note)       │
  │────────────────────────────────────────►│
  │  4. Accept / Decline / Counter Offer    │
  │◄────────────────────────────────────────│
  │  5. Two-Sided Deal Confirmation         │
  │────────► [Both Parties Confirm] ◄───────│
  │  6. Deal Receipt + Razorpay / UPI QR    │
  │  7. Mutual Peer Rating (Trust Score)    │
  └─────────────────────────────────────────┘
```
- **Offer State Machine**: `pending` → `accepted` / `declined` / `countered`.
- **Two-Sided Deal Lock**: Both buyer and seller must independently confirm (`POST /api/deals/:listingId/confirm`) before the listing is marked `Sold` / `Rented Out` and deal counters increment.
- **Digital Deal Receipt (`DealReceiptModal`)**: Displays deal ID, savings breakdown, Razorpay or UPI QR payment completion, and a direct trigger for post-deal ratings.

---

### 4. Payments — Razorpay & Instant UPI QR (`UpiQrPayment`)
- **Razorpay Integration**: Server-side order creation (`POST /api/store/create-payment-order`) and HMAC-SHA256 payment signature verification (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`).
- **UPI QR Payment Component (`UpiQrPayment.jsx`)**: Generates a live scannable `upi://pay?...` QR code using `qrcode.react` with one-tap UPI ID copy and payment confirmation for PhonePe / GPay / Paytm.

---

### 5. UniMandi SAC Campus Store & QR Pickup Pass
- **Catalog & Cart**: Browse official campus stationery, drawing sheets, lab manuals, calculators, and exam kits (`TanishStoreView.jsx`).
- **QR Pickup Pass (`PickupPassModal.jsx`)**: Completed orders generate a 6-digit pickup code (`UM-XXXXXX`) and scannable QR payload (`UNIMANDI-SAC-...`).
- **Merchant Dashboard (`TanishMerchantDashboard.jsx`)**: Store operators manage inventory, view incoming orders, and verify/complete pickups via `PATCH /api/store/orders/:id/pickup`.

---

### 6. Trust, Safety & Rate Limiting
| Feature | Implementation |
|---------|----------------|
| **Trust Score & Peer Reviews** | 5-point rating aggregation across completed deals (`RatingModal`) |
| **Reporting & Blocking** | Report suspicious listings/users and block users (`ReportBlockModal`) |
| **Rate Limiting** | `express-rate-limit`: 300 req / 15 min on `/api`, 40 req / 15 min on `/api/auth` |
| **Upload Guardrails** | Image-only MIME filter with 5 MB per-file cap |

---

### 7. Adaptive Persistence Layer
UniMandi starts with zero external database setup while supporting cloud databases when configured:
1. **MongoDB Atlas** (optional, via `MONGODB_URI` in `server/.env`)
2. **Supabase** (optional, via `SUPABASE_URL` + `SUPABASE_KEY` / `SUPABASE_SERVICE_ROLE_KEY`)
3. **Persistent Campus JSON Engine** (default — `server/data/campus_db.json` with in-memory reads and automatic disk persistence via `saveDB()`)

---

## 📁 Project Structure

```
UNIMANDAI/
├── client/                               # React Frontend (Vite + Tailwind CSS)
│   ├── public/                           # Static assets (logo.png, unimandi-logo.png)
│   ├── src/
│   │   ├── components/
│   │   │   ├── auth/                     # LoginScreen, CompleteProfileScreen, ProfileSetupScreen
│   │   │   ├── chat/                     # ChatDrawer, MessageThread, QuickReplies, DealReceiptModal
│   │   │   ├── common/                   # Badge, EmptyState, FloatingChatButton, Modal, ToastContainer, UpiQrPayment
│   │   │   ├── feed/                     # HeroBanner, LiveActivityTicker, LiveActivityToast, CategoryBar, SearchFilterBar, ListingCard, InFeedSellBanner
│   │   │   ├── item/                     # ItemDetailModal, SellerCard
│   │   │   ├── layout/                   # Navbar, MobileBottomNav, Footer
│   │   │   ├── post/                     # PostItemModal
│   │   │   ├── profile/                  # ProfileView, MyListingsTabs, RatingModal
│   │   │   ├── safety/                   # ReportBlockModal
│   │   │   └── store/                    # TanishStoreView, PickupPassModal, TanishMerchantDashboard
│   │   ├── context/
│   │   │   ├── AuthContext.jsx           # Google OAuth, store operator login, JWT session
│   │   │   ├── ListingsContext.jsx       # Marketplace CRUD, filters, relevance feed
│   │   │   ├── ChatContext.jsx           # Real-time Socket.io chat, offers, deal locks
│   │   │   └── StoreContext.jsx          # SAC Store catalog, cart, Razorpay/UPI orders
│   │   ├── data/
│   │   │   └── seedListings.js           # Categories, branches, campus locations, constants
│   │   ├── services/
│   │   │   ├── api.js                    # REST API client (8 modules)
│   │   │   └── socket.js                 # Socket.io client singleton
│   │   ├── App.jsx                       # Root application shell & view routing
│   │   ├── index.css                     # Global styles & Tailwind entry
│   │   └── main.jsx                      # Entry point & Context/OAuth providers
│   ├── index.html                        # HTML shell + Razorpay Checkout.js SDK
│   ├── tailwind.config.js                # Custom color tokens & typography config
│   ├── vite.config.js                    # Vite dev server (port 3000) & /api proxy -> :5000
│   ├── vercel.json                       # SPA rewrite rules for Vercel deployment
│   ├── .env.example                      # Production client env template
│   └── package.json
│
├── server/                               # Node.js Backend (Express + Socket.io)
│   ├── config/
│   │   ├── db.js                         # Optional MongoDB connection
│   │   └── supabase.js                   # Optional Supabase client
│   ├── controllers/
│   │   ├── authController.js             # Google ID token verification, store login, JWT, profile
│   │   ├── chatController.js             # Chats, messages, offers, accept/decline/counter
│   │   ├── dealController.js             # Two-sided deal confirmation & chat receipts
│   │   ├── listingController.js          # Listing CRUD, filters, campus relevance scoring
│   │   ├── ratingController.js           # Peer review submission & trust score aggregation
│   │   ├── safetyController.js           # Reports & user blocking
│   │   ├── storeController.js            # SAC Store catalog, Razorpay orders, QR pickup verification
│   │   └── userController.js             # User profile & ratings retrieval
│   ├── data/
│   │   ├── campus_db.json                # Persistent JSON database
│   │   └── store.js                      # In-memory store & atomic saveDB()
│   ├── models/                           # Mongoose schemas (Chat, Listing, Order, User)
│   ├── routes/                           # 9 Express Router modules (incl. uploadRoutes)
│   ├── uploads/                          # Multer local image uploads
│   ├── server.js                         # Express app, rate limiters, static dist serving
│   ├── socket.js                         # Socket.io real-time gateway
│   ├── .env.example                      # Server env template
│   └── package.json
│
├── .gitignore
└── README.md
```

---

## 🔧 API Endpoints

### Health
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Server health, uptime, Socket.io & Supabase status |

### Authentication & Users
| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/auth/google-verify` | Verify Google ID token, upsert user, return 30-day JWT |
| `POST` | `/api/auth/store-login` | Authenticate SAC Store Operator using passcode |
| `GET` | `/api/auth/me` | Get authenticated user from Bearer JWT |
| `POST` | `/api/auth/complete-profile` | Complete student academic/hostel onboarding |
| `GET` | `/api/auth/users` | List registered users (sanitized) |
| `GET` | `/api/users/:id` | Get user profile |
| `PUT` | `/api/users/:id` | Update user profile |
| `GET` | `/api/users/:id/ratings` | Get ratings for a user |

### Marketplace Listings
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/listings` | Query listings with filters & branch/year relevance sorting |
| `GET` | `/api/listings/:id` | Get listing details by ID |
| `POST` | `/api/listings` | Create a new listing |
| `PUT` | `/api/listings/:id` | Update listing details |
| `PATCH` | `/api/listings/:id/status` | Update listing status (`Available`, `Sold`, `Rented Out`) |
| `DELETE` | `/api/listings/:id` | Delete a listing |

### Chat, Negotiation & Deals
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/chats?userId=` | Get all conversations for a user |
| `POST` | `/api/chats` | Start or retrieve existing chat for a listing |
| `GET` | `/api/chats/:id/messages` | Fetch messages in a chat |
| `POST` | `/api/chats/:id/messages` | Send a message |
| `POST` | `/api/chats/:id/offer` | Submit a price offer |
| `POST` | `/api/chats/:id/offer/respond` | Accept, decline, or counter an active offer |
| `POST` | `/api/deals/:listingId/confirm` | Confirm & lock deal (two-sided confirmation) |

### SAC Campus Store & Payments
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/store/products` | Browse SAC Store catalog |
| `POST` | `/api/store/products` | Add a store product (merchant) |
| `GET` | `/api/store/orders` | List store orders |
| `POST` | `/api/store/create-payment-order` | Create a Razorpay payment order |
| `POST` | `/api/store/orders` | Place confirmed order & generate QR Pickup Pass |
| `PATCH` | `/api/store/orders/:id/pickup` | Verify QR / 6-digit pickup code at counter |

### Ratings, Safety & Uploads
| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/ratings` | Submit peer deal rating |
| `GET` | `/api/ratings/:userId` | Get aggregated trust score & reviews |
| `POST` | `/api/safety/reports` | Report a listing or user |
| `POST` | `/api/safety/users/:id/block` | Block a user |
| `POST` | `/api/upload/single` | Upload a single image (`image` field, max 5 MB) |
| `POST` | `/api/upload/multiple` | Upload up to 5 images (`images` field, max 5 MB each) |

---

## 🚀 Quick Start

### Prerequisites
- **Node.js** ≥ 18.x
- **npm** ≥ 9.x
- **Google Cloud OAuth 2.0 Client ID** (for student login)
- **Razorpay Test/Live Keys** *(optional — falls back smoothly / supports UPI QR)*

### 1. Clone & Install
```bash
git clone https://github.com/23Anu/UNIMANDI.git
cd UNIMANDI

# Install backend dependencies
cd server && npm install

# Install frontend dependencies
cd ../client && npm install
```

### 2. Configure Environment Variables

**Backend (`server/.env`)**:
```env
PORT=5000
JWT_SECRET=your_jwt_secret_key_here
GOOGLE_CLIENT_ID=your_google_client_id.apps.googleusercontent.com

# Optional Store Operator Passcode (defaults to SACSTORE2026 if omitted)
STORE_PASS=SACSTORE2026

# Optional Cloud Databases (uses server/data/campus_db.json if omitted)
MONGODB_URI=
SUPABASE_URL=
SUPABASE_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# Optional Razorpay Gateway
RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxx
RAZORPAY_KEY_SECRET=your_razorpay_key_secret
```

**Frontend (`client/.env.local`)**:
```env
VITE_GOOGLE_CLIENT_ID=your_google_client_id.apps.googleusercontent.com
VITE_RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxx

# Leave unset in local development to use Vite's /api proxy to localhost:5000
# VITE_API_BASE_URL=https://your-server-domain.onrender.com/api
# VITE_SOCKET_URL=https://your-server-domain.onrender.com
```

### 3. Run Development Servers
```bash
# Terminal 1 — Backend API & Socket.io (port 5000)
cd server && npm run dev

# Terminal 2 — Frontend Vite Dev Server (port 3000)
cd client && npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)** in your browser:
- **Student Tab**: Sign in with Google OAuth 2.0.
- **Store Operator Tab**: Sign in with your `STORE_PASS` passcode to open the SAC Merchant Dashboard.

### 4. Production Build (Unified or Split Deployment)
- **Unified Server**: Build the frontend (`cd client && npm run build`) and run `cd server && npm start` — Express serves `client/dist` alongside `/api` and Socket.io.
- **Split Deployment**: Deploy `client/` on **Vercel** (`client/vercel.json` handles SPA rewrites, set `VITE_API_BASE_URL` and `VITE_SOCKET_URL`) and `server/` on **Render / Railway**.

---

## 👨‍💻 Author

**Kartik Narkhede**  
National Institute of Technology, Pune  
Computer Engineering — 2nd Year  

---

<p align="center">
  <sub>Built with ❤️ for the campus community</sub>
</p>

-- =============================================================================
-- UniMandi Production PostgreSQL Schema (Supabase Postgres compatible)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── Status & Domain Enums ────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('student', 'merchant', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE listing_type AS ENUM ('Rent', 'Sell');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE listing_status AS ENUM ('Available', 'Reserved', 'Sold', 'Rented Out');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE offer_status AS ENUM ('pending', 'accepted', 'declined', 'countered', 'expired');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE message_type AS ENUM ('text', 'offer', 'system');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE message_status AS ENUM ('sent', 'delivered', 'read');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE order_status AS ENUM (
    'pending_payment',
    'paid',
    'ready',
    'picked_up',
    'cancelled',
    'refunded'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE payment_status AS ENUM (
    'pending_payment',
    'paid',
    'failed',
    'refunded'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE report_target_type AS ENUM ('listing', 'user', 'message');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE report_status AS ENUM ('Pending Review', 'Reviewed', 'Action Taken', 'Dismissed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── 1. Campuses ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS campuses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  email_domains TEXT[] NOT NULL DEFAULT '{}',
  city TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 2. Users ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID REFERENCES campuses(id) ON DELETE SET NULL,
  external_id TEXT UNIQUE,
  google_id TEXT,
  password_hash TEXT,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT NOT NULL DEFAULT '',
  college TEXT NOT NULL DEFAULT '',
  branch TEXT NOT NULL DEFAULT '',
  year TEXT NOT NULL DEFAULT '',
  semester TEXT NOT NULL DEFAULT '',
  roll_no TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  address_type TEXT NOT NULL DEFAULT 'Campus Hostel / Dorm',
  room_no TEXT NOT NULL DEFAULT '',
  building_name TEXT NOT NULL DEFAULT '',
  street_area TEXT NOT NULL DEFAULT '',
  landmark TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  pincode TEXT NOT NULL DEFAULT '',
  pickup_location TEXT NOT NULL DEFAULT '',
  full_address TEXT NOT NULL DEFAULT '',
  hostel TEXT NOT NULL DEFAULT '',
  role user_role NOT NULL DEFAULT 'student',
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_address_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_profile_complete BOOLEAN NOT NULL DEFAULT FALSE,
  avatar TEXT NOT NULL DEFAULT '',
  trust_score NUMERIC(3, 2) NOT NULL DEFAULT 5.00,
  deals_count INTEGER NOT NULL DEFAULT 0,
  token_version INTEGER NOT NULL DEFAULT 0,
  is_banned BOOLEAN NOT NULL DEFAULT FALSE,
  banned_reason TEXT NOT NULL DEFAULT '',
  banned_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_users_campus_id ON users(campus_id);

-- ── 3. Listings ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID REFERENCES campuses(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  external_id TEXT UNIQUE,
  type listing_type NOT NULL,
  category TEXT NOT NULL,
  subcategory TEXT NOT NULL DEFAULT 'General',
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  condition TEXT NOT NULL DEFAULT 'Good',
  price INTEGER NOT NULL CHECK (price > 0),
  rent_duration TEXT,
  location TEXT NOT NULL DEFAULT 'Campus / Hostel',
  status listing_status NOT NULL DEFAULT 'Available',
  gender_target TEXT NOT NULL DEFAULT 'Any',
  target_branch TEXT NOT NULL DEFAULT 'All Branches',
  target_year TEXT NOT NULL DEFAULT 'All Years',
  views INTEGER NOT NULL DEFAULT 0,
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  hidden_reason TEXT NOT NULL DEFAULT '',
  reserved_by_chat_id UUID,
  reserved_until TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE listings ADD COLUMN IF NOT EXISTS reserved_by_chat_id UUID;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS reserved_until TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_listings_status_category_created
  ON listings(status, category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_listings_campus_id ON listings(campus_id);
CREATE INDEX IF NOT EXISTS idx_listings_user_id ON listings(user_id);

-- ── 4. Listing Images (URLs only, stored in object storage) ──────────────────
CREATE TABLE IF NOT EXISTS listing_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_listing_images_listing_pos
  ON listing_images(listing_id, position ASC);

-- ── 5. Chats ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS chats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id TEXT UNIQUE,
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  final_amount INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_chats_listing_buyer UNIQUE (listing_id, buyer_id)
);

CREATE INDEX IF NOT EXISTS idx_chats_participants ON chats(buyer_id, seller_id, updated_at DESC);

-- ── 6. Messages ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id TEXT UNIQUE,
  client_id TEXT,
  chat_id UUID NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  sender_id UUID REFERENCES users(id) ON DELETE SET NULL,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  type message_type NOT NULL DEFAULT 'text',
  text TEXT NOT NULL,
  offer_amount INTEGER,
  is_final_price BOOLEAN NOT NULL DEFAULT FALSE,
  note TEXT NOT NULL DEFAULT '',
  status message_status NOT NULL DEFAULT 'sent',
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE messages ADD COLUMN IF NOT EXISTS client_id TEXT;

CREATE INDEX IF NOT EXISTS idx_messages_chat_created
  ON messages(chat_id, created_at ASC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_messages_chat_client_id
  ON messages(chat_id, client_id) WHERE client_id IS NOT NULL;

-- ── 6b. Web Push Subscriptions ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id);

-- ── 7. Offers ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id UUID NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  offered_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount > 0),
  counter_amount INTEGER,
  status offer_status NOT NULL DEFAULT 'pending',
  is_final_price BOOLEAN NOT NULL DEFAULT FALSE,
  note TEXT NOT NULL DEFAULT '',
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_offers_chat_status ON offers(chat_id, status, created_at DESC);

-- ── 8. Deals (Two-Sided Lock & Verified Handover Pass) ─────────────────────────
CREATE TABLE IF NOT EXISTS deals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id UUID NOT NULL UNIQUE REFERENCES chats(id) ON DELETE CASCADE,
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agreed_price INTEGER NOT NULL CHECK (agreed_price > 0),
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  razorpay_order_id TEXT UNIQUE,
  razorpay_payment_id TEXT,
  paid_at TIMESTAMPTZ,
  pass_code TEXT UNIQUE,
  pass_code_hash TEXT UNIQUE,
  pass_status TEXT,
  pass_issued_at TIMESTAMPTZ,
  qr_data_payload TEXT,
  redeemed_at TIMESTAMPTZ,
  redeemed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  refund_id TEXT,
  refund_reason TEXT,
  failed_redeem_attempts INTEGER NOT NULL DEFAULT 0,
  redeem_locked_until TIMESTAMPTZ,
  buyer_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  seller_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE deals ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid';
ALTER TABLE deals ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT UNIQUE;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS pass_code TEXT UNIQUE;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS pass_code_hash TEXT UNIQUE;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS pass_status TEXT;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS pass_issued_at TIMESTAMPTZ;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS qr_data_payload TEXT;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS redeemed_at TIMESTAMPTZ;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS redeemed_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS refund_id TEXT;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS refund_reason TEXT;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS failed_redeem_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS redeem_locked_until TIMESTAMPTZ;
ALTER TABLE deals DROP CONSTRAINT IF EXISTS deals_listing_id_key;

CREATE INDEX IF NOT EXISTS idx_deals_listing_id ON deals(listing_id);

-- ── 9. Ratings ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ratings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id TEXT UNIQUE,
  deal_listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  from_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating NUMERIC(2, 1) NOT NULL CHECK (rating >= 1 AND rating <= 5),
  tags TEXT[] NOT NULL DEFAULT '{}',
  comment TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_ratings_deal_from_user UNIQUE (deal_listing_id, from_user_id)
);

CREATE INDEX IF NOT EXISTS idx_ratings_to_user ON ratings(to_user_id, created_at DESC);

-- ── 10. Reports ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id TEXT UNIQUE,
  reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type report_target_type NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status report_status NOT NULL DEFAULT 'Pending Review',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reports_status_created ON reports(status, created_at DESC);

-- ── 11. Blocks ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS blocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_blocks_pair UNIQUE (blocker_id, blocked_id),
  CONSTRAINT chk_blocks_not_self CHECK (blocker_id <> blocked_id)
);

-- ── 12. SAC Store Products ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS store_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id TEXT UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price > 0),
  original_price INTEGER,
  in_stock BOOLEAN NOT NULL DEFAULT TRUE,
  stock_count INTEGER NOT NULL DEFAULT 0 CHECK (stock_count >= 0),
  unit TEXT NOT NULL DEFAULT 'piece',
  image TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  is_bestseller BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_products_category ON store_products(category);

-- ── 13. SAC Store Orders ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS store_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id TEXT UNIQUE,
  pickup_code TEXT UNIQUE,
  pickup_code_hash TEXT UNIQUE,
  razorpay_order_id TEXT UNIQUE,
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_name TEXT NOT NULL,
  student_roll TEXT NOT NULL DEFAULT '',
  student_branch TEXT NOT NULL DEFAULT '',
  total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
  status order_status NOT NULL DEFAULT 'pending_payment',
  status_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  pickup_slot TEXT NOT NULL DEFAULT 'Today, Counter Pickup (SAC Counter #2)',
  pickup_location TEXT NOT NULL DEFAULT 'UniMandi SAC Central Store Counter #2',
  qr_data_payload TEXT,
  payment_method TEXT NOT NULL DEFAULT 'Razorpay',
  payment_id TEXT NOT NULL DEFAULT '',
  payment_status payment_status NOT NULL DEFAULT 'pending_payment',
  cancel_reason TEXT,
  placed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  refunded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_orders_student_placed
  ON store_orders(student_id, placed_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_orders_pickup_hash
  ON store_orders(pickup_code_hash);

-- ── 13b. Razorpay Webhook Idempotency Log ────────────────────────────────────
CREATE TABLE IF NOT EXISTS razorpay_webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  order_id UUID REFERENCES store_orders(id) ON DELETE SET NULL,
  deal_id UUID REFERENCES deals(id) ON DELETE SET NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE razorpay_webhook_events
  ADD COLUMN IF NOT EXISTS deal_id UUID REFERENCES deals(id) ON DELETE SET NULL;

-- ── 14. SAC Store Order Items ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS store_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES store_orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES store_products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_order_items_order_id ON store_order_items(order_id);

-- ── 15. Saved Wishlist Items ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS wishlist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_wishlist_user_listing UNIQUE (user_id, listing_id)
);

CREATE INDEX IF NOT EXISTS idx_wishlist_user_created
  ON wishlist_items(user_id, created_at DESC);

-- ── Updated-At Trigger Helper ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'campuses', 'users', 'listings', 'listing_images', 'chats', 'messages',
    'offers', 'deals', 'ratings', 'reports', 'blocks', 'store_products',
    'store_orders', 'store_order_items'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON %I;', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at();',
      t, t
    );
  END LOOP;
END $$;

-- ── Row-Level Security (Deny PostgREST anon/authenticated direct access) ──────
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'campuses', 'users', 'listings', 'listing_images', 'chats', 'messages',
    'push_subscriptions', 'offers', 'deals', 'ratings', 'reports', 'blocks',
    'store_products', 'store_orders', 'razorpay_webhook_events',
    'store_order_items', 'wishlist_items'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', t);
  END LOOP;
END $$;

-- ID Photo Studio D1 Initial Schema
-- Matches docs/04-database-schema.md

CREATE TABLE IF NOT EXISTS staff_users (
  id TEXT PRIMARY KEY NOT NULL,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'photographer')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shop_settings (
  key TEXT PRIMARY KEY NOT NULL,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY NOT NULL,
  order_code TEXT NOT NULL UNIQUE,
  tracking_token TEXT NOT NULL UNIQUE,
  customer_phone TEXT NOT NULL,
  customer_name TEXT,
  customer_email TEXT,
  photo_spec_code TEXT NOT NULL,
  background_color TEXT NOT NULL CHECK (background_color IN ('WHITE', 'BLUE', 'ORIGINAL')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
  total_price INTEGER NOT NULL CHECK (total_price = quantity * unit_price),
  status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (
    status IN (
      'PENDING_REVIEW',
      'NEEDS_REVISION',
      'APPROVED_WAITING_CONFIRM',
      'AWAITING_PAYMENT',
      'PAYMENT_REPORTED',
      'PRINTING',
      'READY_FOR_PICKUP',
      'RESERVED_AT_SHOP',
      'COMPLETED',
      'CANCELLED',
      'EXPIRED'
    )
  ),
  revision_count INTEGER NOT NULL DEFAULT 0 CHECK (revision_count >= 0),
  max_revisions INTEGER NOT NULL CHECK (max_revisions >= revision_count),
  delivery_mode TEXT CHECK (
    delivery_mode IS NULL OR delivery_mode IN ('PREPAY_PRINT_NOW', 'PAY_AT_SHOP')
  ),
  approved_version_id TEXT REFERENCES order_photo_versions(id),
  disclaimer_accepted_at TEXT,
  payment_confirmed_at TEXT,
  payment_confirmed_by TEXT REFERENCES staff_users(id),
  expires_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_photo_versions (
  id TEXT PRIMARY KEY NOT NULL,
  order_id TEXT NOT NULL REFERENCES orders(id),
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  original_r2_key TEXT NOT NULL,
  thumb_r2_key TEXT NOT NULL,
  width INTEGER NOT NULL CHECK (width > 0),
  height INTEGER NOT NULL CHECK (height > 0),
  file_size INTEGER NOT NULL CHECK (file_size > 0),
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  client_warnings_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_reviews (
  id TEXT PRIMARY KEY NOT NULL,
  order_id TEXT NOT NULL REFERENCES orders(id),
  photo_version_id TEXT NOT NULL REFERENCES order_photo_versions(id),
  staff_id TEXT NOT NULL REFERENCES staff_users(id),
  decision TEXT NOT NULL CHECK (decision IN ('NEEDS_REVISION', 'APPROVED')),
  issue_tags_json TEXT NOT NULL DEFAULT '[]',
  comment TEXT,
  generated_prompt TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_events (
  id TEXT PRIMARY KEY NOT NULL,
  order_id TEXT NOT NULL REFERENCES orders(id),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('CUSTOMER', 'STAFF', 'SYSTEM')),
  actor_id TEXT,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_status_updated_at
  ON orders(status, updated_at);

CREATE INDEX IF NOT EXISTS idx_orders_customer_phone
  ON orders(customer_phone);

CREATE INDEX IF NOT EXISTS idx_orders_expires_at
  ON orders(expires_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_order_photo_versions_order_version
  ON order_photo_versions(order_id, version_number);

CREATE INDEX IF NOT EXISTS idx_order_reviews_order_created_at
  ON order_reviews(order_id, created_at);

CREATE INDEX IF NOT EXISTS idx_order_events_order_created_at
  ON order_events(order_id, created_at);

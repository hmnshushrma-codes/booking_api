-- Noir Salon Booking API — D1 Schema

-- Bookings table
CREATE TABLE IF NOT EXISTS bookings (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id      TEXT    NOT NULL UNIQUE,
  service_id      TEXT    NOT NULL,
  service_name    TEXT    NOT NULL,
  date            TEXT    NOT NULL,
  time            TEXT    NOT NULL,
  name            TEXT    NOT NULL,
  phone           TEXT    NOT NULL,
  email           TEXT    DEFAULT '',
  notes           TEXT    DEFAULT '',
  status          TEXT    NOT NULL DEFAULT 'confirmed',
  idempotency_key TEXT,
  created_at      TEXT    NOT NULL DEFAULT (datetime('now')),

  UNIQUE(service_id, date, time)
);

CREATE INDEX IF NOT EXISTS idx_bookings_service_date ON bookings(service_id, date);
CREATE INDEX IF NOT EXISTS idx_bookings_phone_date ON bookings(phone, date);
CREATE INDEX IF NOT EXISTS idx_bookings_email_date ON bookings(email, date);
CREATE UNIQUE INDEX IF NOT EXISTS idx_idempotency ON bookings(idempotency_key);

-- Waitlist table
CREATE TABLE IF NOT EXISTS waitlist (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  service_id  TEXT NOT NULL,
  date        TEXT NOT NULL,
  name        TEXT NOT NULL,
  phone       TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Admin table
CREATE TABLE IF NOT EXISTS admin (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT    NOT NULL UNIQUE,
  password_hash TEXT    NOT NULL,
  name          TEXT    NOT NULL,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- OTP codes for password reset
CREATE TABLE IF NOT EXISTS otp_codes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id    INTEGER NOT NULL REFERENCES admin(id),
  code        TEXT    NOT NULL,
  expires_at  TEXT    NOT NULL,
  used        INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_otp_admin ON otp_codes(admin_id, used, expires_at);

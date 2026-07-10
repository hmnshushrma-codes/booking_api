export type Env = {
  DB: D1Database;
  RATE_LIMIT_KV: KVNamespace;
  ALLOWED_ORIGIN: string;
  JWT_SECRET: string;
  TURNSTILE_SECRET_KEY: string;
  RESEND_API_KEY: string;
  SETUP_SECRET: string;
  ADMIN_SECRET_KEY: string;
};

export type Service = {
  id: string;
  name: string;
  duration: number;
  price: number;
};

export type BookingRow = {
  id: number;
  booking_id: string;
  service_id: string;
  service_name: string;
  date: string;
  time: string;
  name: string;
  phone: string;
  email: string;
  notes: string;
  status: string;
  idempotency_key: string | null;
  created_at: string;
};

export type AdminRow = {
  id: number;
  email: string;
  password_hash: string;
  name: string;
  created_at: string;
  updated_at: string;
};

export type OtpRow = {
  id: number;
  admin_id: number;
  code: string;
  expires_at: string;
  used: number;
  created_at: string;
};

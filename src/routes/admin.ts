import { Hono } from "hono";
import { sign, verify } from "hono/jwt";
import { setCookie, deleteCookie } from "hono/cookie";
import type { Env, AdminRow, OtpRow, BookingRow } from "../types";
import { hashPassword, verifyPassword, generateOtp } from "../utils/crypto";
import { sendOtpEmail } from "../utils/email";
import { adminAuth } from "../middleware/auth";
import { rateLimit } from "../middleware/rateLimit";
import {
  validateEmail,
  validatePassword,
  validateDateForAdmin,
} from "../utils/validation";
import { SERVICES } from "../config";

export const adminRoutes = new Hono<{ Bindings: Env }>();

// Helper: set JWT as HttpOnly cookie
function setAuthCookie(c: any, token: string) {
  const isLocal = c.env.ALLOWED_ORIGIN?.includes("localhost");
  setCookie(c, "admin_token", token, {
    httpOnly: true,
    secure: !isLocal,
    sameSite: isLocal ? "Lax" : "None",
    path: "/",
    maxAge: 86400, // 24 hours
  });
}

// Helper: verify secret key
function checkSecretKey(c: any): boolean {
  const key = c.req.header("X-Admin-Key");
  return !!key && key === c.env.ADMIN_SECRET_KEY;
}

// ── One-time setup (create first admin) ──────────────────────────

adminRoutes.post("/setup", async (c) => {
  const body = await c.req.json<{
    email: string;
    password: string;
    name: string;
    setupSecret: string;
  }>();

  if (body.setupSecret !== c.env.SETUP_SECRET) {
    return c.json({ error: "Forbidden" }, 403);
  }

  const existing = await c.env.DB.prepare(
    "SELECT COUNT(*) as count FROM admin"
  ).first<{ count: number }>();

  if (existing && existing.count > 0) {
    return c.json({ error: "Admin already exists" }, 400);
  }

  const passwordHash = await hashPassword(body.password);
  await c.env.DB.prepare(
    "INSERT INTO admin (email, password_hash, name) VALUES (?, ?, ?)"
  )
    .bind(body.email.toLowerCase(), passwordHash, body.name)
    .run();

  return c.json({ success: true });
});

// ── Login ────────────────────────────────────────────────────────

adminRoutes.post(
  "/login",
  async (c) => {
    // Secret key required only at login
    if (!checkSecretKey(c)) {
      return c.json({ error: "Invalid secret key" }, 403);
    }

    const body = await c.req.json<{ email: string; password: string }>();

    if (!body.email || !body.password) {
      return c.json({ error: "Invalid email or password" }, 401);
    }

    const admin = await c.env.DB.prepare(
      "SELECT * FROM admin WHERE email = ?"
    )
      .bind(body.email.toLowerCase())
      .first<AdminRow>();

    if (!admin) {
      return c.json({ error: "Invalid email or password" }, 401);
    }

    const valid = await verifyPassword(body.password, admin.password_hash);
    if (!valid) {
      return c.json({ error: "Invalid email or password" }, 401);
    }

    // Sign JWT — expires in 24 hours
    const token = await sign(
      {
        sub: admin.id,
        email: admin.email,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 86400,
      },
      c.env.JWT_SECRET,
      "HS256"
    );

    // Set JWT as HttpOnly cookie
    setAuthCookie(c, token);

    return c.json({
      admin: { name: admin.name, email: admin.email },
    });
  }
);

// ── Logout (clear cookie) ────────────────────────────────────────

adminRoutes.post("/logout", async (c) => {
  deleteCookie(c, "admin_token", { path: "/" });
  return c.json({ success: true });
});

// ── Forgot Password (send OTP) ──────────────────────────────────

adminRoutes.post(
  "/forgot-password",
  rateLimit({ maxRequests: 5, windowSeconds: 300, keyPrefix: "admin-forgot" }),
  async (c) => {
    const body = await c.req.json<{ email: string }>();
    // Generic response — don't reveal if email exists
    const genericResponse = {
      success: true,
      message: "If this email is registered, you'll receive a code",
    };

    if (!body.email) return c.json(genericResponse);

    const admin = await c.env.DB.prepare(
      "SELECT id FROM admin WHERE email = ?"
    )
      .bind(body.email.toLowerCase())
      .first<{ id: number }>();

    if (!admin) return c.json(genericResponse);

    // Invalidate previous unused OTPs
    await c.env.DB.prepare(
      "UPDATE otp_codes SET used = 1 WHERE admin_id = ? AND used = 0"
    )
      .bind(admin.id)
      .run();

    // Generate and store new OTP
    const otp = generateOtp();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    await c.env.DB.prepare(
      "INSERT INTO otp_codes (admin_id, code, expires_at) VALUES (?, ?, ?)"
    )
      .bind(admin.id, otp, expiresAt)
      .run();

    // Send email
    await sendOtpEmail(body.email.toLowerCase(), otp, c.env.RESEND_API_KEY);

    return c.json(genericResponse);
  }
);

// ── Verify OTP ───────────────────────────────────────────────────

adminRoutes.post(
  "/verify-otp",
  rateLimit({ maxRequests: 10, windowSeconds: 300, keyPrefix: "admin-verify-otp" }),
  async (c) => {
    const body = await c.req.json<{ email: string; code: string }>();

    if (!body.email || !body.code) {
      return c.json({ error: "Invalid or expired code" }, 400);
    }

    const admin = await c.env.DB.prepare(
      "SELECT id FROM admin WHERE email = ?"
    )
      .bind(body.email.toLowerCase())
      .first<{ id: number }>();

    if (!admin) {
      return c.json({ error: "Invalid or expired code" }, 400);
    }

    // Find valid OTP
    const otp = await c.env.DB.prepare(
      `SELECT id FROM otp_codes
       WHERE admin_id = ? AND code = ? AND used = 0 AND expires_at > datetime('now')`
    )
      .bind(admin.id, body.code)
      .first<OtpRow>();

    if (!otp) {
      return c.json({ error: "Invalid or expired code" }, 400);
    }

    // Mark as used
    await c.env.DB.prepare("UPDATE otp_codes SET used = 1 WHERE id = ?")
      .bind(otp.id)
      .run();

    // Generate short-lived reset token (5 minutes)
    const resetToken = await sign(
      {
        sub: admin.id,
        purpose: "password-reset",
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 300,
      },
      c.env.JWT_SECRET,
      "HS256"
    );

    return c.json({ resetToken });
  }
);

// ── Reset Password ───────────────────────────────────────────────

adminRoutes.post(
  "/reset-password",
  rateLimit({ maxRequests: 10, windowSeconds: 300, keyPrefix: "admin-reset" }),
  async (c) => {
    const body = await c.req.json<{
      resetToken: string;
      newPassword: string;
    }>();

    // Validate new password
    const pwErr = validatePassword(body.newPassword);
    if (pwErr) return c.json({ error: pwErr }, 400);

    // Verify reset token
    let payload: { sub: number; purpose: string };
    try {
      payload = (await verify(body.resetToken, c.env.JWT_SECRET, "HS256")) as {
        sub: number;
        purpose: string;
      };
    } catch {
      return c.json({ error: "Token expired, request a new code" }, 400);
    }

    if (payload.purpose !== "password-reset") {
      return c.json({ error: "Invalid token" }, 400);
    }

    const passwordHash = await hashPassword(body.newPassword);
    await c.env.DB.prepare(
      "UPDATE admin SET password_hash = ?, updated_at = datetime('now') WHERE id = ?"
    )
      .bind(passwordHash, payload.sub)
      .run();

    return c.json({ success: true });
  }
);

// ── Protected dashboard routes ───────────────────────────────────
// All routes below require a valid JWT

adminRoutes.use("/bookings/*", adminAuth());

// Helper: build booking summary
function buildSummary(bookings: BookingRow[]) {
  const confirmed = bookings.filter((b) => b.status === "confirmed");
  const cancelled = bookings.filter((b) => b.status === "cancelled");
  const serviceMap = Object.fromEntries(SERVICES.map((s) => [s.id, s.price]));
  const revenue = confirmed.reduce(
    (sum, b) => sum + (serviceMap[b.service_id] || 0),
    0
  );
  return {
    total: bookings.length,
    confirmed: confirmed.length,
    cancelled: cancelled.length,
    revenue,
  };
}

// Helper: format booking row for response
function formatBooking(b: BookingRow) {
  return {
    id: b.id,
    bookingId: b.booking_id,
    serviceId: b.service_id,
    serviceName: b.service_name,
    date: b.date,
    time: b.time,
    name: b.name,
    phone: b.phone,
    email: b.email,
    notes: b.notes,
    status: b.status,
    createdAt: b.created_at,
  };
}

// GET /admin/bookings/today
adminRoutes.get("/bookings/today", async (c) => {
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  const result = await c.env.DB.prepare(
    "SELECT * FROM bookings WHERE date = ? ORDER BY time ASC"
  )
    .bind(date)
    .all<BookingRow>();

  return c.json({
    date,
    bookings: result.results.map(formatBooking),
    summary: buildSummary(result.results),
  });
});

// GET /admin/bookings/week
adminRoutes.get("/bookings/week", async (c) => {
  const today = new Date();
  const day = today.getDay(); // 0=Sun, 1=Mon
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((day + 6) % 7)); // go back to Monday
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const weekStart = fmt(monday);
  const weekEnd = fmt(sunday);

  const result = await c.env.DB.prepare(
    "SELECT * FROM bookings WHERE date >= ? AND date <= ? ORDER BY date ASC, time ASC"
  )
    .bind(weekStart, weekEnd)
    .all<BookingRow>();

  // Group by day
  const dayNames = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const dateStr = fmt(d);
    const dayBookings = result.results.filter((b) => b.date === dateStr);
    days.push({
      date: dateStr,
      dayName: dayNames[d.getDay()],
      bookings: dayBookings.map(formatBooking),
      summary: buildSummary(dayBookings),
    });
  }

  return c.json({
    weekStart,
    weekEnd,
    days,
    weekSummary: buildSummary(result.results),
  });
});

// GET /admin/bookings/:date
adminRoutes.get("/bookings/:date", async (c) => {
  const { date } = c.req.param();

  const dateErr = validateDateForAdmin(date);
  if (dateErr) return c.json({ error: dateErr }, 400);

  const result = await c.env.DB.prepare(
    "SELECT * FROM bookings WHERE date = ? ORDER BY time ASC"
  )
    .bind(date)
    .all<BookingRow>();

  return c.json({
    date,
    bookings: result.results.map(formatBooking),
    summary: buildSummary(result.results),
  });
});

// PATCH /admin/bookings/:id/cancel
adminRoutes.patch("/bookings/:id/cancel", async (c) => {
  const id = parseInt(c.req.param("id"), 10);
  if (isNaN(id)) return c.json({ error: "Invalid booking ID" }, 400);

  const booking = await c.env.DB.prepare(
    "SELECT booking_id, status FROM bookings WHERE id = ?"
  )
    .bind(id)
    .first<{ booking_id: string; status: string }>();

  if (!booking) return c.json({ error: "Booking not found" }, 404);
  if (booking.status === "cancelled") {
    return c.json({ error: "Booking is already cancelled" }, 400);
  }

  await c.env.DB.prepare(
    "UPDATE bookings SET status = 'cancelled' WHERE id = ?"
  )
    .bind(id)
    .run();

  return c.json({
    success: true,
    bookingId: booking.booking_id,
    status: "cancelled",
  });
});

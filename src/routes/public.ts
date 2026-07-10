import { Hono } from "hono";
import type { Env, BookingRow } from "../types";
import { getServiceById, generateAllSlots } from "../config";
import { generateBookingId } from "../utils/crypto";
import { verifyTurnstile } from "../utils/turnstile";
import { rateLimit } from "../middleware/rateLimit";
import {
  validateServiceId,
  validateDate,
  validateTimeSlot,
  validateName,
  validatePhone,
  validateEmail,
} from "../utils/validation";

export const publicRoutes = new Hono<{ Bindings: Env }>();

// GET /slots/:serviceId/:date — available slots
publicRoutes.get(
  "/slots/:serviceId/:date",
  rateLimit({ maxRequests: 60, windowSeconds: 60, keyPrefix: "slots" }),
  async (c) => {
    const { serviceId, date } = c.req.param();

    const serviceErr = validateServiceId(serviceId);
    if (serviceErr) return c.json({ error: serviceErr }, 400);

    const dateErr = validateDate(date);
    if (dateErr) return c.json({ error: dateErr }, 400);

    // Get all booked times for this service + date
    const booked = await c.env.DB.prepare(
      "SELECT time FROM bookings WHERE service_id = ? AND date = ? AND status = 'confirmed'"
    )
      .bind(serviceId, date)
      .all<{ time: string }>();

    const bookedTimes = new Set(booked.results.map((r) => r.time));
    const allSlots = generateAllSlots();

    // If today, check which slots are in the past
    const today = new Date();
    const isToday =
      date ===
      `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const nowMinutes = today.getHours() * 60 + today.getMinutes();

    const slots = allSlots.map((time) => {
      const [h, m] = time.split(":").map(Number);
      const slotMinutes = h * 60 + m;
      const isPast = isToday && slotMinutes <= nowMinutes;
      return {
        time,
        available: !bookedTimes.has(time) && !isPast,
      };
    });

    return c.json({ slots });
  }
);

// GET /bookings/:bookingId — get booking details (for confirmation page)
publicRoutes.get(
  "/bookings/:bookingId",
  rateLimit({ maxRequests: 30, windowSeconds: 60, keyPrefix: "booking-get" }),
  async (c) => {
    const { bookingId } = c.req.param();

    const row = await c.env.DB.prepare(
      "SELECT booking_id, service_name, date, time, name, phone, status FROM bookings WHERE booking_id = ?"
    )
      .bind(bookingId)
      .first<BookingRow>();

    if (!row) return c.json({ error: "Booking not found" }, 404);

    // Return only non-sensitive fields (no email/notes — URL could be shared)
    return c.json({
      bookingId: row.booking_id,
      serviceName: row.service_name,
      date: row.date,
      time: row.time,
      name: row.name,
      phone: row.phone,
      status: row.status,
    });
  }
);

// POST /bookings — create a booking
publicRoutes.post(
  "/bookings",
  rateLimit({ maxRequests: 10, windowSeconds: 600, keyPrefix: "book" }),
  async (c) => {
    const body = await c.req.json<{
      serviceId: string;
      date: string;
      time: string;
      name: string;
      phone: string;
      email?: string;
      notes?: string;
      turnstileToken: string;
      idempotencyKey?: string;
    }>();

    // 1. Turnstile verification
    const ip = c.req.header("cf-connecting-ip");
    const turnstileOk = await verifyTurnstile(
      body.turnstileToken,
      c.env.TURNSTILE_SECRET_KEY,
      ip
    );
    if (!turnstileOk) return c.json({ error: "Bot verification failed" }, 403);

    // 2. Validate service
    const serviceErr = validateServiceId(body.serviceId);
    if (serviceErr) return c.json({ error: serviceErr }, 400);

    // 3. Validate date
    const dateErr = validateDate(body.date);
    if (dateErr) return c.json({ error: dateErr }, 400);

    // 4-5. Validate time slot
    const timeErr = validateTimeSlot(body.time, body.date);
    if (timeErr) return c.json({ error: timeErr }, 400);

    // 6. Validate name
    const nameErr = validateName(body.name);
    if (nameErr) return c.json({ error: nameErr }, 400);

    // 7. Validate phone
    const phoneErr = validatePhone(body.phone);
    if (phoneErr) return c.json({ error: phoneErr }, 400);

    // 8. Validate email
    const emailErr = validateEmail(body.email);
    if (emailErr) return c.json({ error: emailErr }, 400);

    // Idempotency check — if same key was already used, return that booking
    if (body.idempotencyKey) {
      const existing = await c.env.DB.prepare(
        "SELECT booking_id FROM bookings WHERE idempotency_key = ?"
      )
        .bind(body.idempotencyKey)
        .first<{ booking_id: string }>();

      if (existing) {
        return c.json({ success: true, bookingId: existing.booking_id });
      }
    }

    // 9-10. Duplicate check — same phone or email on same date
    const email = body.email?.trim() || "";
    const dupCheck = await c.env.DB.prepare(
      `SELECT COUNT(*) as count FROM bookings
       WHERE date = ? AND status = 'confirmed'
       AND (phone = ?${email ? " OR (email != '' AND email = ?)" : ""})`
    )
      .bind(...(email ? [body.date, body.phone, email] : [body.date, body.phone]))
      .first<{ count: number }>();

    if (dupCheck && dupCheck.count > 0) {
      return c.json(
        { error: "You already have a booking for this date" },
        409
      );
    }

    // 11. Insert — UNIQUE constraint catches race conditions
    const service = getServiceById(body.serviceId)!;
    const bookingId = generateBookingId();

    try {
      await c.env.DB.prepare(
        `INSERT INTO bookings (booking_id, service_id, service_name, date, time, name, phone, email, notes, idempotency_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          bookingId,
          body.serviceId,
          service.name,
          body.date,
          body.time,
          body.name.trim(),
          body.phone,
          email,
          body.notes?.slice(0, 200) || "",
          body.idempotencyKey || null
        )
        .run();

      return c.json({ success: true, bookingId });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "";
      if (msg.includes("UNIQUE constraint failed")) {
        return c.json(
          { error: "This slot was just booked by someone else" },
          409
        );
      }
      throw e;
    }
  }
);

// POST /waitlist — join waitlist for a fully-booked day
publicRoutes.post(
  "/waitlist",
  rateLimit({ maxRequests: 10, windowSeconds: 600, keyPrefix: "waitlist" }),
  async (c) => {
    const body = await c.req.json<{
      serviceId: string;
      date: string;
      name: string;
      phone: string;
      turnstileToken: string;
    }>();

    // Turnstile
    const ip = c.req.header("cf-connecting-ip");
    const ok = await verifyTurnstile(
      body.turnstileToken,
      c.env.TURNSTILE_SECRET_KEY,
      ip
    );
    if (!ok) return c.json({ error: "Bot verification failed" }, 403);

    // Validate
    const serviceErr = validateServiceId(body.serviceId);
    if (serviceErr) return c.json({ error: serviceErr }, 400);

    const dateErr = validateDate(body.date);
    if (dateErr) return c.json({ error: dateErr }, 400);

    const nameErr = validateName(body.name);
    if (nameErr) return c.json({ error: nameErr }, 400);

    const phoneErr = validatePhone(body.phone);
    if (phoneErr) return c.json({ error: phoneErr }, 400);

    await c.env.DB.prepare(
      "INSERT INTO waitlist (service_id, date, name, phone) VALUES (?, ?, ?, ?)"
    )
      .bind(body.serviceId, body.date, body.name.trim(), body.phone)
      .run();

    return c.json({ success: true });
  }
);

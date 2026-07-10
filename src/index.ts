import { Hono } from "hono";
import { cors } from "hono/cors";
import type { Env } from "./types";
import { publicRoutes } from "./routes/public";
import { adminRoutes } from "./routes/admin";

const app = new Hono<{ Bindings: Env }>();

// CORS — only allow the frontend origin
app.use(
  "*",
  cors({
    origin: (origin, c) => {
      const allowed = c.env.ALLOWED_ORIGIN;
      // Allow the configured origin + localhost for dev
      if (origin === allowed || origin === "http://localhost:5173") {
        return origin;
      }
      return "";
    },
    allowMethods: ["GET", "POST", "PATCH", "OPTIONS"],
    allowHeaders: ["Content-Type", "X-Admin-Key"],
    credentials: true,
    maxAge: 86400,
  })
);

// Health check
app.get("/", (c) => c.json({ status: "ok", service: "booking-api" }));

// Public routes — slots, bookings, waitlist
app.route("/", publicRoutes);

// Admin routes — auth, dashboard
app.route("/admin", adminRoutes);

export default app;

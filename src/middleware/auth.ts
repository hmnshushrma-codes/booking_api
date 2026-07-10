import { verify } from "hono/jwt";
import { getCookie } from "hono/cookie";
import type { Context, Next } from "hono";
import type { Env } from "../types";

export function adminAuth() {
  return async (c: Context<{ Bindings: Env }>, next: Next) => {
    const token = getCookie(c, "admin_token");

    if (!token) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    try {
      const payload = await verify(token, c.env.JWT_SECRET, "HS256");
      c.set("jwtPayload", payload);
      return next();
    } catch {
      return c.json({ error: "Unauthorized" }, 401);
    }
  };
}

import type { Context, Next } from "hono";
import type { Env } from "../types";

type RateLimitOptions = {
  maxRequests: number;
  windowSeconds: number;
  keyPrefix?: string;
};

export function rateLimit(options: RateLimitOptions) {
  return async (c: Context<{ Bindings: Env }>, next: Next) => {
    const ip = c.req.header("cf-connecting-ip") || "unknown";
    const prefix = options.keyPrefix || c.req.path;
    const key = `rl:${prefix}:${ip}`;

    const kv = c.env.RATE_LIMIT_KV;
    if (!kv) {
      // KV not configured — skip rate limiting (dev mode)
      return next();
    }

    const current = await kv.get(key);
    const count = current ? parseInt(current, 10) : 0;

    if (count >= options.maxRequests) {
      return c.json(
        {
          error: "Too many requests. Please try again later.",
          retryAfter: options.windowSeconds,
        },
        { status: 429 }
      );
    }

    await kv.put(key, String(count + 1), {
      expirationTtl: options.windowSeconds,
    });
    return next();
  };
}

import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";

// What every POST route passes before its body is read: it comes from this site, and it isn't too large. Both run as
// the route's `middleware`, so before validation.

/** Who's calling, for the rate limits: the address Vercel puts in the headers. */
export const clientIp = (c: Context) =>
  c.req.header("x-real-ip") ?? c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";

/** Browsers send Origin on cross-site POSTs; reject any that is not this site. */
function sameOrigin(c: Context) {
  const origin = c.req.header("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === (c.req.header("x-forwarded-host") ?? c.req.header("host"));
  } catch {
    return false;
  }
}

/** Refuses other sites and bodies over `maxBytes`, each with the route's own answer. */
export function guard(options: {
  maxBytes: number;
  onForeign: (c: Context) => Response;
  onTooLarge: (c: Context) => Response;
}): MiddlewareHandler[] {
  return [
    async (c, next) => (sameOrigin(c) ? next() : options.onForeign(c)),
    bodyLimit({ maxSize: options.maxBytes, onError: options.onTooLarge }),
  ];
}

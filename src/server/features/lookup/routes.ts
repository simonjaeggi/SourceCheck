import { jsonBody, jsonContent } from "@bottomstearablesesameremover/api-kit";
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { formatIssues } from "../../../shared/assessment.ts";
import {
  LOOKUP_ERROR_MESSAGES,
  LOOKUP_LIMITS,
  type LookupError,
  LookupErrorSchema,
  LookupRequestSchema,
  LookupResponseSchema,
} from "../../../shared/lookup.ts";
import { clientIp, guard } from "../../lib/guard.ts";
import { checkRateLimit } from "../../lib/rate-limit.ts";
import { createRouter } from "../../lib/router.ts";
import { type Fetcher, lookupReferences, openAlexFetch } from "./openalex.ts";

// POST /api/lookup: reference strings → OpenAlex records. No AI and no model cost; the limits protect the shared
// OpenAlex budget. Order: same site → body size → validation → rate limit → OpenAlex.

const STATUS = {
  invalid_request: 400,
  payload_too_large: 413,
  forbidden_origin: 403,
  rate_limited: 429,
  upstream_error: 502,
} as const satisfies Record<LookupError["code"], number>;

function fail<C extends LookupError["code"]>(
  c: Context,
  code: C,
  { message, retryAfter }: { message?: string; retryAfter?: number } = {},
) {
  if (retryAfter) c.header("retry-after", String(retryAfter));
  const body: LookupError = {
    error: message ?? LOOKUP_ERROR_MESSAGES[code],
    code,
    ...(retryAfter ? { retry_after_s: retryAfter } : {}),
  };
  return c.json(body, STATUS[code]);
}

const lookup = createRoute({
  method: "post",
  path: "/lookup",
  summary: "Look references up in OpenAlex",
  middleware: guard({
    maxBytes: LOOKUP_LIMITS.requestBytes,
    onForeign: (c) => fail(c, "forbidden_origin"),
    onTooLarge: (c) => fail(c, "payload_too_large"),
  }),
  request: { body: jsonBody(LookupRequestSchema) },
  responses: {
    200: jsonContent(LookupResponseSchema, "What was found, and the references without a certain match"),
    400: jsonContent(LookupErrorSchema, "The list isn't valid"),
    403: jsonContent(LookupErrorSchema, "The request came from another site"),
    413: jsonContent(LookupErrorSchema, "The list is too long"),
    429: jsonContent(LookupErrorSchema, "Too many lookups, here or at OpenAlex"),
    502: jsonContent(LookupErrorSchema, "OpenAlex could not be reached"),
  },
});

export interface LookupDeps {
  fetcher?: Fetcher;
  rateLimit?: typeof checkRateLimit;
}

export const lookupRoutes = ({ fetcher = openAlexFetch, rateLimit = checkRateLimit }: LookupDeps = {}) =>
  createRouter().openapi(
    lookup,
    async (c) => {
      try {
        const limit = await rateLimit(clientIp(c), Date.now(), "lookup");
        if (!limit.allowed) return fail(c, "rate_limited", { retryAfter: limit.retryAfterSeconds });
      } catch (e) {
        console.error("[lookup] rate limit store failed", e);
        return fail(c, "upstream_error");
      }
      const found = await lookupReferences(c.req.valid("json").references, fetcher);
      // Nothing found and every miss was OpenAlex failing: report that instead of an empty list.
      const allFailed = (reason: string) =>
        !found.works.length && found.unmatched.length > 0 && found.unmatched.every((u) => u.reason === reason);
      if (allFailed("openalex_rate_limited")) return fail(c, "rate_limited", { retryAfter: 60 });
      if (allFailed("openalex_error")) return fail(c, "upstream_error");
      return c.json(found, 200);
    },
    (result, c) => {
      if (result.success) return;
      const message = `${LOOKUP_ERROR_MESSAGES.invalid_request}\n${formatIssues(result.error, 5)}`;
      return fail(c, "invalid_request", { message });
    },
  );

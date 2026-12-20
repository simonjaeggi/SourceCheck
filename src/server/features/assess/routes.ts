import { jsonBody, jsonContent } from "@bottomstearablesesameremover/api-kit";
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import {
  AssessBodySchema,
  type AssessDebug,
  type AssessError as AssessErrorBody,
  type AssessErrorCode,
  AssessErrorSchema,
  type AssessResult,
  AssessResultSchema,
  ERROR_MESSAGES,
  formatIssues,
  LIMITS,
  type LimitSource,
  limitLabel,
} from "../../../shared/assessment.ts";
import { clientIp, guard } from "../../lib/guard.ts";
import { checkRateLimit } from "../../lib/rate-limit.ts";
import { createRouter } from "../../lib/router.ts";
import { defaultModels, isAllowedModel, isFreeModel, modelNames, reasonsAlways } from "../models/service.ts";
import { PROMPT_VERSION } from "./prompt.ts";
import {
  AssessError,
  type CallModel,
  debugEnabled,
  newTrace,
  openRouterCaller,
  PaidModelError,
  runAssessment,
  UpstreamError,
} from "./service.ts";

// POST /api/assess: the AI assessment of one source. Order: same site → body size → validation → the model is one we
// offer → rate limit → model call with repairs (service.ts) → the assessment, or a typed error the page can show.

const STATUS = {
  invalid_request: 400,
  payload_too_large: 413,
  forbidden_origin: 403,
  rate_limited: 429,
  not_configured: 503,
  model_refused: 422,
  model_output_invalid: 502,
  upstream_error: 502,
} as const satisfies Record<AssessErrorCode, number>;

interface FailOptions {
  message?: string;
  retryAfter?: number;
  source?: LimitSource;
  provider?: string | undefined;
  debug?: AssessDebug | undefined;
}

function fail<C extends AssessErrorCode>(c: Context, code: C, options: FailOptions = {}) {
  const { message, retryAfter, source, provider, debug } = options;
  if (retryAfter) c.header("retry-after", String(retryAfter));
  const limit = source ? ` Limit: ${limitLabel(source, provider)}.` : "";
  const body: AssessErrorBody = {
    error: message ?? `${ERROR_MESSAGES[code]}${limit}`,
    code,
    ...(retryAfter ? { retry_after_s: retryAfter } : {}),
    ...(source ? { limit_source: source } : {}),
    ...(provider ? { provider } : {}),
    ...(debug ? { debug } : {}),
  };
  return c.json(body, STATUS[code]);
}

const assess = createRoute({
  method: "post",
  path: "/assess",
  summary: "Assess one source with AI",
  middleware: guard({
    maxBytes: LIMITS.requestBytes,
    onForeign: (c) => fail(c, "forbidden_origin"),
    onTooLarge: (c) => fail(c, "payload_too_large"),
  }),
  request: { body: jsonBody(AssessBodySchema) },
  responses: {
    200: jsonContent(AssessResultSchema, "The assessment"),
    400: jsonContent(AssessErrorSchema, "The input isn't valid"),
    403: jsonContent(AssessErrorSchema, "The request came from another site"),
    413: jsonContent(AssessErrorSchema, "The input is too long"),
    422: jsonContent(AssessErrorSchema, "The model declined"),
    429: jsonContent(AssessErrorSchema, "A rate limit was hit, ours or the model's"),
    502: jsonContent(AssessErrorSchema, "The model failed or gave no valid answer"),
    503: jsonContent(AssessErrorSchema, "The assessment isn't set up"),
  },
});

/** Replaced in tests. */
export interface AssessDeps {
  callModel?: CallModel;
  rateLimit?: typeof checkRateLimit;
  isAllowedModel?: (id: string) => Promise<boolean>;
  reasonsAlways?: (id: string) => Promise<boolean>;
}

export function assessRoutes(deps: AssessDeps = {}) {
  const rateLimit = deps.rateLimit ?? checkRateLimit;
  const allowed = deps.isAllowedModel ?? ((id: string) => isAllowedModel(id));
  const always = deps.reasonsAlways ?? (deps.callModel ? async () => false : (id: string) => reasonsAlways(id));

  return createRouter().openapi(
    assess,
    async (c) => {
      const { model, prompt: promptId = PROMPT_VERSION, reasoning, ...input } = c.req.valid("json");
      if (model && !(await allowed(model)))
        return fail(c, "invalid_request", { message: `"${model}" is not one of the models this app offers.` });

      if (!deps.callModel) {
        if (!process.env.OPENROUTER_API_KEY) return fail(c, "not_configured");
        const paid = modelNames().filter((m) => !isFreeModel(m));
        if (paid.length) {
          console.error(`[assess] ${new PaidModelError(paid).message}`);
          return fail(c, "not_configured");
        }
      }

      try {
        const limit = await rateLimit(clientIp(c));
        if (!limit.allowed)
          return fail(c, "rate_limited", {
            retryAfter: limit.retryAfterSeconds,
            source: `sourcecheck_${limit.window}`,
          });
      } catch (e) {
        console.error("[assess] rate limit store failed", e);
        return fail(c, "upstream_error");
      }

      const trace = newTrace(undefined, promptId);
      const debug = debugEnabled() ? trace : undefined;
      try {
        // A chosen model runs alone (no fallback), so repeated test runs really use that model.
        const models = model ? [model] : deps.callModel ? modelNames() : await defaultModels();
        // A model that always reasons gets no switch (it would be ignored or refused); its result says reasoning was on.
        const alwaysOn = !!model && (await always(model));
        const reasoned = alwaysOn ? true : reasoning;
        const callModel =
          deps.callModel ?? openRouterCaller(undefined, models, promptId, alwaysOn ? undefined : reasoning);
        trace.models_requested = models;
        const result = await runAssessment(input, callModel, undefined, trace, promptId);
        // Reported by the provider, over all attempts; shows whether the switch was obeyed.
        const tokens = trace.attempts.map((a) => a.tokens?.reasoning).filter((n) => n != null);
        const body: AssessResult = {
          assessment: result.assessment,
          ...(result.analysis ? { analysis: result.analysis } : {}),
          meta: {
            model: result.model ?? models[0] ?? "unknown",
            prompt_version: promptId,
            attempts: result.attempts,
            ...(reasoned === undefined ? {} : { reasoning: reasoned }),
            ...(tokens.length ? { reasoning_tokens: tokens.reduce((a, b) => a + b, 0) } : {}),
          },
          ...(debug ? { debug } : {}),
        };
        return c.json(body, 200);
      } catch (e) {
        if (e instanceof AssessError) return fail(c, e.code, { message: e.message, debug });
        if (e instanceof UpstreamError) {
          console.error(`[assess] OpenRouter ${e.status}: ${e.message}`);
          if (e.status === 429) {
            const { source, retryAfter, provider } = e.limit ?? { source: "openrouter" as const, retryAfter: 30 };
            return fail(c, "rate_limited", { retryAfter, source, provider, debug });
          }
          if (e.status === 401 || e.status === 403) return fail(c, "not_configured", { debug });
        }
        console.error("[assess] model call failed", e);
        return fail(c, "upstream_error", { debug });
      }
    },
    (result, c) => {
      if (result.success) return;
      const message = `${ERROR_MESSAGES.invalid_request}\n${formatIssues(result.error, 5)}`;
      return fail(c, "invalid_request", { message });
    },
  );
}

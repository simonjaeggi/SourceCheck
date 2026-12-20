/**
 * The pages' calls to the API: assess one source, look references up, list the models. Every answer is turned into
 * something the pages can show, so none of these throws.
 */
import type { AssessMeta, AssessState } from "../../shared/assess-request.ts";
import { buildRequest } from "../../shared/assess-request.ts";
import { AssessmentRequestSchema, AssessmentResponseSchema, ERROR_MESSAGES, LIMITS } from "../../shared/assessment.ts";
import { LOOKUP_ERROR_MESSAGES, type LookupResponse } from "../../shared/lookup.ts";
import type { Models } from "../../shared/models.ts";
import type { PromptId } from "../../shared/prompts.ts";
import type { OpenAlexWork } from "../../shared/work.ts";
import { api } from "./api.ts";

/**
 * `model` picks one free model (no fallback); leave it out for the server's default list. `reasoning` turns the
 * model's hidden reasoning on or off.
 */
export async function requestAssessment(
  work: OpenAlexWork,
  context: string,
  model?: string,
  prompt?: PromptId,
  reasoning?: boolean,
): Promise<Exclude<AssessState, { status: "loading" }>> {
  const started = Date.now();
  const at = new Date(started).toISOString();
  const meta = (m: Partial<AssessMeta> = {}): AssessMeta => ({
    ...(model ? { requested_model: model } : {}),
    ...(reasoning === undefined ? {} : { reasoning }),
    ...m,
    at,
    duration_ms: Date.now() - started,
  });
  const check = AssessmentRequestSchema.safeParse(buildRequest(work, context));
  if (!check.success)
    return { status: "error", code: "invalid_request", message: ERROR_MESSAGES.invalid_request, meta: meta() };
  const json = {
    ...check.data,
    ...(model ? { model } : {}),
    ...(prompt ? { prompt } : {}),
    ...(reasoning === undefined ? {} : { reasoning }),
  };
  let res: Awaited<ReturnType<typeof api.assess.$post>>;
  try {
    res = await api.assess.$post({ json });
  } catch {
    const message = "No connection to the server. Check your internet connection and try again.";
    return { status: "error", code: "upstream_error", message, meta: meta(), network: true };
  }
  try {
    if (res.ok) {
      const body = await res.json();
      // the server says what really happened: a model that always reasons ignores "off"
      const { attempts, ...reported } = body.meta;
      const done = meta(reported);
      const debug = body.debug ? { debug: body.debug } : {};
      // Validate again on the client: the UI only ever renders a schema-valid assessment.
      const parsed = AssessmentResponseSchema.safeParse(body.assessment);
      if (!parsed.success)
        return {
          status: "error",
          code: "model_output_invalid",
          message: ERROR_MESSAGES.model_output_invalid,
          ...debug,
          meta: done,
        };
      // the step-by-step analysis of the chain-of-thought prompt, if there is one
      const analysis = body.analysis?.trim() ? { analysis: body.analysis.slice(0, LIMITS.analysis) } : {};
      return {
        status: "done",
        assessment: parsed.data,
        attempts,
        context: context.trim(),
        ...debug,
        meta: done,
        ...analysis,
      };
    }
    const body = await res.json();
    const code = body.code in ERROR_MESSAGES ? body.code : "upstream_error";
    // The server's own message can be more specific (an unknown model, which limit was hit).
    const specific = (code === "invalid_request" || code === "rate_limited") && body.error;
    return {
      status: "error",
      code,
      message: specific || ERROR_MESSAGES[code],
      meta: meta(),
      ...(body.debug ? { debug: body.debug } : {}),
      ...(body.retry_after_s ? { retryAfter: body.retry_after_s } : {}),
      ...(body.limit_source ? { limitSource: body.limit_source } : {}),
      ...(body.provider ? { provider: body.provider } : {}),
    };
  } catch {
    // not JSON: a gateway error page, e.g. the function timed out
    const code = res.status === 429 ? "rate_limited" : "upstream_error";
    return { status: "error", code, message: ERROR_MESSAGES.upstream_error, meta: meta() };
  }
}

/** Looks references up in OpenAlex: what was found, or a message to show. */
export async function lookUp(references: string[]): Promise<LookupResponse | { error: string }> {
  try {
    const res = await api.lookup.$post({ json: { references } });
    const body = await res.json();
    if ("works" in body) return body;
    return { error: body.error || LOOKUP_ERROR_MESSAGES.upstream_error };
  } catch {
    return { error: LOOKUP_ERROR_MESSAGES.upstream_error };
  }
}

/** Free OpenRouter models with structured outputs, or null when the list can't be loaded. */
export async function fetchModels(): Promise<Models | null> {
  try {
    const res = await api.models.$get();
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

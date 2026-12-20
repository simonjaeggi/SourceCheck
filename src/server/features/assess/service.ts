/**
 * Assessing one source: the model call (OpenRouter), strict validation of its answer, and up to 2 repair prompts with
 * the zod issues. Knows nothing about HTTP; the model is injectable, so tests need no key.
 */
import { z } from "zod";
import {
  type AssessDebug,
  type AssessErrorCode,
  type AssessmentRequest,
  type AssessmentResponse,
  AssessmentResponseSchema,
  ERROR_MESSAGES,
  formatIssues,
  type LimitSource,
} from "../../../shared/assessment.ts";
import type { PromptId } from "../../../shared/prompts.ts";
import { isFreeModel, modelNames } from "../models/service.ts";
import { buildRepairMessage, buildUserMessage, PROMPT_SPECS, PROMPT_VERSION } from "./prompt.ts";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
/** Repair prompts after the first attempt. 2 repairs = at most 3 model calls. */
export const MAX_REPAIRS = 2;
/** Output cap per call, reasoning included, set well above the ~1,500 tokens the JSON needs. */
const MAX_TOKENS = 6_000;
/** Abort a hanging call well before the function's 300 s limit. */
const CALL_TIMEOUT_MS = 90_000;

/** JSON Schema for structured outputs, generated from the same zod schema. */
export const OUTPUT_SCHEMA = z.toJSONSchema(AssessmentResponseSchema, { target: "draft-7" });

/** JSON Schema of a prompt's answer format (each prompt can order or add fields differently). */
const schemaCache = new Map<PromptId, object>();
export function outputSchemaFor(prompt: PromptId): object {
  const known = schemaCache.get(prompt);
  if (known) return known;
  const schema = z.toJSONSchema(PROMPT_SPECS[prompt].schema, { target: "draft-7" });
  schemaCache.set(prompt, schema);
  return schema;
}

// ── Model call (injectable for tests) ────────────────────────────────────────

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
export type ModelTurn = {
  text: string;
  /** OpenAI-style finish reason: "stop", "length", "content_filter", ... */
  finishReason: string | null;
  refusal?: string | null;
  /** the model that actually answered (OpenRouter may fall back) */
  model?: string;
  reasoning?: string;
  tokens?: { prompt?: number; completion?: number; reasoning?: number };
};
export type CallModel = (messages: ChatMessage[]) => Promise<ModelTurn>;

/** OPENROUTER_MODEL names a model that is not free. */
export class PaidModelError extends Error {
  constructor(models: string[]) {
    super(
      `Refusing paid model(s): ${models.join(", ")}. OPENROUTER_MODEL must list free models only (ending in ":free").`,
    );
  }
}

/** What a 429 from OpenRouter means: which limit, how long to wait, which provider. */
export type UpstreamLimit = { source: LimitSource; retryAfter: number; provider?: string };

/** HTTP failure from OpenRouter, mapped to an error code in routes.ts. */
export class UpstreamError extends Error {
  readonly status: number;
  readonly limit: UpstreamLimit | undefined;
  constructor(status: number, message: string, limit?: UpstreamLimit) {
    super(message);
    this.status = status;
    this.limit = limit;
  }
}

/** Shortest wait we pass on: retrying sooner only uses up SourceCheck's own per-minute limit. */
const MIN_RETRY_S = 10;

/** What OpenRouter may say about a limit in `error.metadata`. */
interface LimitMetadata {
  raw?: unknown;
  headers?: Record<string, string | undefined>;
  retry_after_seconds?: number;
  limit_source?: string;
  provider_name?: unknown;
}

/** The parts of OpenRouter's chat completion (or error) that we read. */
interface Completion {
  error?: { code?: number | string; message?: string; metadata?: LimitMetadata };
  model?: string;
  choices?: {
    finish_reason?: string | null;
    message?: { content?: string | null; refusal?: string | null; reasoning?: unknown };
  }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    completion_tokens_details?: { reasoning_tokens?: number };
  };
}

/**
 * Reads OpenRouter's rate-limit answer. Its daily cap for free models waits until the
 * reset; a busy provider or OpenRouter's short-term limit waits what it suggests
 * (Retry-After), at least MIN_RETRY_S and at most a minute.
 */
export function upstreamLimit(
  message: string,
  metadata: LimitMetadata | undefined,
  header: (name: string) => string | null | undefined,
  now = Date.now(),
): UpstreamLimit {
  const text = `${message} ${typeof metadata?.raw === "string" ? metadata.raw : ""}`;
  // OpenRouter sends these as response headers, or copies them into the error's metadata
  const get = (name: string) => header(name) ?? metadata?.headers?.[name];
  if (/per[- ]day/i.test(text)) {
    let reset = Number(get("X-RateLimit-Reset"));
    if (reset > 0 && reset < 1e12) reset *= 1000; // seconds, not milliseconds
    const midnight = Math.ceil((now + 1) / 86_400_000) * 86_400_000;
    return {
      source: "openrouter_daily",
      retryAfter: Math.max(1, Math.ceil(((reset > now ? reset : midnight) - now) / 1000)),
    };
  }
  const suggested = Number(metadata?.retry_after_seconds ?? get("Retry-After"));
  const retryAfter = Math.min(60, Math.max(MIN_RETRY_S, suggested > 0 ? Math.ceil(suggested) : 30));
  const upstream = /upstream/i.test(text) || String(metadata?.limit_source ?? "").startsWith("upstream");
  const provider = typeof metadata?.provider_name === "string" ? metadata.provider_name : undefined;
  return { source: upstream ? "provider" : "openrouter", retryAfter, ...(upstream && provider ? { provider } : {}) };
}

export function openRouterCaller(
  apiKey = process.env.OPENROUTER_API_KEY ?? "",
  models: string | string[] = modelNames(),
  prompt: PromptId = PROMPT_VERSION,
  reasoning?: boolean,
): CallModel {
  const system = PROMPT_SPECS[prompt].system;
  const schema = outputSchemaFor(prompt);
  const maxTokens = PROMPT_SPECS[prompt].maxTokens ?? MAX_TOKENS;
  const list = Array.isArray(models) ? models : [models];
  // Hard stop: never send a request to a paid model.
  const paid = list.filter((m) => !isFreeModel(m));
  if (paid.length) throw new PaidModelError(paid);
  return async (messages) => {
    const res = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "X-Title": "SourceCheck" },
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      body: JSON.stringify({
        ...(list.length > 1 ? { models: list } : { model: list[0] }),
        max_tokens: maxTokens,
        // Hidden reasoning before the answer; left out = the model's own default.
        ...(reasoning === undefined ? {} : { reasoning: { enabled: reasoning } }),
        messages: [{ role: "system", content: system }, ...messages],
        response_format: { type: "json_schema", json_schema: { name: "source_assessment", strict: true, schema } },
        // Only route to providers that honour response_format, never silently drop it.
        provider: { require_parameters: true },
      }),
    });
    const body = (await res.json().catch(() => null)) as Completion | null;
    if (!res.ok || body?.error) {
      const status = body?.error?.code && typeof body.error.code === "number" ? body.error.code : res.status;
      const message = body?.error?.message ?? `OpenRouter returned ${res.status}`;
      const metadata = body?.error?.metadata;
      throw new UpstreamError(
        status,
        message,
        status === 429 ? upstreamLimit(message, metadata, (name) => res.headers.get(name)) : undefined,
      );
    }
    const choice = body?.choices?.[0];
    const u = body?.usage;
    return {
      text: choice?.message?.content ?? "",
      finishReason: choice?.finish_reason ?? null,
      refusal: choice?.message?.refusal ?? null,
      model: body?.model,
      reasoning: typeof choice?.message?.reasoning === "string" ? choice.message.reasoning : undefined,
      tokens: u
        ? {
            prompt: u.prompt_tokens,
            completion: u.completion_tokens,
            reasoning: u.completion_tokens_details?.reasoning_tokens,
          }
        : undefined,
    };
  };
}

// ── Validation helpers ───────────────────────────────────────────────────────

type Parsed = { ok: true; data: AssessmentResponse; analysis?: string } | { ok: false; issues: string };

/** Checks the answer against the prompt's own format and converts it to the common result. */
export function parseModelOutput(text: string, finishReason: string | null, prompt: PromptId = PROMPT_VERSION): Parsed {
  if (finishReason === "length")
    return {
      ok: false,
      issues: "- (root): the response was cut off at the length limit. Keep each reason within the character limits.",
    };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, issues: "- (root): the response was not valid JSON." };
  }
  const spec = PROMPT_SPECS[prompt];
  const result = spec.schema.safeParse(json);
  if (!result.success) return { ok: false, issues: formatIssues(result.error) };
  const { assessment, analysis } = spec.toResult(result.data);
  // The common result must hold for every prompt; this guards a wrong toResult.
  const common = AssessmentResponseSchema.safeParse(assessment);
  return common.success
    ? { ok: true, data: common.data, ...(analysis ? { analysis } : {}) }
    : { ok: false, issues: formatIssues(common.error) };
}

// ── Assessment with repair loop ──────────────────────────────────────────────

export class AssessError extends Error {
  readonly code: AssessErrorCode;
  readonly retryAfter: number | undefined;
  constructor(code: AssessErrorCode, message = ERROR_MESSAGES[code], retryAfter?: number) {
    super(message);
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

/** Starts an empty trace for the dev panel; runAssessment fills it in as it goes, also when it fails. */
export function newTrace(models: string[] = modelNames(), prompt: PromptId = PROMPT_VERSION): AssessDebug {
  return { prompt_version: prompt, models_requested: models, user_message: "", attempts: [], total_ms: 0 };
}

export async function runAssessment(
  req: AssessmentRequest,
  callModel: CallModel,
  log: (msg: string) => void = console.warn,
  trace: AssessDebug = newTrace(),
  prompt: PromptId = PROMPT_VERSION,
) {
  const started = Date.now();
  const first = buildUserMessage(req);
  const messages: ChatMessage[] = [{ role: "user", content: first }];
  trace.user_message = first;

  try {
    for (let attempt = 1; attempt <= MAX_REPAIRS + 1; attempt++) {
      const t0 = Date.now();
      const turn = await callModel(messages);
      const entry: AssessDebug["attempts"][number] = {
        n: attempt,
        model: turn.model,
        finish_reason: turn.finishReason,
        duration_ms: Date.now() - t0,
        tokens: turn.tokens,
        raw: turn.text,
        reasoning: turn.reasoning,
        refusal: turn.refusal,
        valid: false,
      };
      trace.attempts.push(entry);
      if (turn.refusal || turn.finishReason === "content_filter") throw new AssessError("model_refused");

      const parsed = parseModelOutput(turn.text, turn.finishReason, prompt);
      if (parsed.ok) {
        entry.valid = true;
        return { assessment: parsed.data, analysis: parsed.analysis, attempts: attempt, model: turn.model };
      }

      entry.issues = parsed.issues;
      log(`[assess] attempt ${attempt} invalid:\n${parsed.issues}`);
      if (attempt > MAX_REPAIRS) break;
      entry.repair_message = buildRepairMessage(parsed.issues);
      messages.push({ role: "assistant", content: turn.text });
      messages.push({ role: "user", content: entry.repair_message });
    }
    throw new AssessError("model_output_invalid");
  } catch (e) {
    if (!(e instanceof AssessError)) trace.error = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    throw e;
  } finally {
    trace.total_ms = Date.now() - started;
  }
}

/** Dev panel data is sent in development, or in production only with ASSESS_DEBUG=1. */
export const debugEnabled = () =>
  process.env.ASSESS_DEBUG === "1" || (!process.env.VERCEL && process.env.NODE_ENV !== "production");

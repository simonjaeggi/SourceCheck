/**
 * Core of POST /api/assess, independent of Vercel so it runs in the Vite dev
 * server, in tests (with a stubbed model) and in the Vercel function alike.
 *
 * Flow: origin check → body size cap → strict input validation → rate limit →
 * model call → strict output validation → up to 2 repair prompts with the zod
 * issues → success, or a typed error the UI can show.
 */
import { z } from "zod"
import {
  AssessmentRequestSchema,
  AssessmentResponseSchema,
  ERROR_MESSAGES,
  LIMITS,
  type AssessDebug,
  type AssessErrorCode,
  type AssessResult,
  type AssessmentRequest,
  type AssessmentResponse,
  limitLabel,
  type LimitSource,
} from "../src/lib/assessment.js"
import { PROMPT_SPECS, PROMPT_VERSION, buildRepairMessage, buildUserMessage } from "./prompt.js"
import { PromptIdSchema, type PromptId } from "../src/lib/prompts.js"
import { checkRateLimit } from "./rateLimit.js"
import { defaultModels, isAllowedModel, reasonsAlways } from "./models.js"

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
/**
 * Free models only. Each must support structured outputs (json_schema) on OpenRouter.
 * The first is tried first; OpenRouter falls back to the next if it is down or rate limited.
 * Override with OPENROUTER_MODEL (comma-separated); every entry must be free. Without it,
 * "Default" uses the offered models (defaultModels in models.ts), these first.
 */
export const DEFAULT_MODELS = ["nvidia/nemotron-3.5-super-vl:free"]
export const isFreeModel = (id: string) => id.endsWith(":free") || id === "openrouter/free"
export const modelNames = () => {
  const env = process.env.OPENROUTER_MODEL?.split(",").map((m) => m.trim()).filter(Boolean)
  return env?.length ? env : DEFAULT_MODELS
}
export const modelName = () => modelNames()[0]
/** Repair prompts after the first attempt. 2 repairs = at most 3 model calls. */
export const MAX_REPAIRS = 2
/** Output cap per call, reasoning included, set well above the ~1,500 tokens the JSON needs. */
const MAX_TOKENS = 6_000
/** Abort a hanging call well before the function's 120 s limit. */
const CALL_TIMEOUT_MS = 90_000

/** JSON Schema for structured outputs, generated from the same zod schema. */
export const OUTPUT_SCHEMA = z.toJSONSchema(AssessmentResponseSchema, { target: "draft-7" })

/** JSON Schema of a prompt's answer format (each prompt can order or add fields differently). */
const schemaCache = new Map<PromptId, object>()
export function outputSchemaFor(prompt: PromptId): object {
  if (!schemaCache.has(prompt)) schemaCache.set(prompt, z.toJSONSchema(PROMPT_SPECS[prompt].schema, { target: "draft-7" }))
  return schemaCache.get(prompt)!
}

// ── Model call (injectable for tests) ────────────────────────────────────────

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string }
export type ModelTurn = {
  text: string
  /** OpenAI-style finish reason: "stop", "length", "content_filter", ... */
  finishReason: string | null
  refusal?: string | null
  /** the model that actually answered (OpenRouter may fall back) */
  model?: string
  reasoning?: string
  tokens?: { prompt?: number; completion?: number; reasoning?: number }
}
export type CallModel = (messages: ChatMessage[]) => Promise<ModelTurn>

/** OPENROUTER_MODEL names a model that is not free. */
export class PaidModelError extends Error {
  constructor(public models: string[]) {
    super(`Refusing paid model(s): ${models.join(", ")}. OPENROUTER_MODEL must list free models only (ending in ":free").`)
  }
}

/** HTTP failure from OpenRouter, mapped to an error code in handleAssess. */
/** What a 429 from OpenRouter means: which limit, how long to wait, which provider. */
export type UpstreamLimit = { source: LimitSource; retryAfter: number; provider?: string }

export class UpstreamError extends Error {
  constructor(public status: number, message: string, public limit?: UpstreamLimit) {
    super(message)
  }
}

/** Shortest wait we pass on: retrying sooner only uses up SourceCheck's own per-minute limit. */
const MIN_RETRY_S = 10

/**
 * Reads OpenRouter's rate-limit answer. Its daily cap for free models waits until the
 * reset; a busy provider or OpenRouter's short-term limit waits what it suggests
 * (Retry-After), at least MIN_RETRY_S and at most a minute.
 */
export function upstreamLimit(message: string, metadata: any, header: (name: string) => string | null | undefined, now = Date.now()): UpstreamLimit {
  const text = `${message} ${typeof metadata?.raw === "string" ? metadata.raw : ""}`
  // OpenRouter sends these as response headers, or copies them into the error's metadata
  const get = (name: string) => header(name) ?? metadata?.headers?.[name]
  if (/per[- ]day/i.test(text)) {
    let reset = Number(get("X-RateLimit-Reset"))
    if (reset > 0 && reset < 1e12) reset *= 1000 // seconds, not milliseconds
    const midnight = Math.ceil((now + 1) / 86_400_000) * 86_400_000
    return { source: "openrouter_daily", retryAfter: Math.max(1, Math.ceil(((reset > now ? reset : midnight) - now) / 1000)) }
  }
  const suggested = Number(metadata?.retry_after_seconds ?? get("Retry-After"))
  const retryAfter = Math.min(60, Math.max(MIN_RETRY_S, suggested > 0 ? Math.ceil(suggested) : 30))
  const upstream = /upstream/i.test(text) || String(metadata?.limit_source ?? "").startsWith("upstream")
  const provider = typeof metadata?.provider_name === "string" ? metadata.provider_name : undefined
  return { source: upstream ? "provider" : "openrouter", retryAfter, ...(upstream && provider ? { provider } : {}) }
}

export function openRouterCaller(apiKey = process.env.OPENROUTER_API_KEY ?? "", models: string | string[] = modelNames(), prompt: PromptId = PROMPT_VERSION, reasoning?: boolean): CallModel {
  const system = PROMPT_SPECS[prompt].system
  const schema = outputSchemaFor(prompt)
  const maxTokens = PROMPT_SPECS[prompt].maxTokens ?? MAX_TOKENS
  const list = Array.isArray(models) ? models : [models]
  // Hard stop: never send a request to a paid model.
  const paid = list.filter((m) => !isFreeModel(m))
  if (paid.length) throw new PaidModelError(paid)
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
    })
    const body: any = await res.json().catch(() => null)
    if (!res.ok || body?.error) {
      const status = body?.error?.code && typeof body.error.code === "number" ? body.error.code : res.status
      const message = body?.error?.message ?? `OpenRouter returned ${res.status}`
      const metadata = body?.error?.metadata
      throw new UpstreamError(status, message, status === 429 ? upstreamLimit(message, metadata, (name) => res.headers.get(name)) : undefined)
    }
    const choice = body?.choices?.[0]
    const u = body?.usage
    return {
      text: choice?.message?.content ?? "",
      finishReason: choice?.finish_reason ?? null,
      refusal: choice?.message?.refusal ?? null,
      model: body?.model,
      reasoning: typeof choice?.message?.reasoning === "string" ? choice.message.reasoning : undefined,
      tokens: u ? { prompt: u.prompt_tokens, completion: u.completion_tokens, reasoning: u.completion_tokens_details?.reasoning_tokens } : undefined,
    }
  }
}

// ── Validation helpers ───────────────────────────────────────────────────────

/** Short, model-readable list of zod issues. */
export function formatIssues(error: z.ZodError, max = 12): string {
  const lines = error.issues.slice(0, max).map((i) => `- ${i.path.length ? i.path.join(".") : "(root)"}: ${i.message}`)
  if (error.issues.length > max) lines.push(`- ...and ${error.issues.length - max} more`)
  return lines.join("\n")
}

type Parsed = { ok: true; data: AssessmentResponse; analysis?: string } | { ok: false; issues: string }

/** Checks the answer against the prompt's own format and converts it to the common result. */
export function parseModelOutput(text: string, finishReason: string | null, prompt: PromptId = PROMPT_VERSION): Parsed {
  if (finishReason === "length") return { ok: false, issues: "- (root): the response was cut off at the length limit. Keep each reason within the character limits." }
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { ok: false, issues: "- (root): the response was not valid JSON." }
  }
  const spec = PROMPT_SPECS[prompt]
  const result = spec.schema.safeParse(json)
  if (!result.success) return { ok: false, issues: formatIssues(result.error) }
  const { assessment, analysis } = spec.toResult(result.data)
  // The common result must hold for every prompt; this guards a wrong toResult.
  const common = AssessmentResponseSchema.safeParse(assessment)
  return common.success ? { ok: true, data: common.data, ...(analysis ? { analysis } : {}) } : { ok: false, issues: formatIssues(common.error) }
}

// ── Assessment with repair loop ──────────────────────────────────────────────

class AssessError extends Error {
  constructor(public code: AssessErrorCode, message = ERROR_MESSAGES[code], public retryAfter?: number) {
    super(message)
  }
}

/** Starts an empty trace for the dev panel; runAssessment fills it in as it goes, also when it fails. */
export function newTrace(models: string[] = modelNames(), prompt: PromptId = PROMPT_VERSION): AssessDebug {
  return { prompt_version: prompt, models_requested: models, user_message: "", attempts: [], total_ms: 0 }
}

export async function runAssessment(
  req: AssessmentRequest,
  callModel: CallModel,
  log: (msg: string) => void = console.warn,
  trace: AssessDebug = newTrace(),
  prompt: PromptId = PROMPT_VERSION
) {
  const started = Date.now()
  const messages: ChatMessage[] = [{ role: "user", content: buildUserMessage(req) }]
  trace.user_message = messages[0].content

  try {
    for (let attempt = 1; attempt <= MAX_REPAIRS + 1; attempt++) {
      const t0 = Date.now()
      const turn = await callModel(messages)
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
      }
      trace.attempts.push(entry)
      if (turn.refusal || turn.finishReason === "content_filter") throw new AssessError("model_refused")

      const parsed = parseModelOutput(turn.text, turn.finishReason, prompt)
      if (parsed.ok) {
        entry.valid = true
        return { assessment: parsed.data, analysis: parsed.analysis, attempts: attempt, model: turn.model }
      }

      entry.issues = parsed.issues
      log(`[assess] attempt ${attempt} invalid:\n${parsed.issues}`)
      if (attempt > MAX_REPAIRS) break
      entry.repair_message = buildRepairMessage(parsed.issues)
      messages.push({ role: "assistant", content: turn.text })
      messages.push({ role: "user", content: entry.repair_message })
    }
    throw new AssessError("model_output_invalid")
  } catch (e) {
    if (!(e instanceof AssessError)) trace.error = e instanceof Error ? `${e.name}: ${e.message}` : String(e)
    throw e
  } finally {
    trace.total_ms = Date.now() - started
  }
}

/** Dev panel data is sent in development, or in production only with ASSESS_DEBUG=1. */
export const debugEnabled = () => process.env.ASSESS_DEBUG === "1" || process.env.NODE_ENV !== "production"

// ── HTTP handler ─────────────────────────────────────────────────────────────

const STATUS: Record<AssessErrorCode, number> = {
  invalid_request: 400,
  payload_too_large: 413,
  forbidden_origin: 403,
  rate_limited: 429,
  not_configured: 503,
  model_refused: 422,
  model_output_invalid: 502,
  upstream_error: 502,
}

function fail(code: AssessErrorCode, opts: { message?: string; retryAfter?: number; source?: LimitSource; provider?: string; debug?: AssessDebug } = {}) {
  const body: AssessResult = {
    ok: false,
    error: {
      code,
      message: opts.message ?? (opts.source ? `${ERROR_MESSAGES[code]} Limit: ${limitLabel(opts.source, opts.provider)}.` : ERROR_MESSAGES[code]),
      ...(opts.retryAfter ? { retry_after_s: opts.retryAfter } : {}),
      ...(opts.source ? { limit_source: opts.source } : {}),
      ...(opts.provider ? { provider: opts.provider } : {}),
    },
    ...(opts.debug ? { debug: opts.debug } : {}),
  }
  const headers: Record<string, string> = { "Cache-Control": "no-store" }
  if (opts.retryAfter) headers["Retry-After"] = String(opts.retryAfter)
  return Response.json(body, { status: STATUS[code], headers })
}

export function clientIp(request: Request) {
  return request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown"
}

/** Browsers send Origin on cross-site POSTs; reject any that is not this site. */
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin")
  if (!origin) return true
  try {
    return new URL(origin).host === (request.headers.get("x-forwarded-host") ?? request.headers.get("host"))
  } catch {
    return false
  }
}

/** Optional model chosen in the UI; absent means the configured default (with fallback). */
const ModelIdSchema = z.string().max(120).regex(/^[\w.\-/:]+$/).optional()

export async function handleAssess(
  request: Request,
  deps: { callModel?: CallModel; rateLimit?: typeof checkRateLimit; isAllowedModel?: (id: string) => Promise<boolean>; reasonsAlways?: (id: string) => Promise<boolean> } = {}
): Promise<Response> {
  if (!sameOrigin(request)) return fail("forbidden_origin")

  // Size cap before parsing: read at most requestBytes.
  const declared = Number(request.headers.get("content-length") ?? 0)
  if (declared > LIMITS.requestBytes) return fail("payload_too_large")
  const raw = await request.text()
  if (new TextEncoder().encode(raw).length > LIMITS.requestBytes) return fail("payload_too_large")

  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return fail("invalid_request", { message: "The request body is not valid JSON." })
  }
  // "model", "prompt" and "reasoning" sit next to the case; they are not part of what the model sees.
  const { model: requested, prompt: requestedPrompt, reasoning: requestedReasoning, ...caseBody } = (body && typeof body === "object" ? body : {}) as Record<string, unknown>
  const input = AssessmentRequestSchema.safeParse(caseBody)
  if (!input.success) return fail("invalid_request", { message: `${ERROR_MESSAGES.invalid_request}\n${formatIssues(input.error, 5)}` })
  // A prompt is chosen by id only; the texts stay on the server.
  const prompt = PromptIdSchema.optional().safeParse(requestedPrompt)
  if (!prompt.success) return fail("invalid_request", { message: "Unknown prompt." })
  const promptId: PromptId = prompt.data ?? PROMPT_VERSION
  const reasoning = z.boolean().optional().safeParse(requestedReasoning)
  if (!reasoning.success) return fail("invalid_request", { message: "\"reasoning\" must be true or false." })
  const model = ModelIdSchema.safeParse(requested)
  if (!model.success) return fail("invalid_request", { message: "The model name is not valid." })
  if (model.data && !(await (deps.isAllowedModel ?? isAllowedModel)(model.data)))
    return fail("invalid_request", { message: `"${model.data}" is not one of the models this app offers.` })

  if (!deps.callModel && !process.env.OPENROUTER_API_KEY) return fail("not_configured")
  if (!deps.callModel && !modelNames().every(isFreeModel)) {
    console.error(`[assess] ${new PaidModelError(modelNames().filter((m) => !isFreeModel(m))).message}`)
    return fail("not_configured")
  }

  try {
    const limit = await (deps.rateLimit ?? checkRateLimit)(clientIp(request))
    if (!limit.allowed) return fail("rate_limited", { retryAfter: limit.retryAfterSeconds, source: `sourcecheck_${limit.window}` })
  } catch (e) {
    console.error("[assess] rate limit store failed", e)
    return fail("upstream_error")
  }

  const trace = newTrace(undefined, promptId)
  const debug = debugEnabled() ? trace : undefined
  try {
    // A chosen model runs alone (no fallback), so repeated test runs really use that model.
    const models = model.data ? [model.data] : deps.callModel ? modelNames() : await defaultModels()
    // A model that always reasons gets no switch (it would be ignored or refused); its result says reasoning was on.
    const always = !!model.data && (await (deps.reasonsAlways ?? (deps.callModel ? async () => false : reasonsAlways))(model.data))
    const reasoningUsed = always ? true : reasoning.data
    const caller = deps.callModel ?? openRouterCaller(undefined, models, promptId, always ? undefined : reasoning.data)
    trace.models_requested = models
    const { assessment, analysis, attempts, model: answered } = await runAssessment(input.data, caller, undefined, trace, promptId)
    // Reported by the provider, over all attempts; shows whether the switch was obeyed.
    const reasoningTokens = trace.attempts.map((a) => a.tokens?.reasoning).filter((n): n is number => n != null)
    const body: AssessResult = {
      ok: true,
      assessment,
      ...(analysis ? { analysis } : {}),
      meta: {
        model: answered ?? model.data ?? modelName(),
        prompt_version: promptId,
        attempts,
        ...(reasoningUsed === undefined ? {} : { reasoning: reasoningUsed }),
        ...(reasoningTokens.length ? { reasoning_tokens: reasoningTokens.reduce((a, b) => a + b, 0) } : {}),
      },
      ...(debug ? { debug } : {}),
    }
    return Response.json(body, { headers: { "Cache-Control": "no-store" } })
  } catch (e) {
    if (e instanceof AssessError) return fail(e.code, { message: e.message, debug })
    if (e instanceof UpstreamError) {
      console.error(`[assess] OpenRouter ${e.status}: ${e.message}`)
      if (e.status === 429) {
        const l = e.limit ?? { source: "openrouter" as const, retryAfter: 30 }
        return fail("rate_limited", { retryAfter: l.retryAfter, source: l.source, provider: l.provider, debug })
      }
      if (e.status === 401 || e.status === 403) return fail("not_configured", { debug })
    }
    console.error("[assess] model call failed", e)
    return fail("upstream_error", { debug })
  }
}

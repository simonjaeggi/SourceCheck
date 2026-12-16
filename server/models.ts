/**
 * GET /api/models: the models this app offers, for the model picker.
 *
 * Read from OpenRouter's model list, so it follows the free models as they rotate: every
 * model that is free (":free", zero price) and supports structured outputs (json_schema),
 * which the assessment requires (provider.require_parameters), and whose reasoning can
 * be switched off (reasoning.mandatory false) or is always on (mandatory true; marked
 * reasoning_always, the switch is ignored for it). Models whose reasoning OpenRouter
 * doesn't describe are left out. Routers and aliases ("openrouter/free", ids starting with "~") are left out, so
 * a test run names the model it really used. Cached per instance for an hour.
 */
import { DEFAULT_MODELS, isFreeModel, modelNames } from "./assess.js"

const MODELS_URL = "https://openrouter.ai/api/v1/models"
const CACHE_MS = 3_600_000

/** How many models the default list falls back through. */
const MAX_DEFAULT = 3

/** reasoning_always: the model always reasons; the reasoning switch can't turn it off. */
export type ModelInfo = { id: string; name: string; context_length: number | null; reasoning_always: boolean }
export type ModelsResult = { ok: true; models: ModelInfo[]; default: string[] } | { ok: false; error: { message: string } }

let cache: { at: number; models: ModelInfo[] } | null = null

export async function compatibleModels(fetcher: typeof fetch = fetch): Promise<ModelInfo[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.models
  const res = await fetcher(MODELS_URL, { headers: { "User-Agent": "SourceCheck-prototype" }, signal: AbortSignal.timeout(10_000) })
  if (!res.ok) throw new Error(`OpenRouter model list returned ${res.status}`)
  const body: any = await res.json()
  const models: ModelInfo[] = (body.data ?? [])
    .filter((m: any) => typeof m.id === "string" && m.id.endsWith(":free") && !m.id.startsWith("~"))
    .filter((m: any) => Number(m.pricing?.prompt ?? 1) === 0 && Number(m.pricing?.completion ?? 1) === 0)
    .filter((m: any) => {
      const params: string[] = m.supported_parameters ?? []
      const switchable = params.includes("reasoning") && m.reasoning?.mandatory === false
      return params.includes("structured_outputs") && (switchable || m.reasoning?.mandatory === true)
    })
    .map((m: any) => ({ id: m.id, name: m.name ?? m.id, context_length: m.context_length ?? null, reasoning_always: m.reasoning.mandatory === true }))
    .sort((a: ModelInfo, b: ModelInfo) => a.name.localeCompare(b.name))
  cache = { at: Date.now(), models }
  return models
}

/**
 * The models "Default" uses, in fallback order: OPENROUTER_MODEL if set; otherwise the
 * offered models whose reasoning can be switched off (so the switch holds whichever one
 * answers), DEFAULT_MODELS first while they are offered, at most MAX_DEFAULT; only if
 * there are none, the models that always reason;
 * DEFAULT_MODELS if the list can't be loaded or is empty.
 */
export async function defaultModels(fetcher?: typeof fetch): Promise<string[]> {
  if (process.env.OPENROUTER_MODEL?.trim()) return modelNames()
  try {
    const offered = await compatibleModels(fetcher)
    const switchable = offered.filter((m) => !m.reasoning_always).map((m) => m.id)
    const ids = switchable.length ? switchable : offered.map((m) => m.id)
    const ordered = [...DEFAULT_MODELS.filter((m) => ids.includes(m)), ...ids.filter((m) => !DEFAULT_MODELS.includes(m))]
    return ordered.length ? ordered.slice(0, MAX_DEFAULT) : DEFAULT_MODELS
  } catch {
    return DEFAULT_MODELS
  }
}

/** Whether an offered model always reasons; false if unknown or the list can't be loaded. */
export async function reasonsAlways(id: string, fetcher?: typeof fetch): Promise<boolean> {
  try {
    return (await compatibleModels(fetcher)).some((m) => m.id === id && m.reasoning_always)
  } catch {
    return false
  }
}

/** A model the client may ask for: in the offered list, or one of the configured defaults. */
export async function isAllowedModel(id: string, fetcher?: typeof fetch): Promise<boolean> {
  if (!isFreeModel(id)) return false
  if (modelNames().includes(id)) return true
  try {
    return (await compatibleModels(fetcher)).some((m) => m.id === id)
  } catch {
    return false
  }
}

export async function handleModels(_request: Request, deps: { fetcher?: typeof fetch } = {}): Promise<Response> {
  try {
    const models = await compatibleModels(deps.fetcher)
    const body: ModelsResult = { ok: true, models, default: await defaultModels(deps.fetcher) }
    return Response.json(body, { headers: { "Cache-Control": "public, max-age=600" } })
  } catch (e) {
    console.error("[models]", e)
    const body: ModelsResult = { ok: false, error: { message: "The model list could not be loaded from OpenRouter." } }
    return Response.json(body, { status: 502 })
  }
}

/** For tests. */
export const resetModelCache = () => { cache = null }

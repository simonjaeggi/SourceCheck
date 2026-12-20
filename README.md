# SourceCheck

Paste a reference list and some context about your paper, and get every source looked up and rated.
"Analyze sources" looks each reference up in OpenAlex (`/api/lookup`). "Load example" fills in the gold-standard sources
(Thesis A: sources 1–5, Thesis B: sources 6–10, each with its own thesis context) or a demo list. "Assess" has an LLM rate
a source through OpenRouter (`/api/assess`), with the OpenAlex facts in the prompt.

One page (React 19, Vite, Tailwind 4, shadcn/ui, Recharts) and a small API (Hono, zod). No database, no accounts: what you
enter stays in the browser tab. Colours come from `@bottomstearablesesameremover/tokens`, API basics from `…/api-kit`.

## Run

```bash
pnpm install
pnpm dev          # pages on http://localhost:5173, API behind /api; settings from .env.local
pnpm test         # offline: model and OpenAlex are stubbed, no cost
pnpm typecheck
pnpm lint         # pnpm format fixes what it can
pnpm build        # dist/client and dist/server
pnpm start        # the built server, serving the built pages
```

## Deployment

One Vercel project: `pnpm build:vercel` writes `.vercel/output`, with the pages as static files and the API as one function.
Set these in Vercel → Project → Settings → Environment Variables (locally: `.env.local`, see `.env.example`):

| Variable                                                                | Required             | Purpose                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OPENROUTER_API_KEY`                                                    | yes                  | OpenRouter API key. Without it the UI shows "not set up".                                                                                                                                                                                                                                                             |
| `OPENALEX_API_KEY`                                                      | strongly recommended | Free key from openalex.org/settings/api ($1/day of credit, about 1,000 title searches). Without it every request shares an anonymous budget per IP and title searches get throttled quickly; on Vercel that IP is shared with other projects.                                                                         |
| `OPENROUTER_MODEL`                                                      | no                   | Free OpenRouter model id(s), comma-separated in fallback order. If unset, "Default" uses the offered models (see Model picker), `nvidia/nemotron-3.5-super-vl:free` first while it is offered, at most three. Must end in `:free` (or be `openrouter/free`) and support structured outputs; anything else is refused. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN`                                  | for real rate limits | Set automatically when you add Upstash Redis from the Vercel Marketplace. Without them limits are per instance only.                                                                                                                                                                                                  |
| `RATE_LIMIT_PER_MINUTE` / `RATE_LIMIT_PER_DAY` / `GLOBAL_LIMIT_PER_DAY` | no                   | AI assessment. Defaults 5 / 40 per IP, 300 in total per day. Raise them for long test runs, or set `0` (or `off`) to turn a limit off. Unset or invalid values use the default.                                                                                                                                       |
| `ASSESS_DEBUG`                                                          | no                   | `1` sends the dev panel data (raw LLM output, zod issues, repair prompts) in production too. On by default in `pnpm dev`, off in production.                                                                                                                                                                          |
| `LOOKUP_LIMIT_PER_MINUTE` / `LOOKUP_LIMIT_PER_DAY`                      | no                   | OpenAlex lookup. Defaults 6 / 60 per IP; `0` or `off` turns a limit off.                                                                                                                                                                                                                                              |

How a lookup works (plain code, no AI): references with a DOI are fetched in one batch (`/works?filter=doi:…`);
the rest are searched by title (`/works?search=…`) and only accepted when the found title matches the reference
(otherwise listed as "Not matched"). Author h-indexes and institutions come from one batched `/authors` request.
OpenAlex only supplies facts; there are no heuristic scores. A source has no rating until the AI has assessed it
("Assess" per row, or "Assess all", which runs them one after the other). The AI judges all eight criteria, including
whether the age suits the field, against the overall thesis context (topic and research question), not a per-source use.
The score is the mean of the rated criteria (0 to 10, "no rating" left out); the traffic light is the AI's overall verdict.
The API still accepts an optional `use_of_source`, so gold-standard runs can pass the same facts the experts see.

Free models on OpenRouter have their own limits (about 20 requests per minute, and a daily cap that is low unless the account has bought credits);
when they hit, the UI shows "too many assessments". Free-model providers may log prompts, so thesis texts go to them.

How a request is limited: same-origin check, 12 KB body cap, strict zod input with per-field caps, rate limit, then the model call (OpenRouter chat completions with a strict `json_schema` response format, routed only to providers that honour it).
The model must return JSON matching `AssessmentResponseSchema` (strict zod); if it does not, the zod issues are sent back
to it, at most twice (3 model calls in total). After that the UI shows an error.

## Where things live

- `src/shared/` used by pages and API: the zod schemas of every request and answer (`assessment.ts`, `lookup.ts`,
  `models.ts`, `work.ts`), prompt ids (`prompts.ts`), scoring, reference and BibTeX input, exports
- `src/server/app.ts` the Hono app; `main.ts` runs it on Node, `vercel.ts` as the Vercel Function
- `src/server/features/lookup/` `/api/lookup`; `openalex.ts` is the OpenAlex client (DOI batch, title search, match check)
- `src/server/features/assess/` `/api/assess`; `service.ts` the model call and repair loop, `prompt.ts` the prompts,
  `fewshot.ts` the worked examples
- `src/server/features/models/` `/api/models`: the models offered in the picker, read from OpenRouter; a model chosen in
  the UI must be on that list
- `src/server/lib/` same-site check, body limit, rate limit
- `src/client/App.tsx` page layout; `components/app/` the app's parts, `components/ui/` shadcn components
- `test/` offline tests; `scripts/check_run.py` checks an exported test run

## Data sources

- In use: OpenAlex (cited_by_count, fwci, citation_normalized_percentile, is_retracted, primary_location.source, open_access, authors' h-index, abstract)
- Possible later: Semantic Scholar Graph API (influentialCitationCount, publicationTypes, tldr)
- Crossref: publisher metadata (ACM has no public metadata API of its own; its DOIs are in Crossref)

## Model choice, export and test runs

- **Model picker** (next to "Assess all"): "Default" uses `OPENROUTER_MODEL` with fallback; any other entry runs that one free model only, with no fallback. The list follows OpenRouter as its free models change (refreshed hourly): every free model with structured outputs whose reasoning can be switched off or is always on (`reasoning.mandatory` false or true in OpenRouter's model list). A model that always reasons is marked "always reasons": the reasoning switch is greyed out for it, the server sends it no switch, and its results record reasoning on (also in a test run where the switch is off for the other models). "Default" uses only models whose reasoning can be switched, and models that always reason only if there are none. Routers and aliases (`openrouter/free`, ids starting with `~`) are left out, so a test run records the model it really used.
- **Reasoning switch** (next to the prompt picker, and in Test runs): turns the model's hidden reasoning before its answer on or off (default off; a model that always reasons shows it on and greyed out). The setting and the reasoning tokens the provider reports are in every export, so you can check that "off" was obeyed.
- **Prompt picker** (next to the model picker, and in Test runs): chooses which assessment prompt is used. The prompts are defined in code only: ids and labels in `src/shared/prompts.ts`, texts and answer formats in `PROMPT_SPECS` in `src/server/features/assess/prompt.ts`. The browser sends just the id, and the server rejects unknown ids, so prompts cannot be edited or injected from the page. To add one, add its id there and its spec here; TypeScript fails until both exist. The id is recorded as `prompt_version` in every result and export. The default is `fs-1` (few-shot), with reasoning off; a choice made in the browser is remembered there.

  Four prompts, all sharing the same core (what the model receives, how to judge, the scale, the eight criteria with their anchors from expert form v2, the overall rating); only the technique differs:

  | id      | Technique                                                                                          | Answer per criterion                |
  | ------- | -------------------------------------------------------------------------------------------------- | ----------------------------------- |
  | `v2.1`  | the original: reason first, then rating (a light chain of thought)                                 | reason, rating                      |
  | `zs-1`  | zero-shot: no examples, no reasoning step                                                          | rating, reason                      |
  | `cot-1` | chain of thought: a step-by-step `analysis` before any rating; kept with the result and in exports | analysis first, then reason, rating |
  | `fs-1`  | few-shot: `zs-1` plus three fictional worked examples (`src/server/features/assess/fewshot.ts`)    | rating, reason                      |

  The few-shot examples are provisional: whether they stay as they are is still being investigated, so few-shot results may not be comparable across versions.

  Chain of thought gets a 10,000-token output limit (the others 6,000), because its written analysis comes on top of the model's hidden reasoning; at 6,000 its first answer was cut off in testing. Keep this in mind when comparing speed or attempts.

  Each prompt has its own answer schema; every answer is converted to the same result, so the UI, exports and run comparison work the same for all.
- **Advanced → Export**: one JSON per paper, or all papers in one file. Each record has the reference, the OpenAlex record, the request sent to the AI, the assessment (model, prompt version, attempts, time) and the score.
- **Advanced → Test runs**: tick any number of models and set the runs per model; every model assesses all papers (or the compare selection) n times, one call at a time, in run-major order (run 1 of every model, then run 2, …). When a model hits a rate limit of its own (a busy model provider, or OpenRouter's short-term limit), its call moves to the end of the queue and the run goes on with the other models; that model rests for as long as OpenRouter suggests (at least 10 s, at most a minute). The run only waits when every remaining call belongs to a resting model, or for a limit every model shares (SourceCheck's own per minute, per day or for all users, or OpenRouter's daily limit for free models, until its reset), and it says which limit it waits for. Results are still listed and exported in the planned order (repeat, model, paper); `assessed_at` shows when each call really ran, and `rate_limit_waits` how often it was moved back or waited. After 20 rate limits a call counts as failed; when the connection drops it waits until it is back, and a server error is tried twice more before it counts as failed. Export as JSON (everything), CSV (one row per run and paper, every criterion as a rating and as a number), or a run comparison CSV: with several models it starts with a model comparison (calls, mean score, run-to-run spread, verdict agreement, per-criterion means), score and verdict per paper and model, then for each model several tables (score, verdict, criteria, per paper and criterion, calls per run) with runs as columns, plus n, mean, sd, min, max, range per row, a mean row per run, and the most common rating with its agreement. Ratings map to very_good 10 … very_weak 0, verdicts to 2/1/0; "no rating" and failed calls stay empty and are not averaged. Test runs do not change the ratings shown in the source list.
- **Advanced → Combine runs**: load one or more test-run JSON files, group the results by file, model, repeat, paper, prompt, reasoning or status, remove single results or whole groups, change the repeat number of a result or a whole group, and download everything as one JSON in the same format. Useful after a stopped run: combine it with a short follow-up run. The files stay in the browser.

## Add details

Sources OpenAlex does not have (not found, or web sources) have an **Add details** button. Paste a DOI to look it up in OpenAlex, or enter the facts yourself, using the same rows as the expert form: how the source is used (sent as `use_of_source`, so relevance is judged for that use), type, published in, authors, year, peer review, venue metric, citations, link, abstract. The source then appears in the list, marked "Added by you", and can be assessed and included in test runs. The AI gets only your facts and the reference, with citations "not indexed in OpenAlex" unless you say otherwise. Nothing is checked automatically.

Found sources have **Edit details** in their detail sheet. A filled field replaces OpenAlex's value for that fact; for example, how the source is used or the venue metric (OpenAlex has neither), or a citation count as of a fixed date. Changing details clears that source's earlier assessment. Exports record `origin` and `details` for every paper.

### Details in the text input

In text mode, a reference can carry its details on the lines right under it. Only an exact `::: details` line opens a block and only `:::` closes it, so ordinary references never trigger it:

    Felten, E., Raj, M., & Seamans, R. (2021). Occupational, industry, and geographic exposure … Strategic Management Journal, 42(12), 2195-2217.
    ::: details
    use: Methodological basis of the entire thesis …
    venue metric: SJR 2025: 10.15, Q1
    citations: 744
    doi: 10.1002/smj.3286
    abstract: -
    :::

Keys: title, use, type, venue, authors, year, peer review, venue metric, citations, link, abstract, doi (spaces, dashes and underscores are interchangeable). `doi` looks the source up by that DOI; `-` leaves a fact out of what the AI gets (here, the OpenAlex abstract the experts did not see). After "Analyze sources", found sources get the details on top of OpenAlex; sources OpenAlex does not have become "Added by you". Unknown keys, unclosed blocks and blocks without a reference are listed with their line number and block the analysis. The gold-standard examples use this to load every fact from the expert form.

## Intro and guide

On the first visit in a browser, a short spotlight tour highlights the main parts of the page one by one (references, thesis context, Analyze, results, Advanced, How it works). It is remembered in localStorage (`sourcecheck-intro-seen`) and can be reopened from **Show the intro** on the How it works page (`#how-it-works`), which explains the matching rules, details and traffic light in diagrams.

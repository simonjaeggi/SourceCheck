# Working on this repo

Read README.md first: what the app does, scripts, where things live.

- **Contract first.** Every API route is a `createRoute` with zod schemas for its request and every response. The schemas
  live in `src/shared/`, because the pages use them too. Never read a body unvalidated.
- **No public API.** All routes are internal (`/api/...`, used by this page only) and unversioned. One that other apps or
  people call would go under `/api/v1`.
- **Layers.** `routes.ts` validates, limits and answers; `service.ts` and `openalex.ts` do the work and know nothing about
  HTTP answers. Outside answers (OpenAlex, OpenRouter) are typed with every field optional: they can be missing.
- **POST routes** pass `guard()` (same site, body size) and the rate limit before anything that costs money.
- **Prompts** are code: ids in `src/shared/prompts.ts`, texts in `src/server/features/assess/prompt.ts`. The browser only
  sends an id. Changing a prompt's text makes results incomparable with earlier runs: add a new id instead.
- **Exports and run files** are read by analyses outside this repo (`scripts/check_run.py`): don't rename their fields.
- **localStorage keys** (`sourcecheck-*`, `design-theme`) stay as they are, or people lose their choices.
- **Styling.** Tailwind with the token colours (`bg-background`, `text-muted-foreground`, `text-red`, `bg-signal-amber`,
  …); never hex or Tailwind's own red/amber/green. No decorative effects. `data-tour` marks what the intro points at.
- **Imports** keep their `.ts`/`.tsx` extension (Node runs the server's TypeScript directly).
- `docs/` is private notes and stays out of git.
- Before pushing: `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build` must pass (CI runs the same).

import { createApp as createApiApp } from "@bottomstearablesesameremover/api-kit";
import { type AssessDeps, assessRoutes } from "./features/assess/routes.ts";
import { type LookupDeps, lookupRoutes } from "./features/lookup/routes.ts";
import { modelRoutes } from "./features/models/routes.ts";

// The whole server. There are no accounts and no database: every route serves this app's own pages, so none is
// versioned or public (a same-site check and rate limits protect the two that cost something). A new feature adds one
// `.route()` line.

/** Replaced in tests, so they need no network and no keys. */
export interface AppOptions {
  assess?: AssessDeps;
  lookup?: LookupDeps;
  models?: typeof fetch;
}

export const createApp = ({ assess, lookup, models }: AppOptions = {}) =>
  // createApp: request ids, secure headers, a JSON 404 for unknown /api paths and a JSON 500 for errors.
  createApiApp()
    .use("/api/*", async (c, next) => {
      await next();
      if (!c.res.headers.has("cache-control")) c.header("cache-control", "no-store");
    })
    .route("/api", assessRoutes(assess))
    .route("/api", lookupRoutes(lookup))
    .route("/api", modelRoutes(models));

/** The app's type, for the typed client (src/client/lib/api.ts). */
export type AppType = ReturnType<typeof createApp>;

import { envVar, readEnv as readEnvWith } from "@bottomstearablesesameremover/api-kit";
import { z } from "zod";

// What the server needs to start. Everything else is optional and read where it's used, because the app also runs
// without it (no key: "not set up"; no Redis: limits per instance): features/assess/service.ts, features/lookup/
// openalex.ts, lib/rate-limit.ts. The full list, with defaults, is in .env.example.
const Env = z.object({ NODE_ENV: envVar.nodeEnv(), PORT: envVar.port() });

export const readEnv = (source: Record<string, string | undefined> = process.env) => readEnvWith(Env, source);

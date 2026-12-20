import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createApp } from "./app.ts";
import { readEnv } from "./env.ts";

// Runs the server with Node: `pnpm dev` (API only, Vite serves the pages) or `pnpm start` after `pnpm build`
// (API and the built pages, e.g. in Docker or on any host). On Vercel, vercel.ts is used instead.

const env = readEnv();
const app = createApp();

if (env.NODE_ENV === "production") {
  const index = serveStatic({ path: "./dist/client/index.html" });
  app.use("/*", serveStatic({ root: "./dist/client" }));
  // Any other address gets index.html; /api paths don't, so an unknown one stays a JSON 404.
  app.get("*", (c, next) => (c.req.path.startsWith("/api/") ? next() : index(c, next)));
}

serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`API on http://localhost:${info.port}/api`);
});

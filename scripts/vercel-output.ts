// After `pnpm build`: lays out Vercel's Build Output API (.vercel/output), which Vercel deploys as is.
// - static/: the pages (dist/client), on the CDN
// - functions/api.func: the server bundle (dist/server/vercel.js) as one Node function, answering every /api path
// - config.json: /api → the function; existing files as they are; any other path → index.html (client-side routes)
import { cp, rm, writeFile } from "node:fs/promises";

const out = ".vercel/output";
const fn = `${out}/functions/api.func`;
const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;

await rm(out, { recursive: true, force: true });
await cp("dist/client", `${out}/static`, { recursive: true });
await cp("dist/server", fn, { recursive: true });
await writeFile(`${fn}/package.json`, json({ type: "module" }));
await writeFile(
  `${fn}/.vc-config.json`,
  json({
    runtime: "nodejs26.x",
    handler: "vercel.js",
    launcherType: "Nodejs",
    supportsResponseStreaming: true,
    // free models are slow (30 to 50 s per call) and an assessment can take three calls; 300 s is the Hobby maximum
    maxDuration: 300,
  }),
);
await writeFile(
  `${out}/config.json`,
  json({
    version: 3,
    routes: [{ src: "^/api(?:/.*)?$", dest: "/api" }, { handle: "filesystem" }, { src: "/.*", dest: "/index.html" }],
  }),
);
console.log(`Wrote ${out}`);

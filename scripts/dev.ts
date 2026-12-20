// `pnpm dev`: the API (Node, restarts on change) and Vite (pages, hot reload, proxies /api) side by side.
// Stopping one stops both. The API listens on API_PORT (default 3000), whatever PORT says: tools that start the dev
// server often set PORT to the address they open, which is Vite's. Settings come from .env.local (see .env.example).
import { type ChildProcess, spawn } from "node:child_process";

const apiPort = process.env.API_PORT ?? "3000";
const env = { ...process.env, API_PORT: apiPort };

const run = (args: string[], extra: Record<string, string> = {}): ChildProcess =>
  spawn(process.execPath, args, { stdio: "inherit", env: { ...env, ...extra } });

const children = [
  run(["--watch", "--env-file-if-exists=.env.local", "src/server/main.ts"], { PORT: apiPort }),
  run(["node_modules/vite/bin/vite.js"]),
];

const stop = (code = 0) => {
  for (const c of children) c.kill();
  process.exit(code);
};
for (const c of children) c.on("exit", (code) => stop(code ?? 0));
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());

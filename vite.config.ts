import { themeScript } from "@bottomstearablesesameremover/tokens";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** Puts the saved palette and light/dark mode on <html> before the first paint (choice kept in this browser). */
const theme = (): Plugin => ({
  name: "theme-script",
  transformIndexHtml: () => [
    // the key SourceCheck has always used, so earlier choices stay
    { tag: "script", children: themeScript({ storageKey: "design-theme" }), injectTo: "head-prepend" },
  ],
});

// Two builds from one config:
// - `vite build`: the pages → dist/client (static files).
// - `vite build --ssr`: the server → dist/server, one self-contained bundle per entry, so it runs with plain `node`
//   and as a Vercel Function without node_modules.
export default defineConfig(({ isSsrBuild }) =>
  isSsrBuild
    ? {
        build: {
          ssr: true,
          outDir: "dist/server",
          target: "node26",
          rolldownOptions: { input: { main: "src/server/main.ts", vercel: "src/server/vercel.ts" } },
        },
        ssr: { noExternal: true, target: "node" },
      }
    : {
        plugins: [react(), tailwindcss(), theme()],
        resolve: { tsconfigPaths: true }, // "@/…" is src/client/… (tsconfig.json), as shadcn expects
        build: { outDir: "dist/client" },
        server: {
          // the browser's Host stays, so the API's same-site check (lib/guard.ts) works as it does live
          proxy: { "/api": { target: `http://localhost:${process.env.API_PORT ?? 3000}`, changeOrigin: false } },
        },
      },
);

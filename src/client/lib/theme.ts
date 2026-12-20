import { DEFAULT_PALETTE, type ThemeWindow } from "@bottomstearablesesameremover/tokens";
import { useEffect, useState } from "react";

// The theme script in index.html (vite.config.ts) applies the palette and mode and keeps the choice in this browser.
// This lets the pages read and change it.
declare global {
  interface Window extends ThemeWindow {}
}

export type Theme = ReturnType<NonNullable<ThemeWindow["__getTheme"]>>;
export type Mode = Theme["mode"];

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(
    () => window.__getTheme?.() ?? { mode: "system", palette: DEFAULT_PALETTE },
  );
  const [dark, setDark] = useState(() => document.documentElement.dataset.mode === "dark");

  useEffect(() => {
    // data-mode also changes when the system switches while mode is "system".
    const observer = new MutationObserver(() => setDark(document.documentElement.dataset.mode === "dark"));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode"] });
    return () => observer.disconnect();
  }, []);

  const update = (next: Partial<Theme>) => {
    window.__setTheme?.(next);
    setTheme((t) => ({ ...t, ...next }));
  };
  return { theme, dark, update };
}

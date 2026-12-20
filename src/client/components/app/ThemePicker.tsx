import { palettes } from "@bottomstearablesesameremover/tokens";
import { Monitor, Moon, Palette, Sun } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.tsx";
import { type Mode, useTheme } from "@/lib/theme.ts";

const SYSTEM = { mode: "system" as Mode, label: "System", Icon: Monitor };
const MODES = [
  SYSTEM,
  { mode: "light" as Mode, label: "Light", Icon: Sun },
  { mode: "dark" as Mode, label: "Dark", Icon: Moon },
];

/** Palette (from design.jaeggisimon.ch) and light/dark mode, remembered in this browser. */
export function ThemePicker() {
  const { theme, update } = useTheme();
  const i = MODES.findIndex((m) => m.mode === theme.mode);
  const current = MODES[i] ?? SYSTEM;
  const next = MODES[(Math.max(i, 0) + 1) % MODES.length] ?? SYSTEM;

  return (
    <div className="flex shrink-0 items-center gap-1">
      {/* A transparent select over the chip, so it opens the native list on every screen size. */}
      <label className="bg-background/80 text-muted-foreground hover:text-foreground focus-within:ring-ring/50 relative inline-flex h-8 items-center gap-1.5 rounded-md border px-2 text-sm shadow-xs focus-within:ring-[3px]">
        <Palette className="size-4" />
        <span className="hidden sm:inline">{palettes.find((p) => p.id === theme.palette)?.name ?? "Palette"}</span>
        <select
          value={theme.palette}
          onChange={(e) => update({ palette: e.target.value })}
          aria-label="Colour palette"
          className="absolute inset-0 cursor-pointer opacity-0"
        >
          {palettes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            onClick={() => update({ mode: next.mode })}
            aria-label={`Mode: ${current.label}. Switch to ${next.label}`}
          >
            <current.Icon />
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          {current.label} mode · click for {next.label.toLowerCase()}
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

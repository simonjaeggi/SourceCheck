import { Cpu, Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.tsx";
import { cn } from "@/lib/utils.ts";
import type { ModelOption } from "../../../shared/models.ts";

/** "" = the server's default list (first model, falling back to the next). */
export const DEFAULT_MODEL = "";

export function modelLabel(id: string, models: ModelOption[], defaults: string[]) {
  if (!id)
    return `Default (${defaults.map((d) => models.find((m) => m.id === d)?.name ?? d).join(" → ") || "server setting"})`;
  return models.find((m) => m.id === id)?.name ?? id;
}

/** Native select of the models the server offers. */
export function ModelPicker({
  value,
  onChange,
  models,
  defaults,
  allowDefault = true,
  className,
  disabled,
}: {
  value: string;
  onChange: (id: string) => void;
  models: ModelOption[];
  defaults: string[];
  allowDefault?: boolean;
  className?: string;
  disabled?: boolean;
}) {
  const known = models.some((m) => m.id === value);
  return (
    <label
      className={cn(
        "bg-background focus-within:ring-ring/50 inline-flex h-8 min-w-0 items-center gap-1.5 rounded-md border px-2 text-xs shadow-xs focus-within:ring-[3px]",
        className,
      )}
    >
      <Cpu className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
      <span className="sr-only">Model</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="min-w-0 flex-1 cursor-pointer truncate bg-transparent outline-none disabled:cursor-not-allowed"
      >
        {allowDefault && <option value={DEFAULT_MODEL}>{modelLabel(DEFAULT_MODEL, models, defaults)}</option>}
        {value && !known && <option value={value}>{value}</option>}
        {models.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
            {m.reasoning_always ? " · always reasons" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The rule behind the model list, and which models it gives right now. */
export function ModelInfo({
  models,
  defaults,
  className,
}: {
  models: ModelOption[];
  defaults?: string[];
  className?: string;
}) {
  const name = (id: string) => (models.find((m) => m.id === id)?.name ?? id).replace(/\s*\(free\)$/i, "");
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className={cn(
            "text-muted-foreground hover:text-foreground inline-flex size-6 shrink-0 items-center justify-center rounded-md",
            className,
          )}
          aria-label="Which models are offered"
        >
          <Info className="size-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="flex max-w-sm flex-col gap-1.5 text-left text-balance">
        <p>
          Every free OpenRouter model that can answer in a fixed format (structured output). The list follows
          OpenRouter, so models come and go as free offers change.
        </p>
        {models.some((m) => m.reasoning_always) && (
          <p>
            Models marked &ldquo;always reasons&rdquo; can't switch reasoning off: the switch is greyed out for them,
            and their results count as reasoning on. Default prefers models whose reasoning can be switched.
          </p>
        )}
        <p>
          {models.length
            ? `Offered now: ${models.map((m) => name(m.id) + (m.reasoning_always ? " (always reasons)" : "")).join(", ")}.`
            : "The model list is loading or could not be loaded."}
          {defaults?.length ? ` Default tries ${defaults.map(name).join(", then ")}.` : ""}
        </p>
        <p>More under How it works.</p>
      </TooltipContent>
    </Tooltip>
  );
}

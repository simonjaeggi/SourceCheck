import NumberFlow from "@number-flow/react";
import { cn } from "@/lib/utils.ts";
import type { Signal } from "../../../shared/scoring.ts";

const LABEL: Record<Signal, string> = { green: "Suitable", amber: "Usable with reservations", red: "Not usable" };

/** `signal` null = not assessed yet: all three lights off. */
export function TrafficLight({ signal, className }: { signal: Signal | null; className?: string }) {
  const on = (s: Signal) => signal === s;
  return (
    <div
      className={cn("flex flex-col items-center gap-[3px] rounded-full bg-neutral-800 px-[5px] py-[6px]", className)}
      role="img"
      aria-label={signal ? LABEL[signal] : "Not assessed yet"}
      title={signal ? LABEL[signal] : "Not assessed yet"}
    >
      <span className={cn("size-2.5 rounded-full transition-colors", on("red") ? "bg-signal-red" : "bg-neutral-600")} />
      <span
        className={cn("size-2.5 rounded-full transition-colors", on("amber") ? "bg-signal-amber" : "bg-neutral-600")}
      />
      <span
        className={cn("size-2.5 rounded-full transition-colors", on("green") ? "bg-signal-green" : "bg-neutral-600")}
      />
    </div>
  );
}

export function signalLabel(s: Signal | null) {
  return s ? LABEL[s] : "Not assessed yet";
}

export function ScoreBadge({ score, signal, size = "md" }: { score: number; signal: Signal; size?: "md" | "lg" }) {
  const ring =
    signal === "green" ? "ring-signal-green/50" : signal === "amber" ? "ring-signal-amber/60" : "ring-signal-red/50";
  return (
    <div
      className={cn(
        "flex items-baseline justify-center rounded-lg bg-card shadow-xs ring-2 tabular-nums",
        ring,
        size === "lg" ? "px-3 py-1.5" : "w-16 px-2 py-1",
      )}
    >
      <NumberFlow
        locales="en-US"
        value={score}
        format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
        className={cn("font-semibold", size === "lg" ? "text-2xl" : "text-lg")}
      />
      <span className="text-muted-foreground ml-0.5 text-xs">/10</span>
    </div>
  );
}

/**
 * The mean of the rated criteria, deliberately without colour: it is a different measure
 * from the traffic light (the AI's overall verdict), so it must not look like part of it.
 */
export function MeanScore({ score, className }: { score: number; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center text-center", className)}>
      <div className="flex items-baseline tabular-nums">
        <NumberFlow
          locales="en-US"
          value={score}
          format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
          className="text-3xl font-semibold"
        />
        <span className="text-muted-foreground ml-0.5 text-sm">/10</span>
      </div>
      <p className="text-muted-foreground max-w-32 text-[11px] leading-snug">mean of the rated criteria</p>
    </div>
  );
}

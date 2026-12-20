import { Badge } from "@/components/ui/badge.tsx";
import { cn } from "@/lib/utils.ts";
import type { ScoredWork } from "../../../shared/scoring.ts";

const TONE = {
  good: "border-signal-green/40 bg-signal-green/10 text-green",
  warn: "border-signal-amber/60 bg-signal-amber/15 text-amber",
  bad: "border-signal-red/40 bg-signal-red/10 text-red",
  neutral: "",
};

export function FlagBadges({ flags, className }: { flags: ScoredWork["flags"]; className?: string }) {
  return (
    <div className={cn("flex flex-wrap gap-1", className)}>
      {flags.map((f) => (
        <Badge key={f.label} variant="outline" className={TONE[f.tone]}>
          {f.label}
        </Badge>
      ))}
    </div>
  );
}

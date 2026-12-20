import { Switch } from "@/components/ui/switch.tsx";
import { cn } from "@/lib/utils.ts";

/**
 * Turns the model's hidden reasoning before its answer on or off. `locked`: the chosen
 * model always reasons, so the switch shows on, greyed out, with a note saying why.
 */
export function ReasoningSwitch({
  value,
  onChange,
  className,
  disabled,
  locked,
}: {
  value: boolean;
  onChange: (on: boolean) => void;
  className?: string;
  disabled?: boolean;
  locked?: boolean;
}) {
  return (
    <label
      className={cn(
        "inline-flex h-8 cursor-pointer items-center gap-2 text-xs has-disabled:cursor-not-allowed",
        locked && "text-muted-foreground",
        className,
      )}
      title={
        locked
          ? "This model always reasons before it answers; it can't be switched off."
          : "Let the model think before it answers. Off is faster."
      }
    >
      <Switch checked={locked ? true : value} onCheckedChange={onChange} disabled={disabled || locked} />
      Reasoning
      {locked && <span className="text-muted-foreground text-[11px]">always on for this model</span>}
    </label>
  );
}

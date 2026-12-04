import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"

/** Turns the model's hidden reasoning before its answer on or off. */
export function ReasoningSwitch({ value, onChange, className, disabled }: { value: boolean; onChange: (on: boolean) => void; className?: string; disabled?: boolean }) {
  return (
    <label
      className={cn("inline-flex h-8 cursor-pointer items-center gap-2 text-xs has-disabled:cursor-not-allowed", className)}
      title="Let the model think before it answers. Off is faster."
    >
      <Switch checked={value} onCheckedChange={onChange} disabled={disabled} />
      Reasoning
    </label>
  )
}

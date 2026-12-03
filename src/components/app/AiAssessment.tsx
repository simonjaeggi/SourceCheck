import { useState } from "react"
import { AlertTriangle, Brain, ChevronDown, ListTodo, Loader2, RotateCcw, Sparkles } from "lucide-react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Checkbox } from "@/components/ui/checkbox"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import type { ScoredWork } from "@/lib/scoring"
import type { AssessState } from "@/lib/assessClient"
import { CRITERIA, RATING_LABELS, VERDICT_LABELS, type AssessmentResponse, type Rating, type Verdict } from "@/lib/assessment"
import { DevPanel } from "./DevPanel"
import { PaperRadar } from "./PaperRadar"
import { MeanScore } from "./TrafficLight"

const RATING_TONE: Record<Rating, string> = {
  very_good: "text-emerald-700 dark:text-emerald-400",
  good: "text-emerald-700 dark:text-emerald-400",
  rather_good: "text-amber-700 dark:text-amber-400",
  rather_weak: "text-amber-700 dark:text-amber-400",
  weak: "text-red-700 dark:text-red-400",
  very_weak: "text-red-700 dark:text-red-400",
  no_rating: "text-muted-foreground",
}

/** Verdict colour as text only, matching the criterion ratings in the same table. */
const VERDICT_TEXT: Record<Verdict, string> = {
  suitable: "text-emerald-700 dark:text-emerald-400",
  usable_with_reservations: "text-amber-700 dark:text-amber-400",
  not_usable: "text-red-700 dark:text-red-400",
}

/**
 * The AI assessment of one source, judged against the overall thesis context.
 * Before it runs there is no rating at all, only the trigger.
 */
export function AiAssessment({
  item,
  state,
  context,
  problem,
  onAssess,
}: {
  item: ScoredWork
  state: AssessState | undefined
  context: string
  /** why the assessment cannot run yet (no or too long context), else null */
  problem: string | null
  onAssess: () => void
}) {
  const loading = state?.status === "loading"
  const stale = state?.status === "done" && state.context !== context.trim()
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">AI assessment</h3>
        {state?.status === "done" && (
          <Button variant="ghost" size="sm" className="ml-auto h-7" onClick={onAssess} disabled={!!problem}>
            <RotateCcw /> Assess again
          </Button>
        )}
      </div>

      {!state && (
        <div className="flex flex-col items-start gap-2 rounded-md border border-dashed px-3 py-3 text-sm">
          <p className="text-muted-foreground">
            Not assessed yet. The AI rates the eight criteria against your thesis context, using the facts from OpenAlex, and gives an overall verdict.
          </p>
          <Button onClick={onAssess} disabled={!!problem}>
            <Sparkles /> Assess with AI
          </Button>
          {problem && <p className="text-muted-foreground text-xs">{problem}</p>}
        </div>
      )}

      {loading && (
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          <Loader2 className="size-4 animate-spin" /> Assessing… free models take about half a minute.
        </p>
      )}

      {state?.status === "error" && (
        <div role="alert" className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div className="flex-1">
            <p className="font-medium">The assessment was not successful.</p>
            <p>{state.message}</p>
          </div>
          {state.code !== "not_configured" && state.code !== "invalid_request" && (
            <Button variant="ghost" size="sm" onClick={onAssess} disabled={!!problem} className="-my-1 shrink-0">
              <RotateCcw /> Retry
            </Button>
          )}
        </div>
      )}

      {state?.status === "done" && (
        <>
          {stale && <p className="text-muted-foreground text-xs">Assessed with an earlier version of your thesis context. Assess again to update it.</p>}
          <AssessmentView item={item} assessment={state.assessment} analysis={state.analysis} />
        </>
      )}

      {(state?.status === "done" || state?.status === "error") && state.debug && <DevPanel debug={state.debug} />}
    </section>
  )
}

/**
 * The AI's advice as a checklist at the top of the assessment, so it is not missed. Ticks are
 * only a working aid in this panel; they are not saved and reset when the source is assessed again.
 */
function NextSteps({ advice }: { advice: string[] }) {
  const [done, setDone] = useState<boolean[]>(() => advice.map(() => false))
  if (!advice.length) return null
  const left = done.filter((d) => !d).length
  return (
    <section className="border-primary/30 bg-[color-mix(in_oklch,var(--primary)_7%,var(--card))] rounded-lg border px-3.5 py-3">
      <div className="mb-2 flex items-center gap-2">
        <ListTodo className="text-primary size-4" />
        <h4 className="text-sm font-semibold">What to do next</h4>
        <span className="text-muted-foreground ml-auto text-xs tabular-nums">
          {left === 0 ? "all done" : `${left} of ${advice.length} open`}
        </span>
      </div>
      <ol className="flex flex-col gap-2">
        {advice.map((r, i) => (
          <li key={i}>
            <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-snug">
              <Checkbox
                checked={done[i]}
                onCheckedChange={(c) => setDone((d) => d.map((x, j) => (j === i ? c === true : x)))}
                className="mt-0.5"
                aria-label={`Step ${i + 1} done`}
              />
              <span className={cn("flex-1", done[i] && "text-muted-foreground line-through")}>
                <span className="text-muted-foreground mr-1 tabular-nums">{i + 1}.</span>
                {r}
              </span>
            </label>
          </li>
        ))}
      </ol>
    </section>
  )
}

function AssessmentView({ item, assessment: a, analysis }: { item: ScoredWork; assessment: AssessmentResponse; analysis?: string }) {
  return (
    <div className="flex flex-col gap-4">
      <NextSteps key={a.advice.join("\n")} advice={a.advice} />
      {analysis && (
        <Collapsible className="rounded-md border px-3 py-2">
          <CollapsibleTrigger className="text-muted-foreground hover:text-foreground flex w-full items-center gap-2 text-left text-xs font-medium [&[data-state=open]>svg:last-child]:rotate-180">
            <Brain className="size-3.5" />
            The AI's step-by-step analysis
            <span className="font-normal opacity-70">(chain-of-thought prompt)</span>
            <ChevronDown className="ml-auto size-3.5 transition-transform" />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <p className="text-muted-foreground mt-2 text-xs leading-relaxed whitespace-pre-wrap">{analysis}</p>
          </CollapsibleContent>
        </Collapsible>
      )}

      {/* the score sits with the chart it summarises, not with the verdict */}
      <div className="flex flex-col items-center gap-2 sm:flex-row sm:gap-4">
        <div className="w-full min-w-0 flex-1">
          {/* short criterion names: next to the score the full names get clipped; the table below has them */}
          <PaperRadar items={[item]} height={260} compact />
        </div>
        {item.overall != null && <MeanScore score={item.overall} className="sm:pr-2" />}
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Criterion</TableHead>
            <TableHead>Rating</TableHead>
            <TableHead>Reason</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {CRITERIA.map((c) => {
            const r = a.criteria[c.key]
            return (
              <TableRow key={c.key}>
                <TableCell className="align-top font-medium whitespace-normal">
                  {c.label}
                  <div className="text-muted-foreground mt-0.5 text-[10px] font-normal">{item.facts[c.key]}</div>
                </TableCell>
                <TableCell className={cn("align-top font-medium whitespace-nowrap", RATING_TONE[r.rating])}>{RATING_LABELS[r.rating]}</TableCell>
                <TableCell className="text-muted-foreground align-top text-xs whitespace-normal">{r.reason}</TableCell>
              </TableRow>
            )
          })}
          {/* the overall verdict closes the table, as the overall rating closes the expert form */}
          <TableRow className="border-t-2 hover:bg-transparent">
            <TableCell className="align-top font-semibold whitespace-normal">Overall</TableCell>
            <TableCell className={cn("align-top font-semibold whitespace-normal", VERDICT_TEXT[a.overall])}>{VERDICT_LABELS[a.overall]}</TableCell>
            <TableCell className="text-muted-foreground align-top text-xs whitespace-normal">
              {/* plain sentences like the other reasons in this table; each decisive reason on its own line */}
              <div className="flex flex-col gap-1.5">
                {a.decisive_reasons.map((r, i) => (
                  <p key={i}>{r}</p>
                ))}
              </div>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  )
}

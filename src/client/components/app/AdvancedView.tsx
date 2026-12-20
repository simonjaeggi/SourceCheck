import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { RunFilesPanel } from "@/components/app/RunFilesPanel.tsx";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card.tsx";
import { Label } from "@/components/ui/label.tsx";
import { Switch } from "@/components/ui/switch.tsx";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table.tsx";
import type { useTestRuns } from "@/lib/use-test-runs.ts";
import type { AssessState } from "../../../shared/assess-request.ts";
import type { Unmatched } from "../../../shared/lookup.ts";
import type { ModelOption } from "../../../shared/models.ts";
import type { PromptId } from "../../../shared/prompts.ts";
import { type ScoredWork, SERIES_COLORS } from "../../../shared/scoring.ts";
import type { OpenAlexWork } from "../../../shared/work.ts";
import { shortTitle } from "./PaperRadar.tsx";
import { ExportPanel, TestRunPanel } from "./ResearchTools.tsx";

export type AdvancedViews = {
  exports: boolean;
  testRuns: boolean;
  runFiles: boolean;
  timeline: boolean;
  apiFields: boolean;
};

/** Data for the export and test-run tools. */
export type ResearchProps = {
  works: OpenAlexWork[];
  selectedWorks: OpenAlexWork[];
  assess: Record<string, AssessState>;
  context: string;
  contextProblem: string | null;
  web: Unmatched[];
  models: ModelOption[];
  defaults: string[];
  model: string;
  prompt: PromptId;
  reasoning: boolean;
  runner: ReturnType<typeof useTestRuns>;
};

const VIEWS: { key: keyof AdvancedViews; label: string; desc: string }[] = [
  {
    key: "exports",
    label: "Export",
    desc: "Download the JSON of every paper: reference, OpenAlex record, AI input and assessment",
  },
  { key: "testRuns", label: "Test runs", desc: "Assess the papers n times with one model and export all answers" },
  {
    key: "runFiles",
    label: "Combine runs",
    desc: "Load test-run JSON files, remove or renumber results and download them as one file",
  },
  { key: "timeline", label: "Citation trajectory", desc: "Citations per year, from OpenAlex counts_by_year" },
  { key: "apiFields", label: "Raw indicator table", desc: "Unscored API fields for all sources (for power users)" },
];

export function AdvancedView({
  items,
  compareItems,
  views,
  onChange,
  research,
}: {
  items: ScoredWork[];
  compareItems: ScoredWork[];
  views: AdvancedViews;
  onChange: (v: AdvancedViews) => void;
  research: ResearchProps;
}) {
  return (
    <div className="flex flex-col gap-4">
      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle>Researcher views</CardTitle>
          <CardDescription>Enable additional views for more specific workflows.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 px-4 sm:grid-cols-2">
          {VIEWS.map((v) => (
            <Label
              key={v.key}
              className="hover:bg-muted/50 flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary/40"
            >
              <Switch
                checked={views[v.key]}
                onCheckedChange={(c) => onChange({ ...views, [v.key]: c })}
                className="mt-0.5"
              />
              <span>
                <span className="block font-medium">{v.label}</span>
                <span className="text-muted-foreground text-xs leading-snug">{v.desc}</span>
              </span>
            </Label>
          ))}
        </CardContent>
      </Card>

      {views.exports && (
        <ExportPanel works={research.works} assess={research.assess} context={research.context} web={research.web} />
      )}
      {(views.testRuns || research.runner.running) && (
        <TestRunPanel
          works={research.works}
          selected={research.selectedWorks}
          context={research.context}
          contextProblem={research.contextProblem}
          models={research.models}
          defaults={research.defaults}
          model={research.model}
          prompt={research.prompt}
          reasoning={research.reasoning}
          runner={research.runner}
        />
      )}
      {views.runFiles && <RunFilesPanel />}
      {/* OpenAlex-only views leave out sources you described yourself */}
      {views.timeline && (
        <Timeline
          items={(compareItems.length ? compareItems : items)
            .filter((i) => i.work._sourcecheck.origin !== "manual")
            .slice(0, compareItems.length ? 5 : 4)}
          usingSelection={compareItems.length > 0}
        />
      )}
      {views.apiFields && <ApiFields items={items.filter((i) => i.work._sourcecheck.origin !== "manual")} />}
      {!views.timeline && !views.apiFields && !views.exports && !views.testRuns && !views.runFiles && (
        <p className="text-muted-foreground py-10 text-center text-sm">No advanced views enabled.</p>
      )}
    </div>
  );
}

function Timeline({ items, usingSelection }: { items: ScoredWork[]; usingSelection: boolean }) {
  const years = new Set(items.flatMap((it) => it.work.counts_by_year.map((c) => c.year)));
  const data = [...years].sort().map((y) => {
    const row: Record<string, number> = { year: y };
    for (const [i, it] of items.entries())
      row[`s${i}`] = it.work.counts_by_year.find((c) => c.year === y)?.cited_by_count ?? 0;
    return row;
  });
  return (
    <Card className="py-4">
      <CardHeader className="px-4">
        <CardTitle>Citation trajectory</CardTitle>
        <CardDescription>
          {usingSelection
            ? "Showing your comparison selection."
            : "Showing the first four sources. Select papers to compare them here."}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-4">
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={data} margin={{ left: 0, right: 8 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="year" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
            <YAxis
              scale="log"
              domain={[1, "auto"]}
              allowDataOverflow
              tick={{ fontSize: 11 }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              contentStyle={{
                borderRadius: 8,
                fontSize: 12,
                background: "var(--popover)",
                color: "var(--popover-foreground)",
                border: "1px solid var(--border)",
              }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {items.map((it, i) => (
              <Line
                key={it.work.id}
                dataKey={`s${i}`}
                name={shortTitle(it.work.display_name, 28)}
                stroke={SERIES_COLORS[i % 5]}
                strokeWidth={2}
                dot={{ r: 2 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
        <p className="text-muted-foreground text-xs">Log scale.</p>
      </CardContent>
    </Card>
  );
}

function ApiFields({ items }: { items: ScoredWork[] }) {
  return (
    <Card className="py-4">
      <CardHeader className="px-4">
        <CardTitle>Raw indicators</CardTitle>
        <CardDescription>Fields as returned by OpenAlex.</CardDescription>
      </CardHeader>
      <CardContent className="px-4">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Source</TableHead>
              <TableHead>type</TableHead>
              <TableHead>source.type</TableHead>
              <TableHead className="text-right">cited_by_count</TableHead>
              <TableHead className="text-right">fwci</TableHead>
              <TableHead>is_core</TableHead>
              <TableHead>is_retracted</TableHead>
              <TableHead>oa_status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="text-xs">
            {items.map((it) => {
              const w = it.work;
              return (
                <TableRow key={w.id}>
                  <TableCell>{shortTitle(w.display_name, 32)}</TableCell>
                  <TableCell>{w.type}</TableCell>
                  <TableCell>{w.primary_location.source?.type ?? "null"}</TableCell>
                  <TableCell className="text-right tabular-nums">{w.cited_by_count}</TableCell>
                  <TableCell className="text-right tabular-nums">{w.fwci ?? "null"}</TableCell>
                  <TableCell>{String(w.primary_location.source?.is_core ?? false)}</TableCell>
                  <TableCell className={w.is_retracted ? "text-signal-red font-semibold" : ""}>
                    {String(w.is_retracted)}
                  </TableCell>
                  <TableCell>{w.open_access.oa_status}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

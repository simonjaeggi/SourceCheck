/**
 * Combining test-run exports: read one or more JSON files from "Test runs", drop or
 * renumber single results, and write one file in the same format (testRunExport).
 * Everything happens in the browser; nothing is sent to the server.
 */
import { EXPORT_VERSION, type TestRunConfig } from "./export-data.ts";

export type RunFileResult = {
  requested_model: string;
  run: number;
  input_index: number | null;
  work_id: string;
  title: string;
  status: string;
  prompt_version?: string;
  reasoning?: boolean;
  duration_ms?: number;
  result?: { overall?: string };
  error?: { code?: string; message?: string };
  [key: string]: unknown;
};

export type RunFile = {
  app: "SourceCheck";
  export_version: number;
  kind: "test_runs";
  exported_at: string;
  config: TestRunConfig;
  prompt_versions: string[];
  papers: { work_id: string; input_index?: number | null; [key: string]: unknown }[];
  results: RunFileResult[];
};

/** One result of a loaded file. `file` is the file's id, `index` its position in that file's results. */
export type Row = { id: string; file: string; index: number; result: RunFileResult };

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

/** Reads a test-run export; anything else (a paper export, another app's JSON) is refused. */
export function parseRunFile(text: string): { ok: true; file: RunFile } | { ok: false; error: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "not valid JSON" };
  }
  if (!isObj(data) || data.app !== "SourceCheck") return { ok: false, error: "not a SourceCheck export" };
  if (data.kind !== "test_runs")
    return { ok: false, error: data.kind === "papers" ? "a paper export, not a test run" : "not a test-run export" };
  if (!isObj(data.config) || !Array.isArray(data.papers) || !Array.isArray(data.results))
    return { ok: false, error: "config, papers or results missing" };
  const bad = data.results.findIndex(
    (r) =>
      !isObj(r) || typeof r.requested_model !== "string" || typeof r.run !== "number" || typeof r.work_id !== "string",
  );
  if (bad >= 0) return { ok: false, error: `result ${bad + 1} is incomplete` };
  // Exports from before several models could be chosen name one "model" instead of "models".
  const config = data.config;
  if (!Array.isArray(config.models) && typeof config.model === "string") {
    const { model, ...rest } = config;
    data.config = { ...rest, models: [model] };
  }
  return { ok: true, file: data as unknown as RunFile };
}

export const GROUP_BY = {
  none: "No grouping",
  file: "File",
  model: "Model",
  run: "Repeat",
  paper: "Paper",
  prompt: "Prompt",
  reasoning: "Reasoning",
  status: "Status",
} as const;
export type GroupBy = keyof typeof GROUP_BY;

/** The group a row belongs to; `run` is the row's (possibly edited) repeat number. */
export function groupOf(row: Row, by: GroupBy, run: number, fileName: (id: string) => string): string {
  const r = row.result;
  switch (by) {
    case "none":
      return "";
    case "file":
      return fileName(row.file);
    case "model":
      return r.requested_model;
    case "run":
      return `Repeat ${run}`;
    case "paper":
      return `${r.input_index == null ? "–" : r.input_index + 1}. ${r.title}`;
    case "prompt":
      return r.prompt_version ?? "unknown prompt";
    case "reasoning":
      return r.reasoning == null ? "Reasoning not recorded" : r.reasoning ? "Reasoning on" : "Reasoning off";
    case "status":
      return r.status === "done" ? "Successful" : `Failed: ${r.error?.code ?? "error"}`;
  }
}

/** Settings that differ between the files; the merged file takes the first file's. */
export function configConflicts(files: RunFile[]): string[] {
  if (files.length < 2) return [];
  const differ = (f: (c: TestRunConfig) => unknown) =>
    new Set(files.map((x) => JSON.stringify(f(x.config) ?? null))).size > 1;
  return [
    differ((c) => c.prompt) && "prompt",
    differ((c) => c.reasoning) && "reasoning",
    differ((c) => c.thesis_context.trim()) && "thesis context",
  ].filter((x): x is string => !!x);
}

/** Ids of rows that share model, repeat and paper with another kept row. */
export function duplicates(rows: Row[], runOf: (row: Row) => number): Set<string> {
  const seen = new Map<string, string[]>();
  for (const row of rows) {
    const k = `${row.result.requested_model}|${runOf(row)}|${row.result.work_id}`;
    seen.set(k, [...(seen.get(k) ?? []), row.id]);
  }
  return new Set([...seen.values()].filter((ids) => ids.length > 1).flat());
}

const earliest = (xs: (string | undefined)[]) => xs.filter((x): x is string => !!x).sort()[0];
const latest = (xs: (string | undefined)[]) =>
  xs
    .filter((x): x is string => !!x)
    .sort()
    .at(-1);

/**
 * One file in the format of testRunExport, from the kept rows. Settings come from the
 * first file; models, repeats, times and status are recomputed from what is kept.
 * The status is "done" when every model has a result (successful or failed, as in a
 * normal run) for every repeat and paper, even if a source file was stopped.
 */
export function mergeRunFiles(files: RunFile[], kept: Row[], runOf: (row: Row) => number, now = new Date()): RunFile {
  const base = files[0]?.config;
  if (!base) throw new Error("No run files to merge.");
  const modelOrder = [
    ...new Set([...files.flatMap((f) => f.config.models ?? []), ...kept.map((r) => r.result.requested_model)]),
  ];
  const usedModels = new Set(kept.map((r) => r.result.requested_model));
  // Repeat by repeat and model by model, as a run is done; within that the files' own
  // order (the stable sort keeps it), so an unchanged file comes back unchanged.
  const results = kept
    .map((row) => ({ ...row.result, run: runOf(row) }))
    .sort((a, b) => a.run - b.run || modelOrder.indexOf(a.requested_model) - modelOrder.indexOf(b.requested_model));
  const papers = new Map<string, RunFile["papers"][number]>();
  for (const p of files.flatMap((f) => f.papers)) if (!papers.has(p.work_id)) papers.set(p.work_id, p);

  const models = modelOrder.filter((m) => usedModels.has(m));
  const runs = results.length ? Math.max(...results.map((r) => r.run)) : base.runs;
  const have = new Set(results.map((r) => `${r.requested_model}|${r.run}|${r.work_id}`));
  let missing = 0;
  for (const m of models)
    for (let run = 1; run <= runs; run++) for (const p of papers.keys()) if (!have.has(`${m}|${run}|${p}`)) missing++;
  const unfinished = files.find((f) => f.config.status !== "done")?.config;

  const config: TestRunConfig = {
    ...base,
    models,
    runs,
    started_at: earliest(files.map((f) => f.config.started_at)) ?? base.started_at,
    finished_at: latest(files.map((f) => f.config.finished_at)),
    status: missing === 0 ? "done" : unfinished && unfinished.status !== "running" ? unfinished.status : "stopped",
  };
  if (missing > 0)
    config.stop_reason = `Combined file: ${missing} result${missing === 1 ? "" : "s"} missing for ${runs} repeat${runs === 1 ? "" : "s"} of every model and paper.`;
  else delete config.stop_reason;
  if (!config.finished_at) delete config.finished_at;

  return {
    app: "SourceCheck",
    export_version: EXPORT_VERSION,
    kind: "test_runs",
    exported_at: now.toISOString(),
    config,
    prompt_versions: [...new Set(results.map((r) => r.prompt_version).filter((v): v is string => !!v))],
    papers: [...papers.values()],
    results,
  };
}

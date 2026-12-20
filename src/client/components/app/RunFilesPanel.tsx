import { Download, RotateCcw, Trash2, Upload, X } from "lucide-react";
import { Fragment, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button.tsx";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card.tsx";
import { Checkbox } from "@/components/ui/checkbox.tsx";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table.tsx";
import { download } from "@/lib/download.ts";
import { slug, stamp } from "../../../shared/export-data.ts";
import { promptLabel } from "../../../shared/prompts.ts";
import {
  configConflicts,
  duplicates,
  GROUP_BY,
  type GroupBy,
  groupOf,
  mergeRunFiles,
  parseRunFile,
  type Row,
  type RunFile,
} from "../../../shared/run-files.ts";

type Loaded = { id: string; name: string; data: RunFile };
let nextId = 0;

const VERDICT: Record<string, string> = {
  suitable: "Suitable",
  usable_with_reservations: "With reservations",
  not_usable: "Not usable",
};
const shortModel = (id: string) => (id.split("/")[1] ?? id).replace(/:free$/, "");

/** Loads test-run JSON files, lets you drop or renumber single results, and downloads one file in the same format. */
export function RunFilesPanel() {
  const [files, setFiles] = useState<Loaded[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [runEdit, setRunEdit] = useState<Record<string, number>>({});
  const [groupBy, setGroupBy] = useState<GroupBy>("file");
  const input = useRef<HTMLInputElement>(null);

  async function add(list: FileList | null) {
    if (!list?.length) return;
    const loaded: Loaded[] = [];
    const errs: string[] = [];
    for (const f of [...list]) {
      const parsed = parseRunFile(await f.text());
      if (parsed.ok) loaded.push({ id: String(++nextId), name: f.name, data: parsed.file });
      else errs.push(`${f.name}: ${parsed.error}`);
    }
    setFiles((fs) => [...fs, ...loaded]);
    setErrors(errs);
    if (input.current) input.current.value = "";
  }

  const rows: Row[] = useMemo(
    () =>
      files.flatMap((f) =>
        f.data.results.map((result, index) => ({ id: `${f.id}:${index}`, file: f.id, index, result })),
      ),
    [files],
  );
  const runOf = (r: Row) => runEdit[r.id] ?? r.result.run;
  const kept = rows.filter((r) => !removed.has(r.id));
  const dups = duplicates(kept, runOf);
  const conflicts = configConflicts(files.map((f) => f.data));
  const fileName = (id: string) => files.find((f) => f.id === id)?.name ?? id;

  const groups = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of rows) {
      const k = groupOf(r, groupBy, runEdit[r.id] ?? r.result.run, (id) => files.find((f) => f.id === id)?.name ?? id);
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    const entries = [...m.entries()];
    // files keep the order they were added in; everything else sorts by name, numbers by value
    return groupBy === "file"
      ? entries
      : entries.sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
  }, [rows, groupBy, runEdit, files]);

  const setKept = (ids: string[], keep: boolean) =>
    setRemoved((s) => {
      const n = new Set(s);
      for (const id of ids) keep ? n.delete(id) : n.add(id);
      return n;
    });
  const setRun = (r: Row, value: number) =>
    setRunEdit((e) => {
      const n = { ...e };
      if (!Number.isFinite(value) || value < 1 || value === r.result.run) delete n[r.id];
      else n[r.id] = Math.round(value);
      return n;
    });
  const removeFile = (id: string) => setFiles((fs) => fs.filter((f) => f.id !== id));
  const clear = () => {
    setFiles([]);
    setRemoved(new Set());
    setRunEdit({});
    setErrors([]);
  };

  function save() {
    const merged = mergeRunFiles(
      files.map((f) => f.data),
      kept,
      runOf,
    );
    const c = merged.config;
    const models = c.models.length === 1 ? slug(c.models[0] ?? "") : `${c.models.length}-models`;
    download(
      `sourcecheck-testrun-${slug(c.prompt ?? "")}-${c.reasoning === false ? "no-reasoning-" : ""}${models}-${c.runs}x-combined-${stamp()}.json`,
      JSON.stringify(merged, null, 2),
    );
  }

  const edited = Object.keys(runEdit).length;
  const showFile = groupBy !== "file" && files.length > 1;

  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4">
        <CardTitle>Combine runs</CardTitle>
        <CardDescription>
          Load one or more JSON files from Test runs, remove or renumber single results, and download them as one file
          in the same format. The files stay in your browser.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 px-4">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            multiple
            className="hidden"
            onChange={(e) => add(e.target.files)}
          />
          <Button size="sm" variant="outline" onClick={() => input.current?.click()}>
            <Upload />
            Add JSON files
          </Button>
          {files.length > 0 && (
            <>
              <Button size="sm" onClick={save} disabled={!kept.length}>
                <Download />
                Download combined JSON ({kept.length} result{kept.length === 1 ? "" : "s"})
              </Button>
              {(removed.size > 0 || edited > 0) && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setRemoved(new Set());
                    setRunEdit({});
                  }}
                >
                  <RotateCcw />
                  Undo changes
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={clear}>
                <Trash2 />
                Clear
              </Button>
            </>
          )}
        </div>

        {errors.map((e) => (
          <p key={e} className="text-xs text-red">
            Not loaded: {e}
          </p>
        ))}

        {files.length > 0 && (
          <ul className="flex flex-col gap-1 text-xs">
            {files.map((f) => (
              <li key={f.id} className="flex items-center gap-2 rounded-md border px-2.5 py-1.5">
                <span className="min-w-0 flex-1 truncate font-medium" title={f.name}>
                  {f.name}
                </span>
                <span className="text-muted-foreground shrink-0">
                  {f.data.config.prompt ? promptLabel(f.data.config.prompt) : "prompt not recorded"} · reasoning{" "}
                  {f.data.config.reasoning == null ? "not recorded" : f.data.config.reasoning ? "on" : "off"} ·{" "}
                  {f.data.results.length} results
                </span>
                <button
                  type="button"
                  className="text-muted-foreground hover:text-foreground shrink-0"
                  onClick={() => removeFile(f.id)}
                  aria-label={`Remove ${f.name}`}
                >
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {conflicts.length > 0 && (
          <p className="text-xs text-red">
            The files differ in {conflicts.join(", ")}. The combined file keeps the settings of the first file; each
            result still records its own prompt and reasoning.
          </p>
        )}
        {dups.size > 0 && (
          <p className="text-xs text-red">
            {dups.size} results share model, repeat and paper with another result. Remove one of each or change its
            repeat.
          </p>
        )}

        {rows.length > 0 && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Group by</span>
                <select
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value as GroupBy)}
                  className="bg-background h-8 rounded-md border px-2 shadow-xs"
                >
                  {Object.entries(GROUP_BY).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <span className="text-muted-foreground">
                {kept.length} of {rows.length} kept{edited ? ` · ${edited} renumbered` : ""}
              </span>
            </div>
            <div className="max-h-[32rem] overflow-auto rounded-md border">
              <Table className="text-xs">
                <TableHeader className="bg-card sticky top-0 z-10">
                  <TableRow>
                    <TableHead className="w-8" />
                    <TableHead>Model</TableHead>
                    <TableHead className="w-20">Repeat</TableHead>
                    <TableHead>Paper</TableHead>
                    <TableHead>Result</TableHead>
                    <TableHead className="text-right">Time</TableHead>
                    {showFile && <TableHead>File</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {groups.map(([label, list]) => {
                    const ids = list.map((r) => r.id);
                    const keptHere = ids.filter((id) => !removed.has(id)).length;
                    const runs = new Set(list.map(runOf));
                    return (
                      <Fragment key={label || "all"}>
                        {groupBy !== "none" && (
                          <TableRow className="bg-muted/50 hover:bg-muted/50">
                            <TableCell>
                              <Checkbox
                                checked={keptHere === ids.length ? true : keptHere === 0 ? false : "indeterminate"}
                                onCheckedChange={(c) => setKept(ids, c === true)}
                                aria-label={`Keep all of ${label}`}
                              />
                            </TableCell>
                            <TableCell />
                            <TableCell>
                              <input
                                type="number"
                                min={1}
                                value={runs.size === 1 ? [...runs][0] : ""}
                                placeholder="mixed"
                                onChange={(e) => {
                                  for (const r of list) setRun(r, Number(e.target.value));
                                }}
                                aria-label={`Repeat for all of ${label}`}
                                title="Sets the repeat of every result in this group"
                                className="bg-background h-7 w-14 rounded-md border px-1.5 tabular-nums"
                              />
                            </TableCell>
                            <TableCell colSpan={showFile ? 4 : 3} className="font-medium">
                              <span className="truncate">{label}</span>
                              <span className="text-muted-foreground ml-2 font-normal">
                                {keptHere} of {ids.length} kept
                              </span>
                            </TableCell>
                          </TableRow>
                        )}
                        {list.map((r) => {
                          const res = r.result;
                          const off = removed.has(r.id);
                          return (
                            <TableRow key={r.id} className={off ? "text-muted-foreground line-through" : ""}>
                              <TableCell>
                                <Checkbox
                                  checked={!off}
                                  onCheckedChange={(c) => setKept([r.id], c === true)}
                                  aria-label="Keep this result"
                                />
                              </TableCell>
                              <TableCell title={res.requested_model}>{shortModel(res.requested_model)}</TableCell>
                              <TableCell>
                                <input
                                  type="number"
                                  min={1}
                                  value={runOf(r)}
                                  disabled={off}
                                  onChange={(e) => setRun(r, Number(e.target.value))}
                                  aria-label="Repeat"
                                  className={`bg-background h-7 w-14 rounded-md border px-1.5 tabular-nums ${runEdit[r.id] ? "border-primary" : ""}`}
                                />
                                {dups.has(r.id) && !off && (
                                  <span
                                    className="ml-1 text-red"
                                    title="Same model, repeat and paper as another result"
                                  >
                                    dup
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="max-w-64 truncate" title={res.title}>
                                {res.input_index == null ? "" : `${res.input_index + 1}. `}
                                {res.title}
                              </TableCell>
                              <TableCell>
                                {res.status === "done" ? (
                                  (VERDICT[res.result?.overall ?? ""] ?? res.result?.overall)
                                ) : (
                                  <span className="text-red">{res.error?.code ?? "failed"}</span>
                                )}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {res.duration_ms == null ? "" : `${Math.round(res.duration_ms / 1000)} s`}
                              </TableCell>
                              {showFile && (
                                <TableCell className="text-muted-foreground max-w-40 truncate" title={fileName(r.file)}>
                                  {fileName(r.file)}
                                </TableCell>
                              )}
                            </TableRow>
                          );
                        })}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

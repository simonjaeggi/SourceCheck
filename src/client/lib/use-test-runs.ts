/**
 * Repeated assessments for analysis: every chosen paper, n times, with each chosen model.
 * Runs one call at a time (free models are slow and rate limited). When a model hits a
 * rate limit of its own (its provider is busy, or OpenRouter limits it), its call moves
 * to the end of the queue and the run goes on with the other models; that model is left
 * alone until the time the server named has passed. Only when every remaining call
 * belongs to a model that is resting, or the limit is one every model shares
 * (SourceCheck's own, OpenRouter's daily one), does the run wait. When the connection
 * drops it waits until it is back, and a server error gets two more tries, so an outage
 * does not fill the run with failures. It stops when the setup is broken (no key, model
 * not allowed). Lives in App, so switching tabs does not lose a run in progress.
 */
import { useEffect, useRef, useState } from "react";
import { requestAssessment } from "@/lib/assess.ts";
import { limitLabel } from "../../shared/assessment.ts";
import type { RunResult, TestRunConfig } from "../../shared/export-data.ts";
import type { PromptId } from "../../shared/prompts.ts";
import type { OpenAlexWork } from "../../shared/work.ts";

/** Rate limits per call before giving up on it (each lasts what the server asked for, ~10–60 s). */
const MAX_WAITS = 20;
/** Extra tries for a server error (OpenRouter or the function down) before it counts as failed. */
const SERVER_RETRIES = 2;
/** Waits while the connection is down: 5 s, doubling, at most 60 s; it continues as soon as the browser is back online. */
const offlineWait = (n: number) => Math.min(60_000, 5_000 * 2 ** n);
/** Limits every model shares: another model would hit them too, so the run waits instead of moving on. */
const SHARED_LIMITS = new Set(["sourcecheck_minute", "sourcecheck_day", "sourcecheck_global", "openrouter_daily"]);

export type WaitReason = "rate_limit" | "offline" | "server";

/** One call of the run: a model, a repeat and a paper, with what happened to it so far. */
type Job = { model: string; modelIndex: number; run: number; paper: number; work: OpenAlexWork; waits: number };

export type TestRunState = {
  config: TestRunConfig | null;
  works: OpenAlexWork[];
  results: RunResult[];
  total: number;
  current: { model: string; modelIndex: number; run: number; paper: number; title: string } | null;
  /** epoch ms until which the run waits before trying again */
  waitingUntil: number | null;
  waitReason: WaitReason | null;
  /** for a rate limit: which one, in words */
  waitDetail: string | null;
  /** models resting after a rate limit of their own, until when and why; their calls wait at the end of the queue */
  resting: { model: string; until: number; detail: string }[];
  /** calls moved to the end of the queue because of a rate limit, so far */
  deferred: number;
};

const IDLE: TestRunState = {
  config: null,
  works: [],
  results: [],
  total: 0,
  current: null,
  waitingUntil: null,
  waitReason: null,
  waitDetail: null,
  resting: [],
  deferred: 0,
};

export function useTestRuns() {
  const [state, setState] = useState<TestRunState>(IDLE);
  const cancelled = useRef(false);
  /** set by "Retry now": ends the current wait early */
  const skipWait = useRef(false);
  const waitingFor = useRef<WaitReason | null>(null);
  // back online: stop waiting for the connection at once
  useEffect(() => {
    const online = () => {
      if (waitingFor.current === "offline") skipWait.current = true;
    };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, []);
  const running = state.config?.status === "running";

  /**
   * Every model `runs` times over all papers. Run-major order (run 1 of every model, then
   * run 2, …), so slow drift on OpenRouter's side does not end up in one model's numbers;
   * a call moved back by a rate limit is the exception.
   */
  async function start(
    works: OpenAlexWork[],
    context: string,
    models: string[],
    runs: number,
    prompt: PromptId,
    reasoning: boolean,
  ) {
    if (running || !works.length || !models.length) return;
    cancelled.current = false;
    const config: TestRunConfig = {
      models,
      prompt,
      reasoning,
      runs,
      thesis_context: context.trim(),
      started_at: new Date().toISOString(),
      status: "running",
    };
    const results: RunResult[] = [];
    setState({ ...IDLE, config, works, total: works.length * runs * models.length });
    const finish = (status: TestRunConfig["status"], stop_reason?: string) =>
      setState((s) => ({
        ...s,
        current: null,
        waitingUntil: null,
        waitReason: null,
        waitDetail: null,
        resting: [],
        config: {
          ...config,
          status,
          finished_at: new Date().toISOString(),
          ...(stop_reason ? { stop_reason } : {}),
        },
      }));

    const queue: Job[] = [];
    for (let run = 1; run <= runs; run++)
      for (const [m, model] of models.entries())
        for (const [p, work] of works.entries())
          queue.push({ model, modelIndex: m + 1, run, paper: p + 1, work, waits: 0 });
    /** model → until when it rests, and why */
    const resting = new Map<string, { until: number; detail: string }>();
    let deferred = 0;
    const showResting = () =>
      setState((s) => ({ ...s, deferred, resting: [...resting].map(([model, r]) => ({ model, ...r })) }));

    /** Waits `ms` (or until "Retry now", cancel, or for "offline" the connection is back). */
    async function pause(ms: number, reason: WaitReason, detail?: string) {
      const until = Date.now() + ms;
      skipWait.current = false;
      waitingFor.current = reason;
      setState((s) => ({ ...s, waitingUntil: until, waitReason: reason, waitDetail: detail ?? null }));
      while (Date.now() < until && !cancelled.current && !skipWait.current)
        await new Promise((res) => setTimeout(res, 250));
      const skipped = skipWait.current;
      waitingFor.current = null;
      setState((s) => ({ ...s, waitingUntil: null, waitReason: null, waitDetail: null }));
      return skipped;
    }

    while (queue.length) {
      if (cancelled.current) return finish("cancelled");
      for (const [m, r] of resting) if (r.until <= Date.now()) resting.delete(m);
      showResting();
      // the first call whose model isn't resting; if all are, wait for the first model to be back
      const i = queue.findIndex((j) => !resting.has(j.model));
      const job = queue[i];
      if (!job) {
        const first = [...resting].sort((a, b) => a[1].until - b[1].until)[0];
        if (!first) break;
        const [model, r] = first;
        if (await pause(r.until - Date.now(), "rate_limit", `${r.detail}, and no other model has calls left`))
          resting.clear();
        else resting.delete(model);
        continue;
      }
      const w = job.work;
      setState((s) => ({
        ...s,
        current: {
          model: job.model,
          modelIndex: job.modelIndex,
          run: job.run,
          paper: job.paper,
          title: w.display_name,
        },
      }));
      let offline = 0;
      let serverRetries = 0;
      for (;;) {
        if (cancelled.current) return finish("cancelled");
        const r = await requestAssessment(w, context, job.model, prompt, reasoning);
        if (r.status === "error" && r.code === "rate_limited" && job.waits < MAX_WAITS) {
          job.waits++;
          const ms = (r.retryAfter ?? 30) * 1000;
          const detail = limitLabel(r.limitSource, r.provider);
          if (r.limitSource && SHARED_LIMITS.has(r.limitSource)) {
            await pause(ms, "rate_limit", detail);
            continue;
          }
          // this model's own limit: let it rest and move its call to the end of the queue
          resting.set(job.model, { until: Date.now() + ms, detail });
          queue.splice(i, 1);
          queue.push(job);
          deferred++;
          break;
        }
        let wait: { ms: number; reason: WaitReason } | null = null;
        if (r.status === "error" && r.network) wait = { ms: offlineWait(offline++), reason: "offline" };
        else if (r.status === "error" && r.code === "upstream_error" && serverRetries < SERVER_RETRIES) {
          serverRetries++;
          wait = { ms: 30_000, reason: "server" };
        }
        if (wait) {
          await pause(wait.ms, wait.reason);
          continue;
        }
        queue.splice(i, 1);
        results.push({
          model: job.model,
          run: job.run,
          input_index: w._sourcecheck.input_index ?? null,
          work_id: w.id,
          title: w.display_name,
          doi: w.doi,
          state: r,
          waits: job.waits,
        });
        // kept in plan order (repeat, model, paper) even when a call was moved back; "at" says when it really ran
        const paperOf = (id: string) => works.findIndex((x) => x.id === id);
        results.sort(
          (a, b) =>
            a.run - b.run ||
            models.indexOf(a.model) - models.indexOf(b.model) ||
            paperOf(a.work_id) - paperOf(b.work_id),
        );
        setState((s) => ({ ...s, results: [...results] }));
        // A broken setup fails every job the same way: stop instead of filling the export with errors.
        if (
          r.status === "error" &&
          (r.code === "not_configured" || r.code === "invalid_request" || r.code === "forbidden_origin")
        )
          return finish("stopped", `${job.model}: ${r.message}`);
        break;
      }
    }
    finish("done");
  }

  return {
    state,
    running,
    start,
    cancel: () => {
      cancelled.current = true;
    },
    retryNow: () => {
      skipWait.current = true;
    },
    clear: () => {
      if (!running) setState(IDLE);
    },
  };
}

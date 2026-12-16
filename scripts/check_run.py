#!/usr/bin/env python3
"""
Checks a SourceCheck test-run export and renames it to the run plan's name if it is
complete and matches the plan.

    python3 scripts/check_run.py 8                 # newest sourcecheck-testrun-*.json in ~/Downloads
    python3 scripts/check_run.py 8 path/to/file.json
    python3 scripts/check_run.py 8 --dry-run       # check only, don't rename
    python3 scripts/check_run.py 8 --force         # rename even if checks fail

Run plan: runs 1-6 are thesis A, 7-12 thesis B, each in the order
zero-shot on/off, chain-of-thought on/off, few-shot on/off (reasoning).
The name becomes run_<N>_<A|B>_<prompt>_reasoning-<on|off>_<R>-repeats.json, in the
same folder. Other run_*.json files in that folder and in ~/Downloads are used to
check that the papers and thesis description match the rest of the same thesis.
"""
import argparse
import collections
import glob
import json
import os
import statistics as st
import sys

PROMPTS = {"zs": "zero-shot", "cot": "chain-of-thought", "fs": "few-shot"}
PLAN = [("zs", True), ("zs", False), ("cot", True), ("cot", False), ("fs", True), ("fs", False)]
SCORE = {"very_good": 10, "good": 8, "rather_good": 6, "rather_weak": 4, "weak": 2, "very_weak": 0}
VERDICT = {"suitable": "suitable", "usable_with_reservations": "with reservations", "not_usable": "not usable"}
DOWNLOADS = os.path.expanduser("~/Downloads")


def short(model):
    return model.split("/")[-1].replace(":free", "")


def prompt_family(version):
    return (version or "").split("-")[0]


def main():
    ap = argparse.ArgumentParser(description="Check a test-run export and rename it to the run plan's name.")
    ap.add_argument("args", nargs="+", metavar="RUN [FILE]",
                    help="run number 1-12 (also 'run 9', 'run9', 'run_9'), and optionally the export "
                         "(default: newest sourcecheck-testrun-*.json in ~/Downloads), in either order")
    ap.add_argument("--dry-run", action="store_true", help="check only, don't rename")
    ap.add_argument("--force", action="store_true", help="rename even if checks fail")
    a = ap.parse_args()
    a.run, a.file = None, None
    for arg in a.args:
        bare = arg.lower().removeprefix("run").lstrip("_- ")
        if arg.lower() == "run":
            continue
        if bare.isdigit() and not os.path.exists(arg):
            a.run = int(bare)
        elif a.file is None:
            a.file = arg
        else:
            ap.error(f"don't know what '{arg}' is: give a run number and at most one file")
    if a.run is None:
        ap.error("give the run number, e.g. python3 scripts/check_run.py 9")
    if not 1 <= a.run <= 12:
        ap.error("the run number must be 1-12")

    path = a.file
    if not path:
        found = sorted(glob.glob(os.path.join(DOWNLOADS, "sourcecheck-testrun-*.json")), key=os.path.getmtime)
        if not found:
            sys.exit("no sourcecheck-testrun-*.json in ~/Downloads")
        path = found[-1]
    path = os.path.abspath(path)
    print(f"File: {path}\n")

    d = json.load(open(path))
    if d.get("app") != "SourceCheck" or d.get("kind") != "test_runs":
        sys.exit("not a SourceCheck test-run export")
    c, results, papers = d["config"], d["results"], d["papers"]
    thesis = "A" if a.run <= 6 else "B"
    want_prompt, want_reasoning = PLAN[(a.run - 1) % 6]
    errors, warnings = [], []

    # --- settings -----------------------------------------------------------------
    fam = prompt_family(c.get("prompt"))
    print(f"Settings: prompt {c.get('prompt')}, reasoning {'on' if c.get('reasoning') else 'off'}, "
          f"{len(c['models'])} models, {c['runs']} repeats, {len(papers)} papers, status {c.get('status')}")
    if c.get("started_at") and c.get("finished_at"):
        from datetime import datetime
        t = lambda s: datetime.fromisoformat(s.replace("Z", "+00:00"))
        print(f"Took {round((t(c['finished_at']) - t(c['started_at'])).total_seconds() / 60)} min")
    if fam != want_prompt:
        errors.append(f"prompt is {c.get('prompt')}, run {a.run} should be {PROMPTS[want_prompt]}")
    if c.get("reasoning") is not want_reasoning:
        errors.append(f"reasoning is {c.get('reasoning')}, run {a.run} should have it {'on' if want_reasoning else 'off'}")
    if c.get("status") != "done":
        errors.append(f"status is {c.get('status')}: {c.get('stop_reason', '')}")

    # --- completeness ---------------------------------------------------------------
    have = collections.Counter((r["requested_model"], r["run"], r["work_id"]) for r in results)
    dups = [k for k, n in have.items() if n > 1]
    missing = [(m, n, p["work_id"]) for m in c["models"] for n in range(1, c["runs"] + 1) for p in papers if (m, n, p["work_id"]) not in have]
    failed = [r for r in results if r["status"] != "done"]
    done = [r for r in results if r["status"] == "done"]
    print(f"Results: {len(results)} ({len(done)} successful, {len(failed)} failed), "
          f"expected {len(c['models']) * c['runs'] * len(papers)}")
    if dups:
        errors.append(f"{len(dups)} duplicate model/repeat/paper combinations")
    if missing:
        errors.append(f"{len(missing)} results missing: " + ", ".join(f"{short(m)} repeat {n}" for m, n, _ in missing[:5]))
    for r in failed:
        errors.append(f"failed: {short(r['requested_model'])} repeat {r['run']} paper {r.get('input_index', 0) + 1}: "
                      f"{(r.get('error') or {}).get('code')}")
    wrong_prompt = [r for r in results if r.get("prompt_version") != c.get("prompt")]
    if wrong_prompt:
        errors.append(f"{len(wrong_prompt)} results used another prompt version")
    with_tokens = sum(1 for r in done if (r.get("reasoning_tokens") or 0) > 0)
    if want_reasoning and with_tokens < len(done):
        warnings.append(f"reasoning on, but {len(done) - with_tokens} results used no reasoning tokens")
    if not want_reasoning and with_tokens:
        errors.append(f"reasoning off, but {with_tokens} results used reasoning tokens")
    waits = sum(r.get("rate_limit_waits") or 0 for r in results)
    retried = sum(1 for r in results if (r.get("attempts") or 1) > 1)
    print(f"Rate-limit waits: {waits}; results that needed more than one attempt: {retried}")

    # --- same papers and thesis as the other runs of this thesis ----------------------------
    others, other_thesis = {}, {}
    for f in glob.glob(os.path.join(os.path.dirname(path), "run_*.json")) + glob.glob(os.path.join(DOWNLOADS, "**", "run_*.json"), recursive=True):
        name = os.path.basename(f)
        if os.path.abspath(f) != path:
            (others if name.split("_")[2:3] == [thesis] else other_thesis).setdefault(name, f)
    order = [p["work_id"] for p in papers]
    for name, f in sorted(other_thesis.items()):
        if [p["work_id"] for p in json.load(open(f))["papers"]] == order:
            errors.append(f"same papers as {name}, which is the other thesis")
            break
    for name, f in sorted(others.items()):
        o = json.load(open(f))
        if [p["work_id"] for p in o["papers"]] != order:
            errors.append(f"papers or their order differ from {name}")
        if o["config"].get("thesis_context", "").strip() != c.get("thesis_context", "").strip():
            errors.append(f"thesis description differs from {name}")
    print(f"Compared with: {', '.join(sorted(others)) or 'no other thesis ' + thesis + ' runs found'}")

    # --- analysis -----------------------------------------------------------------
    print("\nTime per paper (s)     median   mean    max  max/median")
    by_model = collections.defaultdict(list)
    for r in done:
        by_model[r["requested_model"]].append(r)
    for m in c["models"]:
        v = sorted((r.get("duration_ms") or 0) / 1000 for r in by_model[m])
        if v:
            md = st.median(v)
            print(f"  {short(m):22} {md:6.1f} {st.mean(v):6.1f} {v[-1]:6.1f}  {v[-1] / md:5.1f}x")

    print("\nVerdicts               suitable  reserv.  not usable | same in all repeats  2:1  all differ")
    spread = collections.Counter()
    no_rating = 0
    for m in c["models"]:
        vc = collections.Counter(r["result"]["overall"] for r in by_model[m])
        cells = collections.defaultdict(list)
        for r in by_model[m]:
            cells[r["work_id"]].append(r)
        cons = collections.Counter()
        for cell in cells.values():
            if len(cell) < 2:
                continue
            k = len({r["result"]["overall"] for r in cell})
            cons["same" if k == 1 else "split" if k == 2 else "differ"] += 1
            for crit in cell[0]["result"]["criteria"]:
                rs = [r["result"]["criteria"].get(crit, {}).get("rating") for r in cell]
                scores = [SCORE[x] for x in rs if x in SCORE]
                if len(scores) < len(rs):
                    no_rating += 1
                if len(scores) >= 2:
                    spread[(max(scores) - min(scores)) // 2] += 1
        n = len(cells)
        print(f"  {short(m):22} {vc['suitable']:6} {vc['usable_with_reservations']:8} {vc['not_usable']:9}   | "
              f"{cons['same']:5} of {n:<2}          {cons['split']:5} {cons['differ']:7}")

    total = sum(spread.values())
    if total:
        print("\nCriterion ratings across repeats: " + ", ".join(
            f"{spread[k]} ({round(100 * spread[k] / total)}%) {'identical' if k == 0 else f'{k} step' + ('s' if k > 1 else '') + ' apart'}"
            for k in sorted(spread)))
        print(f"Criteria with 'no rating' in at least one repeat: {no_rating}")

    # --- verdict and rename -----------------------------------------------------------
    print()
    for w in warnings:
        print(f"Warning: {w}")
    for e in errors:
        print(f"Problem: {e}")
    new = f"run_{a.run}_{thesis}_{PROMPTS[want_prompt]}_reasoning-{'on' if want_reasoning else 'off'}_{c['runs']}-repeats.json"
    target = os.path.join(os.path.dirname(path), new)
    if errors and not a.force:
        print(f"\nNot renamed: fix the problems above or pass --force.")
        sys.exit(1)
    if os.path.basename(path) == new:
        print(f"\nAll good; already named {new}.")
    elif a.dry_run:
        print(f"\nAll good; would rename to {new} (dry run).")
    elif os.path.exists(target):
        print(f"\nNot renamed: {new} already exists in that folder.")
        sys.exit(1)
    else:
        os.rename(path, target)
        print(f"\n{'Renamed despite problems' if errors else 'All good'}: renamed to {new}")


if __name__ == "__main__":
    main()

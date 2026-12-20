/**
 * The reference input: plain text (one reference per line) or BibTeX/BibLaTeX.
 * Turns either into the reference lines sent to /api/lookup, and spots input that
 * was probably split wrongly, so the UI can suggest converting it with an LLM.
 *
 * Text mode also reads optional details blocks: on the lines right under a reference,
 *
 *   ::: details
 *   use: Cited in the background chapter for …
 *   venue metric: SJR 2025: 0.43
 *   doi: 10.1126/science.adj0998
 *   :::
 *
 * Only an exact "::: details" line opens a block and only ":::" closes it, so ordinary
 * references cannot trigger it. Keys are the "Add details" fields (see DETAIL_KEYS), plus
 * "doi" to look the source up by DOI. "-" as a value leaves that fact out entirely.
 */
import { type BibError, looksLikeBib, parseBib, toReference } from "./bibtex.ts";
import { DetailsSchema } from "./details.ts";
import type { SourceDetails } from "./work.ts";

export type InputMode = "text" | "bib";

/** Details given in the input: the "Add details" fields, plus a DOI to look the source up by. */
export type PrefilledDetails = SourceDetails & { doi?: string };

export interface PreparedInput {
  /** reference lines for the lookup */
  lines: string[];
  /** details block per reference line (same index), or null */
  details: (PrefilledDetails | null)[];
  /** BibTeX problems (mode "bib"); errors block the analysis, warnings do not */
  errors: BibError[];
  /** 1-based line numbers that do not look like a whole reference (mode "text") */
  suspicious: number[];
}

const NUMBERED = /^(\[\d+\]|\d+[.)])\s/;

/** Lines that look like a fragment: a wrapped continuation, a heading, or a stray part. */
export function suspiciousLines(lines: string[]): number[] {
  if (lines.length === 0) return [];
  const numbered = lines.filter((l) => NUMBERED.test(l)).length / lines.length >= 0.6;
  return lines
    .map((l, i) => {
      if (numbered) return NUMBERED.test(l) ? null : i + 1;
      const signs =
        /\b(19|20)\d{2}\b/.test(l) ||
        /https?:\/\/|www\./.test(l) ||
        /\b10\.\d{4,9}\//.test(l) ||
        /[“"].{6,}[”"]/.test(l);
      return l.length < 30 || /^[a-zäöü(,;:–-]/.test(l) || !signs ? i + 1 : null;
    })
    .filter((n): n is number => n !== null);
}

export function prepareInput(text: string, mode: InputMode): PreparedInput {
  if (mode === "bib") {
    const { entries, errors } = parseBib(text);
    return {
      lines: entries.map((e, i) => toReference(e, i + 1)),
      details: entries.map(() => null),
      errors,
      suspicious: [],
    };
  }
  const { lines, details, errors } = parseDetailBlocks(text);
  return { lines, details, errors, suspicious: suspiciousLines(lines) };
}

/** Key in the block → details field. Spaces, dashes and underscores are interchangeable. */
export const DETAIL_KEYS: Record<string, keyof PrefilledDetails> = {
  title: "title",
  use: "use",
  how_the_source_is_used: "use",
  type: "source_type",
  source_type: "source_type",
  type_of_source: "source_type",
  venue: "venue",
  published_in: "venue",
  authors: "authors",
  author: "authors",
  year: "year",
  peer_review: "peer_review",
  venue_metric: "venue_metric",
  citations: "citations",
  link: "link",
  url: "link",
  abstract: "abstract",
  doi: "doi",
};

const KEY_NAMES = "title, use, type, venue, authors, year, peer review, venue metric, citations, link, abstract, doi";
const OPEN = /^:::\s*details\s*$/i;
const CLOSE = /^:::\s*$/;
const DOI = /^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\d{4,9}\/\S+)$/i;

/** Splits text into reference lines and their details blocks; problems carry a line number. */
export function parseDetailBlocks(text: string): {
  lines: string[];
  details: (PrefilledDetails | null)[];
  errors: BibError[];
} {
  const lines: string[] = [];
  const details: (PrefilledDetails | null)[] = [];
  const errors: BibError[] = [];
  /** `orphan`: a block that cannot be attached; it is read to its end and dropped, so it reports once */
  let block: { start: number; values: Record<string, string>; orphan?: boolean } | null = null;

  const finish = () => {
    const b = block;
    block = null;
    if (!b || b.orphan) return;
    const doi = b.values.doi;
    const found = doi?.match(DOI)?.[1];
    if (doi && !found) errors.push({ line: b.start, message: `details: "${doi}" is not a DOI (10.xxxx/…)` });
    const { doi: _, ...rest } = b.values;
    const parsed = DetailsSchema.safeParse(rest);
    if (!parsed.success)
      for (const i of parsed.error.issues)
        errors.push({ line: b.start, message: `details: ${String(i.path[0])} has ${i.message}` });
    const d: PrefilledDetails = {
      ...rest,
      ...(found ? { doi: found.replace(/[.,;]+$/, "") } : {}),
    };
    details[details.length - 1] = Object.keys(d).length ? d : null;
  };

  const read = (raw: string, i: number): void => {
    const line = raw.trim();
    const n = i + 1;
    if (block) {
      if (CLOSE.test(line)) {
        finish();
        return;
      }
      if (!line) return;
      if (OPEN.test(line))
        return void errors.push({
          line: n,
          message: `the details block from line ${block.start} is not closed with ":::"`,
        });
      const [, name, value] = line.match(/^([A-Za-z][A-Za-z _-]*?)\s*:\s*(.*)$/) ?? [];
      if (name === undefined || value === undefined)
        return void errors.push({ line: n, message: 'details: expected "key: value"' });
      const key =
        DETAIL_KEYS[
          name
            .trim()
            .toLowerCase()
            .replace(/[\s-]+/g, "_")
        ];
      if (!key)
        return void errors.push({ line: n, message: `details: unknown key "${name.trim()}" (keys: ${KEY_NAMES})` });
      if (key in block.values)
        errors.push({ line: n, message: `details: "${name.trim()}" is given twice; the first is used`, warning: true });
      else block.values[key] = value.trim();
      return;
    }
    if (OPEN.test(line)) {
      const problem = !lines.length
        ? "a details block must come right after its reference"
        : details[details.length - 1]
          ? "this reference already has a details block"
          : null;
      if (problem) errors.push({ line: n, message: problem });
      block = { start: n, values: {}, orphan: !!problem };
      return;
    }
    if (CLOSE.test(line)) return void errors.push({ line: n, message: '":::" without an opening "::: details"' });
    if (!line) return;
    lines.push(line);
    details.push(null);
  };
  for (const [i, raw] of text.split("\n").entries()) read(raw, i);
  if (block)
    errors.push({ line: (block as { start: number }).start, message: 'the details block is not closed with ":::"' });
  return { lines, details, errors };
}

export { looksLikeBib };

/** For the "not in the right format?" hint: paste this plus the list into any LLM. */
export const CONVERT_PROMPT = `Convert the reference list below into BibTeX.

- One entry per source, nothing else: no explanations, no code fences.
- Use @article, @inproceedings, @incollection, @book, @techreport, @thesis, @online or @misc.
- Keep every detail that is in the list: author, title, year, journal or booktitle, volume, number, pages, publisher, isbn, doi, url, and urldate for "accessed" dates.
- Do not add, guess or correct anything that is not in the list.

Reference list:
`;

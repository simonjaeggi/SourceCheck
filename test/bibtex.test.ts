/**
 * Offline tests for the BibTeX / BibLaTeX input and the plain-text checks.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "vitest";
import { extractDoi, extractYear, isWebSource, parseTitle } from "../src/server/features/lookup/openalex.ts";
import { latexToText, looksLikeBib, parseBib, splitNames, toReference } from "../src/shared/bibtex.ts";
import { GOLD_THESIS_A_REFERENCES, GOLD_THESIS_B_REFERENCES } from "../src/shared/examples.ts";
import { parseDetailBlocks, prepareInput, suspiciousLines } from "../src/shared/reference-input.ts";

const GOOD = `% my library
@string{ieeea = "IEEE Access"}
@article{maswadi2020,
  author = {Maswadi, Kholoud and Ghani, Norjihan Binti Abdul and Hamid, Suraya Binti},
  title = {Systematic Literature Review of Smart Home Monitoring Technologies Based on {IoT} for the Elderly},
  journal = ieeea,
  volume = 8, pages = {92244--92261}, year = 2020,
  doi = {10.1109/ACCESS.2020.2992727},
}
@book{gamma1995,
  editor = {Gamma, Erich},
  title = "Design Patterns: Elements of Reusable Object-Oriented Software",
  publisher = {Addison-Wesley}, year = {1995}, isbn = {978-0-201-63361-0}
}
@online(cloudflare,
  title = {Cloudflare Tunnel},
  organization = {Cloudflare Docs},
  url = {https://developers.cloudflare.com/cloudflare-one/},
  urldate = {2026-04-27}
)
@comment{ignored {nested} text}
@misc{who, author = {{World Health Organization}}, title = {Dementia}, date = {2023-06}, month = jun # "~1", url = {https://www.who.int/x}}
`;

const tests: [string, () => void][] = [
  [
    "valid file: entries, macros, parentheses, comments, BibLaTeX dates",
    () => {
      const { entries, errors } = parseBib(GOOD);
      assert.deepEqual(errors, []);
      assert.deepEqual(
        entries.map((e) => e.key),
        ["maswadi2020", "gamma1995", "cloudflare", "who"],
      );
      assert.equal(entries[0].fields.journal, "IEEE Access");
      assert.equal(entries[0].fields.volume, "8");
      assert.equal(entries[3].fields.month, "June~1");
      assert.equal(entries[2].line, 15);
    },
  ],
  [
    "references built from entries are read correctly by the lookup",
    () => {
      const refs = parseBib(GOOD).entries.map((e, i) => toReference(e, i + 1));
      assert.equal(
        refs[0],
        "[1] K. Maswadi, N. B. A. Ghani, and S. B. Hamid, “Systematic Literature Review of Smart Home Monitoring Technologies Based on IoT for the Elderly,” IEEE Access, vol. 8, pp. 92244–92261, 2020. doi: 10.1109/ACCESS.2020.2992727.",
      );
      assert.equal(extractDoi(refs[0]), "10.1109/access.2020.2992727");
      // quoted titles; under 10 characters ("Dementia") the lookup does not treat a quote as a title
      assert.deepEqual(
        refs.map((r) => parseTitle(r).reliable),
        [true, true, true, false],
      );
      assert.equal(parseTitle(refs[1]).title, "Design Patterns: Elements of Reusable Object-Oriented Software");
      assert.equal(extractYear(refs[1]), 1995);
      assert.deepEqual(
        refs.map(isWebSource),
        [false, false, true, true],
        "a book is searched, @online and a web @misc are web sources",
      );
      assert.match(refs[2], /Accessed: 2026-04-27\.$/);
    },
  ],
  [
    "syntax errors name the line and the scanner recovers",
    () => {
      const text = `@article{a, title = {One}, year = 2020}
@article{broken,
  title = {Missing comma here}
  year = {2020}
}
@article{nokey}
@article{unclosed, title = {Never closed,
  year = 2021}
@article{b, title = "Two", journal = foo}
@article{c, title = {Three}}`;
      const { entries, errors } = parseBib(text);
      assert.deepEqual(
        entries.map((e) => e.key),
        ["a", "c"],
      );
      assert.deepEqual(
        errors.map((e) => e.line),
        [3, 6, 7, 9],
      );
      assert.match(errors[0].message, /missing comma/);
      assert.match(errors[1].message, /has no fields/);
      assert.match(errors[2].message, /not closed before the next entry/);
      assert.match(errors[3].message, /unknown abbreviation "foo"/);
    },
  ],
  [
    "zod checks the rough shape: type, key, title, year",
    () => {
      const { errors } = parseBib(`@artcle{t1, title = {Typo}}
@article{t2, author = {X, Y}}
@article{bad key!, title = {Key}}
@article{t3, title = {Year}, year = {soon}}`);
      assert.deepEqual(
        errors.map((e) => e.message),
        [
          "@artcle{t1}: unknown entry type @artcle",
          "@article{t2}: missing title",
          'expected "," after the citation key "bad"',
          "@article{t3}: year is not a year",
        ],
      );
    },
  ],
  [
    "repeated fields and keys are warnings, not errors",
    () => {
      const { entries, errors } = parseBib(`@article{a, title = {One}, title = {Again}}
@article{a, title = {Two}}`);
      assert.equal(entries.length, 2);
      assert.equal(entries[0].fields.title, "One");
      assert.ok(errors.length === 2 && errors.every((e) => e.warning));
    },
  ],
  [
    "unclosed brace at the end of the file",
    () => {
      const { errors } = parseBib(`@article{a, title = {Open`);
      assert.equal(errors.length, 1);
      assert.match(errors[0].message, /unclosed "\{" \(opened on line 1\)/);
    },
  ],
  [
    "text without entries is an error in BibTeX mode",
    () => {
      assert.match(parseBib("Brown, T. (2020). A paper.").errors[0].message, /no entries found/);
      assert.deepEqual(parseBib("   ").errors, []);
    },
  ],
  [
    "LaTeX accents, commands and dashes become plain text",
    () => {
      assert.equal(
        latexToText(`M{\\"u}ller and Gonz\\'{a}lez \\& Co.: {\\em Caf\\'e} -- \\textit{na\\"ive} 50\\% \\ss`),
        "Müller and González & Co.: Café – naïve 50% ß",
      );
      assert.equal(latexToText(`{\\c{c}}a~va---{IoT}`), "ça va—IoT");
    },
  ],
  [
    "names: both orders, braces keep corporate names, others → et al.",
    () => {
      assert.deepEqual(splitNames("Donenfeld, Jason A. and Tom B. Brown and {World Health Organization} and others"), [
        "J. A. Donenfeld",
        "T. B. Brown",
        "World Health Organization",
        "et al.",
      ]);
      assert.deepEqual(splitNames("{Barnes and Noble}"), ["Barnes and Noble"]);
    },
  ],
  [
    "BibTeX is recognised by its first line",
    () => {
      assert.equal(looksLikeBib("% comment\n@article{a, title={x}}"), true);
      assert.equal(looksLikeBib("Brown, T. (2020). @ symbol in text."), false);
    },
  ],
  [
    "text mode: the real 56-reference list has no suspicious lines",
    () => {
      const text = readFileSync(new URL("./fixtures/web-heavy-references.txt", import.meta.url), "utf8");
      assert.deepEqual(prepareInput(text, "text").suspicious, []);
    },
  ],
  [
    "details blocks: attached to the reference above, keys normalised, DOI cleaned",
    () => {
      const r = parseDetailBlocks(`Ref one (2020). A title.
::: details
use: Background, p. 3
Venue Metric: SJR 2025: 0.43
peer-review: no
doi: https://doi.org/10.1126/science.adj0998
abstract: -
:::

Ref two (2021). Another title.`);
      assert.deepEqual(r.errors, []);
      assert.deepEqual(r.lines, ["Ref one (2020). A title.", "Ref two (2021). Another title."]);
      assert.deepEqual(r.details, [
        {
          use: "Background, p. 3",
          venue_metric: "SJR 2025: 0.43",
          peer_review: "no",
          doi: "10.1126/science.adj0998",
          abstract: "-",
        },
        null,
      ]);
    },
  ],
  [
    "details blocks: cannot start by accident, and mistakes name the line",
    () => {
      // ":::" alone, or text that merely mentions details, is not a block
      assert.deepEqual(parseDetailBlocks("A ref: details (2020).\nAnother ::: details ref (2021).").lines.length, 2);
      const e = (t: string) => parseDetailBlocks(t).errors.map((x) => `${x.line}: ${x.message}`);
      assert.deepEqual(e("::: details\nuse: x\n:::"), ["1: a details block must come right after its reference"]);
      assert.deepEqual(e("Ref (2020).\n::: details\nuse: x"), ['2: the details block is not closed with ":::"']);
      assert.deepEqual(e("Ref (2020).\n::: details\ncolour: red\n:::"), [
        '3: details: unknown key "colour" (keys: title, use, type, venue, authors, year, peer review, venue metric, citations, link, abstract, doi)',
      ]);
      assert.deepEqual(e("Ref (2020).\n::: details\njust text\n:::"), ['3: details: expected "key: value"']);
      assert.deepEqual(e("Ref (2020).\n::: details\ndoi: not-a-doi\n:::"), [
        '2: details: "not-a-doi" is not a DOI (10.xxxx/…)',
      ]);
      assert.deepEqual(e("Ref (2020).\n:::"), ['2: ":::" without an opening "::: details"']);
      assert.deepEqual(e("Ref (2020).\n::: details\nuse: a\n:::\n::: details\nuse: b\n:::"), [
        "5: this reference already has a details block",
      ]);
      assert.ok(
        parseDetailBlocks("Ref (2020).\n::: details\nuse: a\nuse: b\n:::").errors[0].warning,
        "a repeated key is a warning",
      );
    },
  ],
  [
    "gold-standard examples: 5 references each, every one with the form's details",
    () => {
      for (const text of [GOLD_THESIS_A_REFERENCES, GOLD_THESIS_B_REFERENCES]) {
        const p = prepareInput(text, "text");
        assert.deepEqual(p.errors, []);
        assert.deepEqual(p.suspicious, []);
        assert.equal(p.lines.length, 5);
        for (const d of p.details)
          for (const k of [
            "use",
            "source_type",
            "venue",
            "authors",
            "peer_review",
            "venue_metric",
            "citations",
            "link",
          ])
            assert.ok(d?.[k as keyof typeof d], `${k} given`);
      }
      const b = prepareInput(GOLD_THESIS_B_REFERENCES, "text").details;
      assert.equal(b[0]?.doi, "10.1002/smj.3286");
      assert.equal(b[3]?.doi, "10.1126/science.adj0998");
      assert.equal(b[2]?.title, "What Are The Different Roles Available In Private Banking?");
    },
  ],
  [
    "text mode: wrapped references are spotted",
    () => {
      assert.deepEqual(
        suspiciousLines([
          "[1] A. Author, “A long title that goes",
          "on over two lines,” Journal, 2020.",
          "[2] B. Author, “Other,” 2021.",
        ]),
        [2],
      );
      assert.deepEqual(
        suspiciousLines([
          "Brown, T. (2020). Language models are few-shot learners. NeurIPS.",
          "Advances in Neural",
          "learning (pp. 1–9).",
        ]),
        [2, 3],
      );
    },
  ],
];

for (const [name, run] of tests) it(name, run);

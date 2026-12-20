import { describe, expect, it } from "vitest";
import type { AssessmentResponse, Rating, Verdict } from "../src/shared/assessment.ts";
import { METRICS, type MetricKey, scoreWork } from "../src/shared/scoring.ts";
import type { OpenAlexWork } from "../src/shared/work.ts";

const work = (o: Partial<OpenAlexWork> = {}, check: Partial<OpenAlexWork["_sourcecheck"]> = {}): OpenAlexWork => ({
  id: "https://openalex.org/W1",
  doi: "https://doi.org/10.1000/x",
  display_name: "A paper",
  publication_year: 2020,
  type: "article",
  authorships: [],
  primary_location: {
    version: "publishedVersion",
    source: {
      display_name: "A Journal",
      type: "journal",
      issn_l: null,
      host_organization_name: "ACM",
      is_core: true,
      is_in_doaj: false,
    },
  },
  cited_by_count: 1234,
  fwci: null,
  citation_normalized_percentile: null,
  counts_by_year: [],
  referenced_works_count: 40,
  is_retracted: false,
  open_access: { is_oa: false, oa_status: "closed" },
  indexed_in: [],
  topics: [],
  ...o,
  _sourcecheck: { raw_reference: "A paper (2020)", origin: "openalex", max_author_h_index: 12, ...check },
});

/** Every criterion "good" unless named otherwise. */
const assessment = (overall: Verdict, ratings: Partial<Record<MetricKey, Rating>> = {}): AssessmentResponse => ({
  criteria: Object.fromEntries(
    METRICS.map((m) => [m.key, { reason: "r", rating: ratings[m.key] ?? "good" }]),
  ) as AssessmentResponse["criteria"],
  overall,
  decisive_reasons: ["r"],
  advice: [],
});

describe("scoreWork", () => {
  it("gives no score, light or metric before an assessment", () => {
    const s = scoreWork(work());
    expect([s.overall, s.signal]).toEqual([null, null]);
    expect(Object.values(s.metrics).every((v) => v === null)).toBe(true);
  });

  it("averages the ratings with equal weights, to one decimal", () => {
    expect(scoreWork(work(), assessment("suitable")).overall).toBe(8);
    // seven times 8, once 0
    expect(scoreWork(work(), assessment("suitable", { venue: "very_weak" })).overall).toBe(7);
  });

  it("leaves 'no rating' out of the mean instead of counting it as 0", () => {
    const s = scoreWork(work(), assessment("suitable", { venue: "no_rating", evidence: "very_good" }));
    expect(s.metrics.venue).toBeNull();
    expect(s.overall).toBe(8.3); // (6 × 8 + 10) / 7
  });

  it("has no score when nothing could be rated, but still the verdict's light", () => {
    const none = Object.fromEntries(METRICS.map((m) => [m.key, "no_rating"])) as Record<MetricKey, Rating>;
    const s = scoreWork(work(), assessment("not_usable", none));
    expect([s.overall, s.signal]).toEqual([null, "red"]);
  });

  it.each([
    ["suitable", "green"],
    ["usable_with_reservations", "amber"],
    ["not_usable", "red"],
  ] as const)("takes the light from the verdict, not from the score: %s is %s", (verdict, light) => {
    expect(scoreWork(work(), assessment(verdict)).signal).toBe(light);
  });

  it("states OpenAlex's facts per criterion", () => {
    const { facts } = scoreWork(work(), null, 2026);
    expect(facts.currency).toBe("2020 (6 years old)");
    expect(facts.authority).toBe("highest author h-index 12");
    expect(facts.reception).toBe("1,234 citations");
    expect(facts.retrievability).toBe("DOI resolves");
  });

  it("puts a retraction in the evidence", () => {
    expect(scoreWork(work({ is_retracted: true })).facts.evidence).toBe("RETRACTED");
  });

  it("knows a preprint isn't peer reviewed, and says nothing when the venue is unclear", () => {
    expect(scoreWork(work({ type: "preprint" })).peerReviewed).toBe(false);
    expect(scoreWork(work()).peerReviewed).toBe(true);
    expect(scoreWork(work({ primary_location: { version: null, source: null } })).peerReviewed).toBeNull();
  });
});

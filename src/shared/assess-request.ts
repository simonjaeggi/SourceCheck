/**
 * What an assessment is made from and what comes back: builds the request from a source and the thesis context, and
 * the state of one assessment as the pages and the exports use it.
 */
import {
  type AssessDebug,
  type AssessErrorCode,
  type AssessmentRequest,
  type AssessmentResponse,
  LIMITS,
} from "./assessment.ts";
import { peerReviewStatus } from "./scoring.ts";
import type { OpenAlexWork } from "./work.ts";

/** What the server reported about a call, kept for exports. */
export type AssessMeta = {
  model?: string;
  prompt_version?: string;
  requested_model?: string;
  at: string;
  duration_ms: number;
  /** whether the model reasoned before answering (asked to, or a model that always does), and how many tokens it spent on that */
  reasoning?: boolean;
  reasoning_tokens?: number;
};

export type AssessState =
  | { status: "loading" }
  | {
      status: "done";
      assessment: AssessmentResponse;
      attempts: number;
      context: string;
      debug?: AssessDebug;
      meta?: AssessMeta;
      analysis?: string;
    }
  | {
      status: "error";
      code: AssessErrorCode;
      message: string;
      debug?: AssessDebug;
      meta?: AssessMeta;
      retryAfter?: number;
      /** the request never reached the server (no connection); the assessment itself did not fail */
      network?: boolean;
      /** for rate_limited: which limit was hit (see LIMIT_SOURCES), and the busy provider if known */
      limitSource?: string;
      provider?: string;
    };

/** Why the thesis context cannot be sent yet, or null when it is fine. */
export function contextProblem(context: string): string | null {
  const c = context.trim();
  if (!c) return "Add your thesis context (topic and research question) in the input panel first.";
  if (c.length > LIMITS.thesisContext)
    return `Your context is ${c.length} characters; the limit is ${LIMITS.thesisContext}.`;
  return null;
}

/** The facts the AI gets: the same kinds of information the experts see on the form. */
export function buildRequest(w: OpenAlexWork, context: string): AssessmentRequest {
  const cut = (s: string) => s.slice(0, LIMITS.fact);
  const details = w._sourcecheck.details ?? {};
  const base = w._sourcecheck.origin === "manual" ? manualFacts() : openAlexFacts(w);
  // Your details replace the OpenAlex value fact by fact; empty fields keep it.
  const facts: AssessmentRequest["facts"] = { ...base };
  // "-" leaves the fact out altogether (e.g. an abstract the experts did not see).
  for (const k of [
    "source_type",
    "venue",
    "authors",
    "year",
    "peer_review",
    "venue_metric",
    "citations",
    "link",
  ] as const) {
    const given = details[k];
    if (given === "-") delete facts[k];
    else if (given) facts[k] = cut(given);
  }
  if (details.abstract === "-") delete facts.abstract;
  else if (details.abstract) facts.abstract = details.abstract.slice(0, LIMITS.abstract);
  return {
    thesis_context: context.trim(),
    // where and for which statement the thesis cites it; without it, the AI judges against the thesis context
    ...(details.use && details.use !== "-" ? { use_of_source: details.use.slice(0, LIMITS.useOfSource) } : {}),
    reference: w._sourcecheck.raw_reference.slice(0, LIMITS.reference),
    facts,
    language: "en",
  };
}

/** A source OpenAlex does not have: only what you entered, and that it is not indexed. */
function manualFacts(): AssessmentRequest["facts"] {
  return { citations: "not indexed in OpenAlex" };
}

/** What OpenAlex says about the work. */
export function openAlexFacts(w: OpenAlexWork): AssessmentRequest["facts"] {
  const src = w.primary_location.source;
  const cut = (s: string) => s.slice(0, LIMITS.fact);
  const pr = peerReviewStatus(w);
  const authorDetails = w._sourcecheck.author_details;
  // Institution and h-index per author when OpenAlex has them, otherwise names only.
  const authors = authorDetails?.length
    ? authorDetails
        .map((d) => {
          const extra = [d.institution, d.h_index != null ? `h-index ${d.h_index}` : null].filter(Boolean).join(", ");
          return extra ? `${d.name} (${extra})` : d.name;
        })
        .join("; ")
    : w.authorships.map((a) => a.author.display_name).join(", ");
  const pct = w.citation_normalized_percentile?.value;
  return {
    source_type: cut(`${w.type}${w.primary_location.version === "submittedVersion" ? " (submitted version)" : ""}`),
    venue: cut(
      src
        ? `${src.display_name}${src.host_organization_name ? ` (${src.host_organization_name})` : ""}, ${src.type}`
        : "no venue found",
    ),
    authors: cut(authors),
    year: String(w.publication_year),
    peer_review: pr === true ? "yes" : pr === false ? "no" : "unknown",
    citations: cut(
      `${w.cited_by_count} (OpenAlex)${pct != null ? `, ${(pct * 100).toFixed(0)}th percentile for age and field` : ""}${w.is_retracted ? ", RETRACTED" : ""}`,
    ),
    link: w.doi ?? "none",
    ...(w._sourcecheck.abstract ? { abstract: w._sourcecheck.abstract.slice(0, LIMITS.abstract) } : {}),
  };
}

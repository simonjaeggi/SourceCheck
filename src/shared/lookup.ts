/**
 * LOOKUP DTOs for POST /api/lookup (references → OpenAlex records).
 * Shared by the browser and the server function. Strict, like the assessment DTOs.
 */

import { ErrorSchema } from "@bottomstearablesesameremover/api-kit";
import * as z from "zod";
import { OpenAlexWorkSchema, WebSourceSchema } from "./work.ts";

export const LOOKUP_LIMITS = {
  /** whole request body in bytes, checked before JSON parsing */
  requestBytes: 64_000,
  /** references per request; each one without a DOI costs one OpenAlex search */
  references: 60,
  /** characters per reference line */
  reference: 800,
} as const;

export const LookupRequestSchema = z.strictObject({
  references: z.array(z.string().trim().min(1).max(LOOKUP_LIMITS.reference)).min(1).max(LOOKUP_LIMITS.references),
});
export type LookupRequest = z.infer<typeof LookupRequestSchema>;

export const UnmatchedSchema = z.object({
  reference: z.string(),
  /** position in the pasted list (0-based), for "Input order" */
  index: z.number(),
  reason: z.enum([
    "web_source",
    "possible_match",
    "not_found",
    "no_confident_match",
    "openalex_rate_limited",
    "openalex_error",
  ]),
  /** for "possible_match": the record that may be this source, used only once the user confirms it */
  candidate: OpenAlexWorkSchema.optional(),
  /** for "web_source": title, link and site read from the reference */
  web: WebSourceSchema.optional(),
});
export type Unmatched = z.infer<typeof UnmatchedSchema>;

export const UNMATCHED_LABELS: Record<Unmatched["reason"], string> = {
  web_source:
    "Web page, software or documentation (no journal or publisher details), so it is not looked up in OpenAlex.",
  possible_match:
    "OpenAlex has a similar record, but too little agrees to be sure. Check it and confirm if it is this source.",
  not_found: "No matching record in OpenAlex.",
  no_confident_match: "OpenAlex found records with similar titles, but none matched closely enough.",
  openalex_rate_limited: "OpenAlex rate limit reached; try again later.",
  openalex_error: "OpenAlex could not be reached for this reference.",
};

export const LOOKUP_ERROR_CODES = [
  "invalid_request",
  "payload_too_large",
  "forbidden_origin",
  "rate_limited",
  "upstream_error",
] as const;
export type LookupErrorCode = (typeof LOOKUP_ERROR_CODES)[number];

export const LOOKUP_ERROR_MESSAGES: Record<LookupErrorCode, string> = {
  invalid_request: `Check the reference list: at most ${LOOKUP_LIMITS.references} references, each at most ${LOOKUP_LIMITS.reference} characters.`,
  payload_too_large: "The reference list is too long.",
  forbidden_origin: "This request was blocked because it did not come from SourceCheck.",
  rate_limited: "Too many lookups in a short time. Please wait a moment and try again.",
  upstream_error: "OpenAlex could not be reached. Please try again later.",
};

export const LookupResponseSchema = z.object({
  /** in input order; a reference that matches the same record as an earlier one is left out */
  works: z.array(OpenAlexWorkSchema),
  unmatched: z.array(UnmatchedSchema),
  meta: z.object({ doi_matches: z.number(), title_matches: z.number(), cached: z.number(), api_key: z.boolean() }),
});
export type LookupResponse = z.infer<typeof LookupResponseSchema>;

/** The shared error shape ({ error, issues }) plus what the page acts on. */
export const LookupErrorSchema = ErrorSchema.extend({
  code: z.enum(LOOKUP_ERROR_CODES),
  retry_after_s: z.number().optional(),
});
export type LookupError = z.infer<typeof LookupErrorSchema>;

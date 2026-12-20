import * as z from "zod";

/**
 * A source as the app uses it: an OpenAlex /works record (only the fields we read), plus SourceCheck's own fields
 * under `_sourcecheck`. Built by src/server/features/lookup/openalex.ts.
 */

const DETAIL_KEYS = [
  "title",
  "use",
  "source_type",
  "venue",
  "authors",
  "year",
  "peer_review",
  "venue_metric",
  "citations",
  "link",
  "abstract",
] as const;

/** Facts you can enter for a source, the same rows as the expert form. All optional except a title for manual sources. */
export const SourceDetailsSchema = z.partialRecord(z.enum(DETAIL_KEYS), z.string());
export type SourceDetails = z.infer<typeof SourceDetailsSchema>;

/** What can be read from a web source's reference, for showing it in the list. */
export const WebSourceSchema = z.object({
  title: z.string(),
  url: z.string().nullable(),
  site: z.string().nullable(),
  year: z.number().nullable(),
  accessed: z.number().nullable(),
});
export type WebSource = z.infer<typeof WebSourceSchema>;

export const OpenAlexWorkSchema = z.object({
  id: z.string(),
  doi: z.string().nullable(),
  display_name: z.string(),
  publication_year: z.number(),
  /** OpenAlex work type: "article", "preprint", "book-chapter", "review", "conference-paper", "dataset", … */
  type: z.string(),
  authorships: z.array(
    z.object({
      /** "first", "middle" or "last" */
      author_position: z.string(),
      author: z.object({ id: z.string().nullish(), display_name: z.string() }),
      institutions: z.array(z.object({ display_name: z.string() })).optional(),
    }),
  ),
  primary_location: z.object({
    version: z.enum(["publishedVersion", "submittedVersion", "acceptedVersion"]).nullable(),
    source: z
      .object({
        display_name: z.string(),
        /** "journal", "conference", "repository", "book series", "ebook platform", … */
        type: z.string(),
        host_organization_name: z.string().nullable(),
        issn_l: z.string().nullable(),
        is_core: z.boolean(),
        is_in_doaj: z.boolean(),
      })
      .nullable(),
  }),
  cited_by_count: z.number(),
  fwci: z.number().nullable(),
  citation_normalized_percentile: z
    .object({ value: z.number(), is_in_top_1_percent: z.boolean(), is_in_top_10_percent: z.boolean() })
    .nullable(),
  counts_by_year: z.array(z.object({ year: z.number(), cited_by_count: z.number() })),
  referenced_works_count: z.number(),
  is_retracted: z.boolean(),
  /** oa_status: "gold", "green", "hybrid", "bronze", "diamond" or "closed" */
  open_access: z.object({ is_oa: z.boolean(), oa_status: z.string() }),
  indexed_in: z.array(z.string()),
  topics: z.array(z.object({ display_name: z.string(), score: z.number() })),
  _sourcecheck: z.object({
    /** highest h-index among the authors (OpenAlex `/authors/{id}` summary_stats.h_index) */
    max_author_h_index: z.number().nullable(),
    /** the raw reference string as parsed from the user's paste */
    raw_reference: z.string(),
    /** position of that reference in the pasted list (0-based), for "Input order" */
    input_index: z.number().optional(),
    /** where this record came from: OpenAlex, or details you entered for a source OpenAlex does not have */
    origin: z.enum(["openalex", "manual"]),
    /** facts you entered; for an OpenAlex record they replace OpenAlex's value for that fact */
    details: SourceDetailsSchema.optional(),
    /** for a manual source: the unmatched entry it was made from, so removing the details restores it */
    unmatched: z.object({ reason: z.string(), web: WebSourceSchema.optional() }).optional(),
    /** how the reference was matched to the OpenAlex record */
    match: z
      .object({
        method: z.enum(["doi", "title_search"]),
        /** "confirmed": an uncertain match the user accepted */
        confidence: z.enum(["exact", "likely", "uncertain", "confirmed"]),
        /** what agreed besides the title: "author", "year", "venue" */
        signals: z.array(z.string()).optional(),
      })
      .optional(),
    /** abstract rebuilt from OpenAlex abstract_inverted_index, shortened */
    abstract: z.string().nullish(),
    /** per author: last known institution and h-index (OpenAlex /authors) */
    author_details: z
      .array(z.object({ name: z.string(), institution: z.string().nullable(), h_index: z.number().nullable() }))
      .optional(),
  }),
});
export type OpenAlexWork = z.infer<typeof OpenAlexWorkSchema>;

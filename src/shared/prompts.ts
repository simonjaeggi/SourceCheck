/**
 * The assessment prompts you can choose from. Only ids and labels live here (shared with
 * the browser); the prompt texts live on the server in src/server/features/assess/prompt.ts, keyed by the same
 * ids. The browser can only pick one of these ids, never send or change prompt text.
 *
 * To add a prompt: add its id here, and its text to PROMPT_TEXTS in src/server/features/assess/prompt.ts
 * (TypeScript fails until both exist).
 */
import * as z from "zod";

export const PROMPTS = [
  {
    id: "v2.1",
    label: "v2.1 (expert form v2)",
    description:
      "Rubric and anchors from the expert form v2; strict rules against inferring facts. Reason first, then rating per criterion.",
  },
  {
    id: "zs-1",
    label: "Zero-shot",
    description: "Same rubric as v2.1. No examples, no reasoning step: rating first, then a short reason.",
  },
  {
    id: "cot-1",
    label: "Chain of thought",
    description:
      "Same rubric as v2.1, plus a step-by-step analysis before any rating; the analysis is kept with the result.",
  },
  {
    id: "fs-1",
    label: "Few-shot (3 examples)",
    description: "The zero-shot prompt plus three fictional worked examples (suitable, with reservations, not usable).",
  },
] as const;

export type PromptId = (typeof PROMPTS)[number]["id"];
export const DEFAULT_PROMPT: PromptId = "fs-1";
export const PROMPT_IDS = PROMPTS.map((p) => p.id) as [PromptId, ...PromptId[]];
export const PromptIdSchema = z.enum(PROMPT_IDS, "Unknown prompt.");
export const promptLabel = (id: string) => PROMPTS.find((p) => p.id === id)?.label ?? id;

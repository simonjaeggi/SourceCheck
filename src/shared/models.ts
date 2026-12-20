import * as z from "zod";

/** A free OpenRouter model the app offers. */
export const ModelOptionSchema = z.object({
  id: z.string(),
  name: z.string(),
  context_length: z.number().nullable(),
  /** the model always reasons; the reasoning switch can't turn it off */
  reasoning_always: z.boolean(),
});
export type ModelOption = z.infer<typeof ModelOptionSchema>;

/** The answer of GET /api/models: what the picker offers, and what "Default" uses, in fallback order. */
export const ModelsSchema = z.object({ models: z.array(ModelOptionSchema), default: z.array(z.string()) });
export type Models = z.infer<typeof ModelsSchema>;

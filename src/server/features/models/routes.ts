import { errorResponse, jsonContent } from "@bottomstearablesesameremover/api-kit";
import { createRoute } from "@hono/zod-openapi";
import { ModelsSchema } from "../../../shared/models.ts";
import { createRouter } from "../../lib/router.ts";
import { compatibleModels, defaultModels } from "./service.ts";

const list = createRoute({
  method: "get",
  path: "/models",
  summary: "The models the assessment offers",
  responses: {
    200: jsonContent(ModelsSchema, "Free OpenRouter models with structured outputs"),
    502: errorResponse("OpenRouter's model list could not be loaded"),
  },
});

export const modelRoutes = (fetcher?: typeof fetch) =>
  createRouter().openapi(list, async (c) => {
    try {
      const models = await compatibleModels(fetcher);
      c.header("cache-control", "public, max-age=600");
      return c.json({ models, default: await defaultModels(fetcher) }, 200);
    } catch (e) {
      console.error("[models]", e);
      return c.json({ error: "The model list could not be loaded from OpenRouter." }, 502);
    }
  });

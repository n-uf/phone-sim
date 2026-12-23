// Content collections: the blog and the use cases, one schema (src/lib/schema.mjs). A folder may hold no page yet.
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { articleSchema } from "./lib/schema.mjs";

export const collections = {
  blog: defineCollection({ loader: glob({ pattern: "*.md", base: "./src/content/blog" }), schema: articleSchema }),
  useCases: defineCollection({ loader: glob({ pattern: "*.md", base: "./src/content/use-cases" }), schema: articleSchema }),
};

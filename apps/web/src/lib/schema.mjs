// The front-matter schema of an article (a blog post or a use case). A file that breaks it fails the build.
import { z } from "astro/zod";

const sitePath = z.string().regex(/^\/(?:[a-z0-9-]+\/)*$/, "a site path in lower case with a trailing slash, e.g. /use-cases/x/");

const day = (/** @type {Date} */ date) => date.toISOString().slice(0, 10);

export const articleSchema = z
  .object({
    title: z.string().min(1).max(60),
    description: z.string().min(120).max(155),
    h1: z.string().min(10).max(90),
    mainKeyword: z.string().min(1),
    kind: z.enum(["use-case", "how-to", "what-is", "comparison", "best-tools"]),
    published: z.coerce.date(), // the day the page goes live (UTC); for a draft, the day it is scheduled for
    updated: z.coerce.date(),
    draft: z.boolean().default(false), // true: scheduled; .github/workflows/publish.yml flips it on its `published` day
    /** A share picture of its own in public/, 1200 × 630, by scripts/render-og.mjs; without one it is the site's. */
    image: z.string().regex(/^\/og-[a-z0-9-]+\.png$/, "a picture in public/, e.g. /og-foldable-phone.png").optional(),
    author: z.literal("n-uf"),
    takeaways: z.array(z.string().min(1)).min(3).max(5),
    faq: z.array(z.object({ q: z.string().includes("?"), a: z.string().min(40) })).min(3).max(5),
    sources: z.array(z.object({ title: z.string().min(1), url: z.url(), checked: z.coerce.date() })).default([]),
    related: z.array(sitePath).default([]),
  })
  .refine((d) => d.updated >= d.published, { message: "updated is earlier than published", path: ["updated"] })
  // the publish step's flip changes only the `draft` line, so a later `updated` day would be in the future on go-live
  // day and fail that day's build
  .refine((d) => !d.draft || day(d.updated) === day(d.published), {
    message: "a draft's updated date must equal published",
    path: ["updated"],
  })
  // UTC days: only a draft may wait for its date
  .refine((d) => d.draft || day(d.published) <= day(new Date()), {
    message: "published is a future date but the page is not a draft: set draft: true (it goes live on that date)",
    path: ["published"],
  })
  .refine((d) => d.draft || day(d.updated) <= day(new Date()), {
    message: "updated is a future date but the page is not a draft",
    path: ["updated"],
  })
  // {{live:/path/}}…{{/live}} works only in the markdown body: in front matter it would show as is in titles, meta
  // tags, FAQ and JSON-LD
  .refine((d) => !/\{\{\s*\/?\s*live(?![a-z0-9_])/i.test(JSON.stringify(d)), {
    message: "{{live:…}} blocks work only in the markdown body, not in front matter",
  });

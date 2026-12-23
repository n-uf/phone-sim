// Every crawler may read everything; the AI crawlers are named so the permission is explicit.
import type { APIRoute } from "astro";
import { SITE } from "../lib/site.mjs";

const agents = ["*", "GPTBot", "ClaudeBot", "PerplexityBot", "CCBot"];

export const GET: APIRoute = () => {
  const rules = agents.map((agent) => `User-agent: ${agent}\nAllow: /\n`).join("\n");
  return new Response(`${rules}\nSitemap: ${SITE}/sitemap-index.xml\n`, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};

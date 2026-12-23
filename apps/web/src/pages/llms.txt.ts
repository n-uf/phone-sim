// /llms.txt: live pages only, in previews too.
import type { APIRoute } from "astro";
import { loadSite, pathOf } from "../lib/content";
import { isLive } from "../lib/live.mjs";
import { llmsTxt } from "../lib/llms.mjs";
import { DESCRIPTION, DOCS, NAME, PACKAGE, REPO, SITE } from "../lib/site.mjs";

export const GET: APIRoute = async () => {
  const { sections } = await loadSite();
  const text = llmsTxt({
    site: SITE,
    name: NAME,
    summary: `${DESCRIPTION} The package is ${PACKAGE}, MIT licensed, made by n-uf (https://n-uf.com). Source: ${REPO}`,
    pages: [{ path: "/", title: PACKAGE, description: DESCRIPTION }, ...DOCS.map(({ path, h1, description }) => ({ path, title: h1, description }))],
    sections: sections.map((section) => ({
      heading: section.title,
      index: { path: section.path, title: section.title, description: section.description },
      pages: section.entries.filter(isLive).map((e) => ({ path: pathOf(section, e), title: e.data.h1, description: e.data.description })),
    })),
  });
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};

// The site's content as the routes see it. Every load validates every page, drafts too (live-blocks.mjs), so a build
// fails on a bad link or live block before the page's day comes.
import { getCollection, type CollectionEntry } from "astro:content";
import { applyLiveBlocks, parseLiveBlocks, validatePage } from "./live-blocks.mjs";
import { isLive, showsDrafts } from "./live.mjs";
import { SECTIONS, SITE } from "./site.mjs";

export type Article = CollectionEntry<"blog"> | CollectionEntry<"useCases">;

export interface Section {
  dir: string;
  title: string;
  description: string;
  path: string;
  /** the entries of this build (drafts only where they are shown), newest first */
  entries: Article[];
  /** is there a published entry, in any build */
  hasLive: boolean;
}

export const drafts = showsDrafts({ dev: import.meta.env.DEV, vercelEnv: process.env.VERCEL_ENV });

// Asking Astro for an empty collection logs a warning, so a folder with no file is never asked
const files: Record<string, object> = {
  blog: import.meta.glob("../content/blog/*.md"),
  "use-cases": import.meta.glob("../content/use-cases/*.md"),
};

export const day = (date: Date) => date.toISOString().slice(0, 10);
export const pathOf = (section: { dir: string }, entry: { id: string }) => `/${section.dir}/${entry.id}/`;
const fileOf = (dir: string, entry: Article) => entry.filePath ?? `src/content/${dir}/${entry.id}.md`;
// by name, not by object: dev loads again for each page, and Astro hands out new entry objects each time
const keyOf = (entry: Article) => `${entry.collection}/${entry.id}`;

async function load() {
  const all = await Promise.all(
    SECTIONS.map(async (section) => {
      const names = Object.keys(files[section.dir] ?? {}).map((file) => file.slice(file.lastIndexOf("/") + 1));
      // the publish job and the sitemap take the file name as the slug, so it must be the id Astro gives the page
      for (const name of names) {
        if (!/^[a-z0-9][a-z0-9-]*\.md$/.test(name)) throw new Error(`src/content/${section.dir}/${name}: name it in lower case, digits and hyphens`);
      }
      const entries: Article[] = names.length > 0 ? await getCollection(section.collection as "blog" | "useCases") : [];
      return { section, entries };
    }),
  );

  const pages = new Map<string, { draft: boolean; published: string }>([["/", { draft: false, published: "" }]]);
  for (const { section, entries } of all) {
    if (entries.length === 0) continue;
    const live = entries.some(isLive);
    // a section index is built from the day its first entry is
    const first = entries.map((e) => day(e.data.published)).sort()[0] ?? "";
    pages.set(`/${section.dir}/`, { draft: !live, published: live ? "" : first });
    for (const entry of entries) {
      pages.set(pathOf(section, entry), { draft: !isLive(entry), published: day(entry.data.published) });
    }
  }

  // the pages with a real {{live:}} block; `{{` alone is ordinary text (React `style={{ }}`, Vue `{{ }}`)
  const liveBlockEntries = new Set<string>();
  for (const { section, entries } of all) {
    for (const entry of entries) {
      const file = fileOf(section.dir, entry);
      if (entry.body?.trim() && !entry.rendered?.html) throw new Error(`${file}: no rendered HTML to validate`);
      const html = entry.rendered?.html ?? "";
      if (parseLiveBlocks(html, file).length > 0) {
        // drafts too: this must fail when the page is merged, not on the day it goes live
        if (html.includes("__ASTRO_IMAGE_")) throw new Error(`${file}: live blocks and local images in one page are not supported yet`);
        liveBlockEntries.add(keyOf(entry));
      }
      validatePage({
        html,
        where: file,
        path: pathOf(section, entry),
        draft: !isLive(entry),
        published: day(entry.data.published),
        site: SITE,
        lookup: (path: string) => pages.get(path),
      });
      for (const path of entry.data.related) {
        if (!pages.has(path)) throw new Error(`${file}: related link ${path} is no page of this site`);
      }
    }
  }

  const sections: Section[] = all.map(({ section, entries }) => ({
    dir: section.dir,
    title: section.title,
    description: section.description,
    path: `/${section.dir}/`,
    hasLive: entries.some(isLive),
    entries: entries
      .filter((e) => drafts || isLive(e))
      .sort((a, b) => +b.data.updated - +a.data.updated || a.id.localeCompare(b.id)),
  }));

  /** Is a site path a page of this build? */
  const status = (path: string): "built" | "unbuilt" | "none" => {
    const page = pages.get(path);
    if (!page) return "none";
    return drafts || !page.draft ? "built" : "unbuilt";
  };

  /** The title and description of a page of this build, for related links; undefined while it is not built. */
  const info = (path: string) => {
    for (const section of sections) {
      if (path === section.path && section.entries.length > 0) return { title: section.title, description: section.description };
      const entry = section.entries.find((e) => pathOf(section, e) === path);
      if (entry) return { title: entry.data.h1, description: entry.data.description };
    }
    return undefined;
  };

  /** The entry's body with its live blocks resolved, or null when it has none (render it the usual way). */
  const liveHtml = (entry: Article): string | null => {
    if (!liveBlockEntries.has(keyOf(entry))) return null;
    return applyLiveBlocks(entry.rendered?.html ?? "", status, entry.filePath ?? entry.id);
  };

  return { sections, info, liveHtml };
}

let cached: ReturnType<typeof load> | undefined;

/** One load per build; dev reloads every time, so an edit shows. */
export function loadSite() {
  if (import.meta.env.DEV) return load();
  cached ??= load();
  return cached;
}

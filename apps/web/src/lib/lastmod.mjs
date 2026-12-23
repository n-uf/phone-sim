// The sitemap's `lastmod`: a real change date, the `updated` day in the front matter of live content, never a build
// time. Pages with no such date get none. Reads files with node:fs only, so astro.config.mjs and the checks run it.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isLive } from "./live.mjs";
import { SECTIONS } from "./site.mjs";

/** apps/web, the folder that holds src/content. */
const APP_ROOT = fileURLToPath(new URL("../..", import.meta.url));

// `draft:` as publish-due.mjs reads it: a top-level key with a YAML true, a trailing comment allowed
const DRAFT_TRUE = /^(["']?)draft\1[ \t]*:[ \t]+(?:true|True|TRUE)(?:[ \t]+#.*)?[ \t]*\r?$/m;
const UPDATED = /^(["']?)updated\1[ \t]*:[ \t]+["']?(\d{4}-\d{2}-\d{2})/m;

/**
 * Every content file with its path, draft flag and `updated` day.
 * @param {string} [root] apps/web
 * @returns {{ dir: string, slug: string, path: string, data: { draft: boolean }, updated: string | null }[]}
 */
export function readEntries(root = APP_ROOT) {
  return SECTIONS.flatMap(({ dir }) => {
    const folder = join(root, "src/content", dir);
    if (!existsSync(folder)) return [];
    return readdirSync(folder)
      .filter((file) => file.endsWith(".md"))
      .sort()
      .map((file) => {
        const text = readFileSync(join(folder, file), "utf8");
        const front = text.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "";
        const slug = file.slice(0, -3);
        return { dir, slug, path: `/${dir}/${slug}/`, data: { draft: DRAFT_TRUE.test(front) }, updated: front.match(UPDATED)?.[2] ?? null };
      });
  });
}

const utc = (/** @type {string} */ day) => new Date(`${day}T00:00:00Z`);

/**
 * Full address to change date, for each live article and for each section index (its newest live article).
 * @param {{ site: string, root?: string }} options `site` has no trailing slash
 * @returns {Map<string, Date>}
 */
export function buildLastmod({ site, root }) {
  const lastmod = new Map();
  for (const entry of readEntries(root)) {
    if (!isLive(entry) || !entry.updated) continue;
    const date = utc(entry.updated);
    lastmod.set(`${site}${entry.path}`, date);
    const index = `${site}/${entry.dir}/`;
    if (!lastmod.has(index) || lastmod.get(index) < date) lastmod.set(index, date);
  }
  return lastmod;
}

/**
 * The site paths that are not live: each draft, and the index of a section that has drafts but no live page.
 * @param {string} [root] apps/web
 * @returns {string[]}
 */
export function draftPaths(root) {
  const entries = readEntries(root);
  const drafts = entries.filter((entry) => !isLive(entry));
  const liveDirs = new Set(entries.filter(isLive).map((entry) => entry.dir));
  const indexes = new Set(drafts.filter((entry) => !liveDirs.has(entry.dir)).map((entry) => `/${entry.dir}/`));
  return [...drafts.map((entry) => entry.path), ...indexes];
}

/** The full addresses of `draftPaths`, to keep out of the sitemap where drafts are built. */
export function draftUrls({ site, root }) {
  return new Set(draftPaths(root).map((path) => `${site}${path}`));
}

/** The `serialize` function of `@astrojs/sitemap` for a lastmod map. */
export function lastmodSerialize(/** @type {Map<string, Date>} */ lastmod) {
  return (/** @type {any} */ item) => {
    const date = lastmod.get(item.url);
    if (date) item.lastmod = date.toISOString();
    return item;
  };
}

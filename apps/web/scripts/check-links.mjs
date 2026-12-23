#!/usr/bin/env node
// Fails the build on what would be wrong on the live site. Runs after `astro build` (see "build" in package.json):
//   - an internal link, image, script or stylesheet that points to no built file (a live page linking to a draft ends
//     up here, since production builds no page for a draft);
//   - a page without og:image or twitter:image, or with one that is not a built file;
//   - a `{{live` marker left in any built text file;
//   - a leaked draft: a draft's page, sitemap entry or llms.txt line, or those of the list page of a section that has
//     only drafts. In a Vercel preview, where drafts are built on purpose, such a page must instead carry noindex and
//     stay out of the sitemap and llms.txt.
//
//   node scripts/check-links.mjs --host <host> [--content <app root>] [dist-dir]
//     --host     the site's own bare host; an absolute link to it counts as internal
//     --content  the folder that holds src/content (default: apps/web)
//     dist-dir   default: apps/web/dist
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { draftPaths } from "../src/lib/lastmod.mjs";
import { showsDrafts } from "../src/lib/live.mjs";

const app = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
const take = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args.splice(at, 2)[1] : undefined;
};
const host = take("--host");
const content = resolve(take("--content") ?? app);
if (!host || !/^[a-z0-9.-]+(:\d+)?$/i.test(host)) {
  console.error("check-links: --host <host> is required, a bare host such as phone-sim.n-uf.com");
  process.exit(2);
}
const dist = resolve(args[0] ?? join(app, "dist"));
if (!existsSync(dist)) {
  console.error(`check-links: ${dist} does not exist; run astro build first`);
  process.exit(1);
}

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* files(path);
    else yield path;
  }
}

const sitePath = (file) => "/" + relative(dist, file).replace(/\\/g, "/").replace(/(^|\/)index\.html$/, "$1");

function exists(path) {
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    // keep it as it is
  }
  const file = join(dist, decoded);
  if (decoded.endsWith("/")) return existsSync(join(file, "index.html"));
  if (extname(decoded)) return existsSync(file);
  return existsSync(`${file}.html`) || existsSync(join(file, "index.html"));
}

/** The path on this site a link points to, resolved from its page, or null for another host or scheme. */
function internalPath(raw, page) {
  let url;
  try {
    url = new URL(raw.replace(/&amp;/g, "&").trim(), `https://${host}${page}`);
  } catch {
    return null;
  }
  return /^https?:$/.test(url.protocol) && url.host.toLowerCase() === host.toLowerCase() ? url.pathname : null;
}

const meta = (html, name) =>
  [...html.matchAll(/<meta\b[^>]*>/gi)]
    .filter((m) => new RegExp(`(?:property|name)\\s*=\\s*["']${name}["']`, "i").test(m[0]))
    .map((m) => m[0].match(/\scontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i))
    .map((m) => m?.[1] ?? m?.[2] ?? "")[0];

const problems = [];
let pages = 0;
let checked = 0;

for (const file of files(dist)) {
  const ext = extname(file);
  if (![".html", ".txt", ".xml", ".json"].includes(ext)) continue;
  const text = readFileSync(file, "utf8");
  if (/\{\{\s*\/?\s*live(?![a-z0-9_])/i.test(text)) problems.push(`${sitePath(file)}: a {{live marker is left in the output`);
  if (ext !== ".html") continue;
  pages++;
  const page = sitePath(file);
  const targets = [];
  // script and style bodies are text, not markup
  const markup = text.replace(/(<(script|style)\b[^>]*>)[\s\S]*?(<\/\2>)/gi, "$1$3");
  for (const m of markup.matchAll(/<(?:a|area|link|img|script|source)\b[^>]*?\s(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    targets.push(["", m[1] ?? m[2]]);
  }
  for (const name of ["og:image", "twitter:image"]) {
    const value = meta(markup, name);
    if (value) targets.push([`${name} `, value]);
    else if (page !== "/404.html") problems.push(`${page}: no ${name}`);
  }
  const seen = new Set();
  for (const [kind, raw] of targets) {
    const path = internalPath(raw, page);
    if (path === null || seen.has(kind + path)) continue;
    seen.add(kind + path);
    checked++;
    if (!exists(path)) problems.push(`${page} -> ${kind}${path}: no built file`);
  }
}

const preview = showsDrafts({ vercelEnv: process.env.VERCEL_ENV });
const listings = [...files(dist)]
  .filter((file) => /(?:^|\/)(?:sitemap[^/]*\.xml|llms\.txt)$/.test(file))
  .map((file) => [sitePath(file), readFileSync(file, "utf8")]);
for (const path of draftPaths(content)) {
  const file = join(dist, path, "index.html");
  if (existsSync(file)) {
    if (!preview) problems.push(`${path}: a draft is built (leaked)`);
    else if (!/noindex/i.test(meta(readFileSync(file, "utf8"), "robots") ?? "")) problems.push(`${path}: a draft preview without noindex`);
  }
  for (const [name, text] of listings) {
    // the whole address: followed by the end of a tag or of a markdown link
    if (new RegExp(`https://${host.replace(/\./g, "\\.")}${path}(?=[<)\\s"]|$)`).test(text)) {
      problems.push(`${name}: lists the draft ${path} (leaked)`);
    }
  }
}

if (problems.length > 0) {
  console.error(`check-links: ${problems.length} problem(s):`);
  for (const line of problems) console.error(`  ${line}`);
  process.exit(1);
}
console.log(`check-links: ok (${pages} pages, ${checked} internal links and assets)`);

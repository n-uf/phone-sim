// Links into a future page: in a markdown body, {{live:/path/}}…{{/live}} wraps a sentence that shows only once /path/
// is built. So a link merges together with the draft it points to and appears on the day that draft goes live, with no
// second commit. Production does not build drafts, so it removes the block; dev and previews keep it.
//
// Everything works on the rendered HTML of a body, and every page is validated in every build, drafts too, so a mistake
// shows when the page is merged, not on the day it goes live. Build errors (each names the file and the reason):
//   - a target that is no page; a nested, stray or unclosed block; a block across paragraphs or across formatting;
//   - a block inside a heading, list, quote, table or code;
//   - a bare link from a live page to a draft;
//   - a draft linking to a page that goes live later than itself.
// Plain JS with no Astro imports, so the tests run it with node.

const MARK = /\{\{live:([^{}]*)\}\}|\{\{\/live\}\}/g;
const BLOCK_TAG = /<\/?(?:p|ul|ol|li|h[1-6]|blockquote|pre|table|figure|div|hr)\b/i;
const SITE_PATH = /^\/(?:[a-z0-9-]+\/)*$/;
const CONTAINERS = [
  ["heading", ["h1", "h2", "h3", "h4", "h5", "h6"]],
  ["list", ["ul", "ol", "li"]],
  ["quote", ["blockquote"]],
  ["table", ["table"]],
  ["code", ["pre", "code"]],
];

/** @typedef {{ path: string, open: number, start: number, close: number, end: number }} Block */

function fail(where, reason) {
  throw new Error(`${where}: ${reason}`);
}

/** Which of heading, list, quote, table or code is still open at the end of `before`, or null. */
function container(before) {
  for (const [name, tags] of CONTAINERS) {
    for (const tag of tags) {
      const opened = before.match(new RegExp(`<${tag}(?=[\\s/>])`, "gi"))?.length ?? 0;
      const closed = before.match(new RegExp(`</${tag}\\s*>`, "gi"))?.length ?? 0;
      if (opened > closed) return name;
    }
  }
  return null;
}

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

/** Does the HTML of a block close a tag it did not open, or leave one open? Returns what is wrong, or null. */
function unbalancedTag(html) {
  const stack = [];
  for (const [, closing, name, selfClosing] of html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*?(\/?)>/g)) {
    const tag = name.toLowerCase();
    if (VOID_TAGS.has(tag) || selfClosing) continue;
    if (!closing) stack.push(tag);
    else if (stack.at(-1) === tag) stack.pop();
    else return `</${tag}> closes a tag that was opened outside the block`;
  }
  return stack.length > 0 ? `<${stack.at(-1)}> is opened inside the block and closed outside it` : null;
}

/**
 * The live blocks of a body, structure checked. `open`/`end` span the whole block, `start`/`close` its inside.
 * @param {string} html the rendered markdown body
 * @param {string} where the file name, for error messages
 * @returns {Block[]}
 */
export function parseLiveBlocks(html, where) {
  /** @type {Block[]} */
  const blocks = [];
  /** @type {{ path: string, open: number, start: number } | null} */
  let open = null;
  for (const m of html.matchAll(MARK)) {
    const inside = container(html.slice(0, m.index));
    if (m[0] !== "{{/live}}") {
      if (open) fail(where, `nested live block: {{live:${m[1]}}} starts inside the one for ${open.path}`);
      let path = m[1].trim();
      if (path !== "" && !path.endsWith("/")) path += "/";
      if (!SITE_PATH.test(path)) fail(where, `{{live:${m[1]}}} is not a site path like /blog/some-page/`);
      if (inside) fail(where, `the live block for ${path} is inside a ${inside}: put it in a paragraph`);
      open = { path, open: m.index, start: m.index + m[0].length };
      continue;
    }
    if (!open) fail(where, "stray {{/live}} with no {{live:...}} before it");
    const inner = html.slice(open.start, m.index);
    const tag = inner.match(BLOCK_TAG);
    if (tag) fail(where, `the live block for ${open.path} spans more than one paragraph (it contains ${tag[0]}>): keep it inside one sentence`);
    const unbalanced = unbalancedTag(inner);
    if (unbalanced) fail(where, `the live block for ${open.path} cuts through formatting (${unbalanced})`);
    if (inside) fail(where, `the live block for ${open.path} ends inside a ${inside}`);
    blocks.push({ ...open, close: m.index, end: m.index + m[0].length });
    open = null;
  }
  if (open) fail(where, `{{live:${open.path}}} is never closed with {{/live}}`);
  let rest = "";
  let pos = 0;
  for (const block of blocks) {
    rest += html.slice(pos, block.open);
    pos = block.end;
  }
  rest += html.slice(pos);
  // the whole word only: `{{ liveCount }}` is ordinary Vue text
  if (/\{\{\s*\/?\s*live(?![a-z0-9_])/i.test(rest)) fail(where, "stray {{live: or {{/live}} (not a complete {{live:/path/}}…{{/live}} pair)");
  return blocks;
}

const BLOCK_OPENING_TAG = /<(?:p|div)(?:\s[^>]*)?>/i;
const OPENING_PUNCTUATION = /[\s([{“‘"']/;

/**
 * Closes the gap a removed block leaves: the space after it goes with it, the one before it too when a closing tag or
 * the end follows, and one space is kept between two sentences that would otherwise run together.
 */
function closeGap(html, from, out) {
  let pos = from;
  while (pos < html.length && /\s/.test(html[pos])) pos++;
  if (pos >= html.length || html.startsWith("</", pos)) return { out: out.trimEnd(), pos };
  if (pos > from && out !== "") {
    const tags = out.match(/(?:<[^>]*>)+$/)?.[0] ?? "";
    const lastText = out.slice(0, out.length - tags.length).slice(-1);
    if (lastText !== "" && !OPENING_PUNCTUATION.test(lastText) && !BLOCK_OPENING_TAG.test(tags)) out += " ";
  }
  return { out, pos };
}

/**
 * The body with each block resolved: kept without its markers where its target is built, removed where it is not.
 * @param {string} html
 * @param {(path: string) => "built" | "unbuilt" | "none"} status "built": a page of this build; "unbuilt": a draft this
 *   build hides; "none": no such page
 * @param {string} where
 */
export function applyLiveBlocks(html, status, where) {
  let out = "";
  let pos = 0;
  let removed = false;
  for (const block of parseLiveBlocks(html, where)) {
    const state = status(block.path);
    if (state === "none") fail(where, `the live block target ${block.path} is no page of this site`);
    out += html.slice(pos, block.open);
    pos = block.end;
    if (state === "built") out += html.slice(block.start, block.close);
    else {
      removed = true;
      ({ out, pos } = closeGap(html, pos, out));
    }
  }
  out += html.slice(pos);
  return removed ? out.replace(/<p(?:\s[^>]*)?>\s*<\/p>\n?/g, "") : out;
}

/**
 * The links of a body to pages of this site, each with the target of the live block around it (null: none). Files
 * (/og.png, /llms.txt) and other hosts are left out; check-links.mjs covers files on the built site.
 * @param {string} html
 * @param {{ site: string, path: string, where: string }} page the site's origin and the page's own path
 * @returns {{ path: string, gate: string | null }[]}
 */
export function internalLinks(html, { site, path, where }) {
  const blocks = parseLiveBlocks(html, where);
  const own = new URL(site).host;
  const links = [];
  for (const m of html.matchAll(/<a\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const raw = (m[1] ?? m[2]).replace(/&amp;/g, "&").trim();
    let url;
    try {
      url = new URL(raw, new URL(path, site));
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol) || url.host !== own) continue;
    if (/\.[a-z0-9]+$/i.test(url.pathname)) continue;
    const target = url.pathname.endsWith("/") ? url.pathname : `${url.pathname}/`;
    const block = blocks.find((b) => m.index > b.open && m.index < b.close);
    links.push({ path: target, gate: block?.path ?? null });
  }
  return links;
}

/**
 * Checks one page's body against the whole site: its blocks, their targets and when its links become reachable.
 * @param {object} page
 * @param {string} page.html the rendered body
 * @param {string} page.where the file name, for error messages
 * @param {string} page.path the page's site path
 * @param {boolean} page.draft
 * @param {string} page.published YYYY-MM-DD
 * @param {string} page.site the site's origin
 * @param {(path: string) => { draft: boolean, published: string } | undefined} page.lookup a page of the site by path
 */
export function validatePage({ html, where, path, draft, published, site, lookup }) {
  for (const block of parseLiveBlocks(html, where)) {
    if (!lookup(block.path)) fail(where, `the live block target ${block.path} is no page of this site`);
  }
  for (const link of internalLinks(html, { site, path, where })) {
    const target = lookup(link.path);
    if (!target?.draft) continue; // live, or no page at all (check-links.mjs reports that on the built site)
    const gate = link.gate === null ? undefined : lookup(link.gate);
    // the first day this link shows: the page's own day, or its block's, whichever is later ("" = already)
    const shows = [draft ? published : "", gate?.draft ? gate.published : ""].sort().at(-1) ?? "";
    if (target.published <= shows) continue;
    fail(
      where,
      shows === ""
        ? `links to ${link.path}, a draft: wrap the sentence in {{live:${link.path}}}…{{/live}}`
        : `links to ${link.path}, which goes live later (${target.published}) than the link shows (${shows}): wrap the sentence in {{live:${link.path}}}…{{/live}}`,
    );
  }
}

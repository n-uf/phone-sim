// Tests for src/lib/live-blocks.mjs: the {{live:}} parser, the stripper and the link rules.
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyLiveBlocks, internalLinks, parseLiveBlocks, validatePage } from "../src/lib/live-blocks.mjs";

const SITE = "https://phone-sim.n-uf.com";
const built = () => "built";
const unbuilt = () => "unbuilt";
const block = (text, path = "/blog/b/") => `{{live:${path}}}${text}{{/live}}`;
const link = (href, text = "B") => `<a href="${href}">${text}</a>`;

test("a built target keeps the sentence without its markers", () => {
  assert.equal(applyLiveBlocks(`<p>One. ${block("See B.")} Two.</p>`, built, "a.md"), "<p>One. See B. Two.</p>");
});

test("an unbuilt target removes the sentence and closes the gap", () => {
  assert.equal(applyLiveBlocks(`<p>One. ${block("See B.")} Two.</p>`, unbuilt, "a.md"), "<p>One. Two.</p>");
  assert.equal(applyLiveBlocks(`<p>One.${block(" See B.")} Two.</p>`, unbuilt, "a.md"), "<p>One. Two.</p>");
  assert.equal(applyLiveBlocks(`<p>One. ${block("See B.")}</p>`, unbuilt, "a.md"), "<p>One.</p>");
  assert.equal(applyLiveBlocks(`<p>${block("See B.")}</p>\n<p>Two.</p>`, unbuilt, "a.md"), "<p>Two.</p>");
});

test("a path without its trailing slash gets one", () => {
  assert.equal(parseLiveBlocks(`<p>${block("x", "/blog/b")}</p>`, "a.md")[0].path, "/blog/b/");
});

const refused = (html, re) => assert.throws(() => applyLiveBlocks(html, built, "a.md"), re);

test("a bad target is refused", () => {
  assert.throws(() => applyLiveBlocks(`<p>${block("x")}</p>`, () => "none", "a.md"), /a\.md: the live block target \/blog\/b\/ is no page/);
  for (const path of ["", "blog/b/", "/Blog/b/", "https://example.org/", "/a b/"]) refused(`<p>${block("x", path)}</p>`, /is not a site path/);
});

test("nested, stray and unclosed blocks are refused", () => {
  refused(`<p>${block(`a ${block("b")} c`)}</p>`, /nested live block/);
  refused("<p>x {{/live}}</p>", /stray \{\{\/live\}\}/);
  refused("<p>{{live:/blog/b/}} x</p>", /never closed/);
  refused("<p>{{live /blog/b/}} x</p>", /stray \{\{live/);
  refused("<p>{{ live:/blog/b/ }} x</p>", /stray \{\{live/);
});

test("`{{ liveCount }}` is ordinary text; a broken marker is not", () => {
  for (const text of ["{{ liveCount }}", "{{ livePreview }}", "{{live_total}}", "{{ Lively }}"]) {
    assert.equal(applyLiveBlocks(`<p>${text}</p>`, built, "a.md"), `<p>${text}</p>`);
  }
  for (const text of ["{{live", "{{live:/x/", "{{/live}}", "{{ /live }}", "{{ live }}"]) refused(`<p>${text}</p>`, /stray/);
});

test("a block across paragraphs or across formatting is refused", () => {
  refused("<p>{{live:/blog/b/}}One.</p>\n<p>Two.{{/live}}</p>", /spans more than one paragraph/);
  refused("<p><strong>a {{live:/blog/b/}}b</strong> c{{/live}}</p>", /cuts through formatting/);
  refused("<p>{{live:/blog/b/}}<em>b{{/live}}</em></p>", /cuts through formatting/);
});

test("a block inside a heading, list, quote, table or code is refused", () => {
  const inside = block("x");
  refused(`<h2 id="t">${inside}</h2>`, /inside a heading/);
  refused(`<ul>\n<li>${inside}</li>\n</ul>`, /inside a list/);
  refused(`<ol><li><p>${inside}</p></li></ol>`, /inside a list/);
  refused(`<blockquote>\n<p>${inside}</p>\n</blockquote>`, /inside a quote/);
  refused(`<table><thead><tr><th>${inside}</th></tr></thead></table>`, /inside a table/);
  refused(`<pre class="astro-code"><code>${inside}</code></pre>`, /inside a code/);
  refused(`<p><code>${inside}</code></p>`, /inside a code/);
});

test("a block after a closed list, and after a <link>, is fine", () => {
  assert.doesNotThrow(() => applyLiveBlocks(`<ul><li>a</li></ul>\n<link rel="x">\n<p>${block("x")}</p>`, built, "a.md"));
});

test("internalLinks resolves own-host, relative and absolute links, and notes the block around each", () => {
  const html = `<p>${link("/blog/a/")} ${link("../c")} ${link(`${SITE}/blog/d/#x`)} ${link("https://example.org/e/")} ${link("/og.png")} ${block(link("/blog/b/"))}</p>`;
  assert.deepEqual(internalLinks(html, { site: SITE, path: "/blog/x/", where: "x.md" }), [
    { path: "/blog/a/", gate: null },
    { path: "/blog/c/", gate: null },
    { path: "/blog/d/", gate: null },
    { path: "/blog/b/", gate: "/blog/b/" },
  ]);
});

const site = new Map([
  ["/", { draft: false, published: "" }],
  ["/blog/live/", { draft: false, published: "2026-11-01" }],
  ["/blog/soon/", { draft: true, published: "2026-12-01" }],
  ["/blog/later/", { draft: true, published: "2027-01-01" }],
]);
const check = (html, page = {}) =>
  validatePage({ html, where: "x.md", path: "/blog/x/", draft: false, published: "2026-11-01", site: SITE, lookup: (p) => site.get(p), ...page });
const soon = { draft: true, published: "2026-12-01" };

test("a live page may link to live pages, and to a draft only inside that draft's block", () => {
  assert.doesNotThrow(() => check(`<p>${link("/blog/live/")} ${block(link("/blog/soon/"), "/blog/soon/")}</p>`));
  assert.throws(() => check(`<p>${link("/blog/soon/")}</p>`), /links to \/blog\/soon\/, a draft/);
  assert.throws(() => check(`<p>${link(`${SITE}/blog/soon/`)}</p>`), /a draft/);
});

test("a block on a live page does not cover a link to another, later draft or to a draft behind a live block", () => {
  assert.throws(() => check(`<p>${block(link("/blog/later/"), "/blog/soon/")}</p>`), /goes live later/);
  assert.throws(() => check(`<p>${block(link("/blog/soon/"), "/blog/live/")}</p>`), /a draft/);
  assert.doesNotThrow(() => check(`<p>${block(link("/blog/soon/"), "/blog/later/")}</p>`));
});

test("a draft may link to what goes live with it or before, not later, unless the block waits for it", () => {
  assert.doesNotThrow(() => check(`<p>${link("/blog/soon/")} ${link("/blog/live/")}</p>`, soon));
  assert.throws(() => check(`<p>${link("/blog/later/")}</p>`, soon), /goes live later \(2027-01-01\)/);
  assert.doesNotThrow(() => check(`<p>${block(link("/blog/later/"), "/blog/later/")}</p>`, soon));
});

test("a page's block targets must exist, drafts' too", () => {
  assert.throws(() => check(`<p>${block("x", "/blog/gone/")}</p>`, soon), /is no page/);
});

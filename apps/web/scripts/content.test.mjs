// Tests for the site's small modules (src/lib): schema, the live rule, lastmod, JSON-LD, llms.txt, and the share image.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { faqPage, inlineHtml, organization, plainText, scriptJson, website } from "../src/lib/jsonld.mjs";
import { buildLastmod, draftPaths, draftUrls, lastmodSerialize } from "../src/lib/lastmod.mjs";
import { isLive, showsDrafts } from "../src/lib/live.mjs";
import { llmsTxt } from "../src/lib/llms.mjs";
import { articleSchema } from "../src/lib/schema.mjs";
import { DESCRIPTION, SECTIONS, SITE } from "../src/lib/site.mjs";

const valid = () => ({
  title: "A title",
  description: "d".repeat(130),
  h1: "A heading long enough",
  mainKeyword: "phone frame",
  kind: "how-to",
  published: "2026-11-01",
  updated: "2026-11-01",
  author: "n-uf",
  takeaways: ["one", "two", "three"],
  faq: [1, 2, 3].map((n) => ({ q: `Question ${n}?`, a: "a".repeat(40) })),
});
const parses = (change) => articleSchema.safeParse({ ...valid(), ...change }).success;

test("the schema takes a valid page, with draft false and empty lists by default", () => {
  const data = articleSchema.parse(valid());
  assert.equal(data.draft, false);
  assert.deepEqual([data.sources, data.related], [[], []]);
});

test("the schema refuses each rule broken", () => {
  for (const change of [
    { title: "t".repeat(61) },
    { description: "d".repeat(119) },
    { description: "d".repeat(156) },
    { h1: "short" },
    { h1: "h".repeat(91) },
    { mainKeyword: "" },
    { kind: "news" },
    { updated: "2026-10-31" },
    { author: "someone" },
    { takeaways: ["one", "two"] },
    { takeaways: ["1", "2", "3", "4", "5", "6"] },
    { faq: valid().faq.slice(0, 2) },
    { faq: valid().faq.map((f) => ({ ...f, q: "No question mark" })) },
    { faq: valid().faq.map((f) => ({ ...f, a: "a".repeat(39) })) },
    { sources: [{ title: "x", url: "not a url", checked: "2026-11-01" }] },
    { related: ["blog/x/"] },
    { related: ["/blog/x"] },
    { related: ["/Blog/x/"] },
    { h1: "A heading with {{live:/x/}}y{{/live}}" },
  ]) {
    assert.equal(parses(change), false, JSON.stringify(change));
  }
});

test("only a draft may be dated in the future", () => {
  const future = { published: "2999-01-01", updated: "2999-01-01" };
  assert.equal(parses(future), false);
  assert.equal(parses({ ...future, draft: true }), true);
});

test("live means not draft; only dev and previews show drafts", () => {
  assert.equal(isLive({ data: {} }), true);
  assert.equal(isLive({ data: { draft: true } }), false);
  assert.equal(showsDrafts({ vercelEnv: "production" }), false);
  assert.equal(showsDrafts({}), false);
  assert.equal(showsDrafts({ vercelEnv: "preview" }), true);
  assert.equal(showsDrafts({ dev: true }), true);
});

test("lastmod is the `updated` day of live content, and the newest one for a section index", () => {
  const root = mkdtempSync(join(tmpdir(), "lastmod-"));
  mkdirSync(join(root, "src/content/blog"), { recursive: true });
  const write = (name, front) => writeFileSync(join(root, "src/content/blog", name), `---\n${front}\n---\nupdated: 2030-01-01\n`);
  write("a.md", "updated: 2026-11-01");
  write("b.md", 'updated: "2026-11-03"\ndraft: false');
  write("c.md", "updated: 2026-12-01\ndraft: TRUE # held");
  write("d.md", "title: no date");
  const lastmod = buildLastmod({ site: SITE, root });
  assert.deepEqual(
    [...lastmod].map(([url, date]) => [url, date.toISOString().slice(0, 10)]).sort(),
    [
      [`${SITE}/blog/`, "2026-11-03"],
      [`${SITE}/blog/a/`, "2026-11-01"],
      [`${SITE}/blog/b/`, "2026-11-03"],
    ],
  );
  assert.deepEqual([...draftUrls({ site: SITE, root })], [`${SITE}/blog/c/`]);
  const serialize = lastmodSerialize(lastmod);
  assert.equal(serialize({ url: `${SITE}/blog/a/` }).lastmod, "2026-11-01T00:00:00.000Z");
  assert.equal(serialize({ url: `${SITE}/` }).lastmod, undefined);
});

test("JSON-LD text is the visible text without <code>, non-breaking spaces and hyphens", () => {
  assert.equal(plainText("Use <code>npm</code>\u00a0i, a light\u2011DOM one"), "Use npm i, a light-DOM one");
  assert.equal(inlineHtml('<code>a<b></code> & <script>'), "<code>a&lt;b&gt;</code> &amp; &lt;script&gt;");
  const faq = faqPage([{ q: "Is <code>x</code>\u00a0ok?", a: "Yes, <code>x</code> is." }]);
  assert.deepEqual(faq.mainEntity[0], { "@type": "Question", name: "Is x ok?", acceptedAnswer: { "@type": "Answer", text: "Yes, x is." } });
  assert.equal(scriptJson({ a: "</script>" }), '{"a":"\\u003c/script>"}');
});

test("the Organization and WebSite nodes", () => {
  assert.deepEqual(organization, {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": "https://n-uf.com/#org",
    name: "n-uf",
    url: "https://n-uf.com",
    sameAs: ["https://github.com/n-uf"],
  });
  assert.equal(website["@id"], "https://phone-sim.n-uf.com/#website");
  assert.equal(website.name, "phone-sim");
  assert.equal(website.url, "https://phone-sim.n-uf.com/");
});

test("llms.txt lists pages, and a section only when it has one", () => {
  const index = { path: "/blog/", title: "Blog", description: "b" };
  const text = llmsTxt({
    site: SITE,
    name: "phone-sim",
    summary: "S",
    pages: [{ path: "/", title: "Home", description: "h" }],
    sections: [
      { heading: "Blog", index, pages: [{ path: "/blog/a/", title: "A", description: "a" }] },
      { heading: "Use cases", index: { path: "/use-cases/", title: "U", description: "u" }, pages: [] },
    ],
  });
  assert.equal(text, `# phone-sim\n\n> S\n\n## Pages\n\n- [Home](${SITE}/): h\n\n## Blog\n\n- [Blog](${SITE}/blog/): b\n- [A](${SITE}/blog/a/): a\n`);
});

test("every fixed description is 120 to 155 characters", () => {
  for (const text of [DESCRIPTION, ...SECTIONS.map((s) => s.description)]) assert.ok(text.length >= 120 && text.length <= 155, `${text.length}: ${text}`);
});

test("public/og.png is a 1200x630 PNG", () => {
  const png = readFileSync(new URL("../public/og.png", import.meta.url));
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
});

test("only a draft may have a future `updated` day", () => {
  const ahead = { published: "2026-11-01", updated: "2999-01-01" };
  const result = articleSchema.safeParse({ ...valid(), ...ahead });
  assert.equal(result.success, false);
  assert.deepEqual(result.error.issues.map((issue) => issue.path), [["updated"]]);
  assert.equal(parses({ published: "2999-01-01", updated: "2999-01-01", draft: true }), true);
});

test("a draft's `updated` day equals its `published` day", () => {
  const later = articleSchema.safeParse({ ...valid(), updated: "2026-11-02", draft: true });
  assert.equal(later.success, false);
  assert.deepEqual(later.error.issues.map((issue) => [issue.path, issue.message]), [[["updated"], "a draft's updated date must equal published"]]);
  assert.equal(parses({ published: "2999-01-01", updated: "2999-02-01", draft: true }), false);
  assert.equal(parses({ updated: "2026-11-01", draft: true }), true);
  assert.equal(parses({ updated: "2026-11-02" }), true); // a live page may be updated later
});

test("front matter may say `{{ liveCount }}`, not hold a live marker", () => {
  for (const text of ["{{ liveCount }}", "{{livePreview}}"]) assert.equal(parses({ h1: `A heading with ${text}` }), true, text);
  for (const text of ["{{live", "{{live:/x/", "{{/live}}", "{{ /live }}"]) assert.equal(parses({ h1: `A heading with ${text}` }), false, text);
});

test("a section index counts as a draft only while the section has drafts and no live page", () => {
  const root = mkdtempSync(join(tmpdir(), "draft-paths-"));
  mkdirSync(join(root, "src/content/blog"), { recursive: true });
  mkdirSync(join(root, "src/content/use-cases"), { recursive: true });
  const write = (name, draft) => writeFileSync(join(root, "src/content", name), `---\nupdated: 2026-11-01\ndraft: ${draft}\n---\n`);
  assert.deepEqual(draftPaths(root), []); // an empty section has no index to hide
  write("blog/soon.md", true);
  write("blog/later.md", true);
  assert.deepEqual(draftPaths(root), ["/blog/later/", "/blog/soon/", "/blog/"]);
  assert.ok(draftUrls({ site: SITE, root }).has(`${SITE}/blog/`));
  write("use-cases/live.md", false);
  assert.ok(!draftPaths(root).includes("/use-cases/"));
  write("blog/now.md", false);
  assert.deepEqual(draftPaths(root), ["/blog/later/", "/blog/soon/"]);
  assert.ok(!draftUrls({ site: SITE, root }).has(`${SITE}/blog/`));
});

// ---- src/lib/content.ts, run as it is: Astro's collections and Vite's `import.meta` are stood in for
registerHooks({
  resolve: (specifier, context, next) => (specifier === "astro:content" ? { url: "stub:astro-content", shortCircuit: true } : next(specifier, context)),
  load(url, context, next) {
    if (url === "stub:astro-content") {
      return { format: "module", shortCircuit: true, source: "export const getCollection = async (name) => globalThis.testSite.collection(name);" };
    }
    if (!new URL(url).pathname.endsWith("/src/lib/content.ts")) return next(url, context);
    const source = readFileSync(new URL(url), "utf8")
      .replaceAll("import.meta.glob(", "globalThis.testSite.glob(")
      .replaceAll("import.meta.env.DEV", "false");
    return { format: "module-typescript", shortCircuit: true, source };
  },
});

let loads = 0;
/** Loads content.ts over these blog entries, fresh each time. As Astro does, each read hands out new entry objects. */
async function loadBlog(entries) {
  globalThis.testSite = {
    glob: (pattern) => (pattern.includes("/blog/") ? Object.fromEntries(entries.map((e) => [`../content/blog/${e.id}.md`, null])) : {}),
    collection: async () => entries.map((e) => ({ ...e })),
  };
  loads += 1;
  const content = await import(`../src/lib/content.ts?load=${loads}`);
  return content.loadSite();
}
const entry = (id, html, draft = false) => ({
  id,
  collection: "blog",
  filePath: `src/content/blog/${id}.md`,
  body: "x",
  rendered: { html },
  data: { draft, published: new Date("2026-11-01"), updated: new Date("2026-11-01"), related: [], h1: id, description: id },
});
const image = '<p><img __ASTRO_IMAGE_="{&#x22;src&#x22;:&#x22;./a.png&#x22;}"></p>';
const liveBlock = '<p>{{live:/blog/target/}}<a href="/blog/target/">Next</a>.{{/live}}</p>';

test("a live block with a local image fails at load, in a draft as in a live page", async () => {
  for (const draft of [true, false]) {
    await assert.rejects(
      loadBlog([entry("target", "<p>t</p>"), entry("both", liveBlock + image, draft)]),
      /src\/content\/blog\/both\.md: live blocks and local images in one page are not supported yet/,
    );
  }
});

test("`{{` with no live block is ordinary text, with a local image too: the page renders the usual way", async () => {
  for (const code of ['<p><code>style={{ color: "red" }}</code></p>', "<p><code>{{ count }}</code></p>", "<p>{{ count }}</p>"]) {
    for (const draft of [true, false]) {
      const page = entry("plain", code + image, draft);
      const site = await loadBlog([page]);
      assert.equal(site.liveHtml(page), null, code);
    }
  }
});

test("a live block is resolved for an entry object from another read, too", async () => {
  const page = entry("with-block", liveBlock);
  const site = await loadBlog([entry("target", "<p>t</p>", true), page]);
  assert.equal(site.liveHtml({ ...page }), "");
});

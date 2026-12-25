// The site's fixed pages: the texts search shows, the home page's FAQ, the docs list, and the changes made to rendered
// markdown (src/lib/html.mjs).
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { resolvePhoneGeometry } from "phone-sim-released";
import { externalLinks, headingLinks, pageHtml, scrollTables, splitLead } from "../src/lib/html.mjs";
import { HOME_DESCRIPTION, HOME_FAQ, HOME_TITLE } from "../src/lib/home.mjs";
import { answerHtml, article, faqPage } from "../src/lib/jsonld.mjs";
import { ASSET_VERSION, DOCS, OG_IMAGE, SECTIONS, SITE } from "../src/lib/site.mjs";

const file = (path) => new URL(path, import.meta.url);
/** The library as npm has it (`phone-sim-released` in package.json). */
const released = JSON.parse(readFileSync(file("../node_modules/phone-sim-released/package.json"), "utf8"));

test("titles fit in 60 characters, descriptions take 120 to 155, and none repeats", () => {
  const useCases = SECTIONS.find(({ dir }) => dir === "use-cases");
  const pages = [{ title: HOME_TITLE, description: HOME_DESCRIPTION }, { title: useCases.pageTitle, description: useCases.description }, ...DOCS];
  for (const { title, description } of pages) {
    assert.ok(title.length <= 60, `${title.length}: ${title}`);
    assert.ok(description.length >= 120 && description.length <= 155, `${description.length}: ${description}`);
  }
  assert.equal(new Set(pages.map(({ title }) => title)).size, pages.length);
  assert.equal(new Set(pages.map(({ description }) => description)).size, pages.length);
});

test("the home page has five questions with answers of 40 to 60 words, the same in the structured data", () => {
  assert.equal(HOME_FAQ.length, 5);
  for (const { q, a } of HOME_FAQ) {
    const words = a.split(/\s+/).length;
    assert.ok(words >= 40 && words <= 60, `${words} words: ${q}`);
  }
  assert.deepEqual(
    faqPage(HOME_FAQ).mainEntity.map((entry) => ({ q: entry.name, a: entry.acceptedAnswer.text })),
    HOME_FAQ.map(({ q, a }) => ({ q, a })),
  );
});

test("an answer leads to its guide after its first sentence, on the page only", () => {
  const [{ a, guide }, ...more] = HOME_FAQ.filter((entry) => entry.guide !== undefined);
  assert.equal(more.length, 0);
  assert.ok(DOCS.some(({ path, h1 }) => path === guide.href && h1 === guide.label), guide.href);
  const shown = answerHtml(a, guide);
  assert.match(shown, /^Yes, by placing an iframe inside the frame\. <a href="\/docs\/whole-site\/">Put a whole site in the phone<\/a> has the code\. The site in it /);
  assert.equal(shown.replace(/ <a .*?<\/a> has the code\./, ""), a);
  assert.equal(answerHtml(a), a);
});

test("the width that a page in the default phone gets is the library's", () => {
  const text = readFileSync(file("../src/content/use-cases/phone-preview-in-docs.md"), "utf8");
  const [, preset] = /<PhoneSim preset="([\w-]+)"[^>]*>\s*<iframe/.exec(text);
  const { screen, safeArea } = resolvePhoneGeometry(preset);
  assert.equal(Number(/(\d+) pixels in the default phone/.exec(text)[1]), screen.width - safeArea.left - safeArea.right);
});

test("the docs are nine pages, and each points to a use case that exists", () => {
  assert.deepEqual(DOCS.map(({ path }) => path), ["/docs/", "/docs/frameworks/", "/docs/phones/", "/docs/mouse-swipe/", "/docs/mouse-as-finger/", "/docs/whole-site/", "/docs/keyboard/", "/docs/3d/", "/docs/controls/"]);
  for (const { path, useCase } of DOCS) assert.ok(existsSync(file(`../src/content${useCase.slice(0, -1)}.md`)), `${path} -> ${useCase}`);
});

test("the frameworks page has its five sections as headings, and the install page every entry point", () => {
  const headings = [...readFileSync(file("../src/docs/frameworks.md"), "utf8").matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  assert.deepEqual(headings, ["HTML", "React", "Vue", "Svelte", "Astro"]);
  const install = readFileSync(file("../src/docs/install.md"), "utf8");
  for (const subpath of Object.keys(released.exports)) assert.ok(install.includes(`| \`${released.name}${subpath.slice(1)}\` |`), subpath);
});

test("the pages speak of what one gets from npm: no import that isn't released, and a release that is no older than it must be", () => {
  const texts = ["docs", "content"].flatMap((folder) => readdirSync(file(`../src/${folder}`), { recursive: true }).filter((name) => name.endsWith(".md")).map((name) => [name, readFileSync(file(`../src/${folder}/${name}`), "utf8")]));
  assert.ok(texts.length >= 8);
  for (const [name, text] of texts) {
    for (const [, subpath] of text.matchAll(/@n-uf\/phone-sim((?:\/[\w.-]+)*)/g)) assert.ok(`.${subpath}` in released.exports, `${name}: ${subpath}`);
  }
  // The sizes are measured from this release too (src/lib/sizes.mjs). It can be behind the library here, never ahead.
  const [ours, theirs] = [JSON.parse(readFileSync(file("../../../packages/phone-sim/package.json"), "utf8")), released].map(({ version }) => version.split(".").map(Number));
  assert.ok(theirs.every(Number.isInteger));
  assert.ok(ours[0] * 1e6 + ours[1] * 1e4 + ours[2] >= theirs[0] * 1e6 + theirs[1] * 1e4 + theirs[2]);
});

test("the icons and the share image are built files with one version", () => {
  assert.equal(OG_IMAGE, `${SITE}/og.png${ASSET_VERSION}`);
  assert.equal(article({ path: "/x/", headline: "h", description: "d", published: new Date(0), updated: new Date(0) }).image, OG_IMAGE);
  for (const [name, size] of [["favicon-48.png", 48], ["favicon-96.png", 96], ["favicon-192.png", 192], ["apple-touch-icon.png", 180]]) {
    const png = readFileSync(file(`../public/${name}`));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [size, size], name);
  }
  const ico = readFileSync(file("../public/favicon.ico"));
  assert.deepEqual([ico.readUInt16LE(2), ico.readUInt16LE(4)], [1, 3]);
  assert.deepEqual([ico[6], ico[22], ico[38]], [16, 32, 48]);
  assert.match(readFileSync(file("../public/favicon.svg"), "utf8"), /^<svg /);
});

test("a share picture has the size that the pages say, and each that an article names is there", () => {
  const texts = ["blog", "use-cases"].flatMap((dir) => readdirSync(file(`../src/content/${dir}`)).filter((name) => name.endsWith(".md")).map((name) => readFileSync(file(`../src/content/${dir}/${name}`), "utf8")));
  const named = texts.flatMap((text) => text.match(/^image: (\S+)$/m)?.[1] ?? []);
  assert.ok(named.includes("/og-foldable-phone.png"));
  for (const path of ["/og.png", ...named]) {
    const png = readFileSync(file(`../public${path}`));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], path);
    assert.ok(png.length < 300_000, `${path}: ${png.length}`); // some previews leave out larger ones
  }
});

test("links to other hosts open in a new tab, this site's do not", () => {
  const out = externalLinks(`<a href="https://x.test/a?b=1&amp;c=2">x</a><a href="/docs/">d</a><a href="${SITE}/docs/">d</a><a href="https://y.test/" target="_top">y</a>`, SITE);
  assert.equal(
    out,
    `<a href="https://x.test/a?b=1&amp;c=2" target="_blank" rel="noopener">x</a><a href="/docs/">d</a><a href="${SITE}/docs/">d</a><a href="https://y.test/" target="_top">y</a>`,
  );
});

test("headings link to themselves, tables get a scroll box, and the first paragraph comes apart", () => {
  assert.equal(headingLinks('<h2 id="vue">Vue</h2>'), '<h2 id="vue"><a href="#vue">Vue</a></h2>');
  assert.equal(headingLinks('<h2 id="a"><a href="/x/">A</a></h2>'), '<h2 id="a"><a href="/x/">A</a></h2>');
  assert.equal(scrollTables("<table><tr></tr></table>"), '<div class="table-wrap" tabindex="0" role="region" aria-label="Table"><table><tr></tr></table></div>');
  assert.deepEqual(splitLead("<p>One</p>\n<p>Two</p>"), ["<p>One</p>", "\n<p>Two</p>"]);
  assert.deepEqual(splitLead("<h2>One</h2><p>Two</p>"), ["", "<h2>One</h2><p>Two</p>"]);
  assert.equal(pageHtml("<p>plain</p>", SITE), "<p>plain</p>");
});

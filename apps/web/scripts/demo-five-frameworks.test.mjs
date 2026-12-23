// The five-renderer demo (src/components/demos/five-frameworks): its snippets against README.md and the package's
// exports, its helpers, the live demos' imports, and the Astro config that builds them. Text and data only, no build.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import config from "../astro.config.mjs";
import { lightDomReport, nextTabIndex } from "../src/components/demos/five-frameworks/helpers.mjs";
import { RENDERERS, STYLES_IMPORT } from "../src/components/demos/five-frameworks/renderers.mjs";
import { SCREEN } from "../src/components/demos/five-frameworks/screen.mjs";
import { SITE } from "../src/lib/site.mjs";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (...path) => readFileSync(join(app, ...path), "utf8");
const demo = (name) => read("src/components/demos/five-frameworks", name);
const readme = read("../..", "README.md");
const library = JSON.parse(read("../..", "packages/phone-sim/package.json"));

const HEADINGS = { html: "Custom element", react: "React", vue: "Vue", svelte: "Svelte", astro: "Astro" };

/** The first fenced block under `### <heading>` in the README. */
function readmeBlock(heading) {
  const section = readme.split(/^### /m).find((part) => part.startsWith(`${heading}\n`) || part.startsWith(`${heading} (`));
  assert.ok(section, `README: "### ${heading}"`);
  const block = section.match(/^```[a-z]*\n([\s\S]*?)^```$/m)?.[1];
  assert.ok(block, `README: a code block under "### ${heading}"`);
  return block;
}

const lines = (text) => text.split("\n").map((line) => line.trim());
const imports = (text) => lines(text).filter((line) => line.startsWith("import "));
/** The attribute names on the frame's opening tag, over one line or several. */
function frameAttributes(snippet) {
  // element values such as `header={<nav>…</nav>}` hold their own tags: empty them before looking for the tag's end
  const tag = snippet.replace(/=\{<[^}]*>\}/g, "={}").match(/<(?:PhoneSim|phone-sim)\b([^>]*)>/);
  assert.ok(tag, "a frame tag");
  return [...tag[1].matchAll(/(?:^|\s):?\{?([a-zA-Z][\w-]*)/g)].map((match) => match[1]);
}
const props = [...readme.split(/^## Props$/m)[1].split(/^## /m)[0].matchAll(/^\| `([a-zA-Z]+)` \|/gm)].map((m) => m[1]);

test("one tab per renderer, in the README's order of the package's promise", () => {
  assert.deepEqual(
    RENDERERS.map((renderer) => renderer.id),
    ["html", "react", "vue", "svelte", "astro"],
  );
});

test("every import badge is a subpath the package exports", () => {
  for (const renderer of RENDERERS) {
    const subpath = renderer.importPath.replace(library.name, ".");
    assert.ok(library.exports[subpath], `${renderer.importPath} is exported`);
    assert.ok(renderer.snippet.includes(`"${renderer.importPath}"`), `${renderer.id}: the snippet imports its badge`);
  }
});

test("each snippet imports and places its header as the README does", () => {
  for (const renderer of RENDERERS) {
    const block = readmeBlock(HEADINGS[renderer.id]);
    assert.deepEqual(imports(renderer.snippet), imports(block), `${renderer.id}: imports`);
    const header = (text) => (renderer.id === "react" ? text.match(/header=\{.*?<\/nav>\}/)?.[0] : lines(text).find((line) => line.includes("<nav")));
    assert.ok(header(block), `${renderer.id}: README header`);
    assert.equal(header(renderer.snippet), header(block), `${renderer.id}: header`);
  }
  assert.ok(lines(readme).includes(STYLES_IMPORT), "the stylesheet import");
});

test("the frame tags use only props the README names", () => {
  assert.ok(props.includes("preset") && props.includes("active"), "the props table was read");
  for (const renderer of RENDERERS) {
    const used = frameAttributes(renderer.snippet);
    assert.ok(used.includes("preset"), `${renderer.id}: preset`);
    for (const name of used) assert.ok(props.includes(name), `${renderer.id}: ${name} is a prop`);
  }
});

test("each live demo imports what its badge says", () => {
  const files = { html: "HtmlPhoneDemo.astro", react: "ReactPhoneDemo.tsx", vue: "VuePhoneDemo.vue", svelte: "SveltePhoneDemo.svelte", astro: "AstroPhoneDemo.astro" };
  for (const renderer of RENDERERS) {
    const source = demo(files[renderer.id]);
    assert.ok(source.includes(`"${renderer.importPath}"`), `${renderer.id}: imports ${renderer.importPath}`);
    assert.match(source, /preset="iphone"/, `${renderer.id}: the same phone`);
    assert.ok(source.includes('"@n-uf/phone-sim/styles.css"'), `${renderer.id}: stands alone with its styles`);
  }
});

test("the static Astro demo adds no script and no island", () => {
  const source = demo("AstroPhoneDemo.astro");
  assert.match(source, /<PhoneSim preset="iphone" interactive=\{false\}/);
  assert.doesNotMatch(source, /<script|client:(load|idle|visible|media|only)/);
});

test("the three framework islands hydrate when seen", () => {
  const source = demo("FiveFrameworksDemo.astro");
  for (const name of ["ReactPhoneDemo", "VuePhoneDemo", "SveltePhoneDemo"]) assert.ok(source.includes(`<${name} client:visible />`), name);
});

test("the Astro config has the three integrations and keeps the site's settings", () => {
  const names = config.integrations.map((integration) => integration.name);
  assert.deepEqual(names, ["@astrojs/react", "@astrojs/vue", "@astrojs/svelte", "@astrojs/sitemap"]);
  assert.equal(config.site, SITE);
  assert.equal(config.trailingSlash, "always");
  assert.deepEqual(config.build, { inlineStylesheets: "always" });
  assert.deepEqual(config.devToolbar, { enabled: false });
  assert.match(
    read("astro.config.mjs"),
    /sitemap\(\{ filter: \(page\) => !drafts\.has\(page\) && !page\.startsWith\(`\$\{SITE\}\/examples\/`\), serialize: lastmodSerialize\(lastmod\) \}\)/,
  );
});

test("the site runs the frameworks at the versions the package is checked with", () => {
  const { dependencies } = JSON.parse(read("package.json"));
  for (const name of ["@types/react", "@types/react-dom", "react", "react-dom", "svelte", "vue"]) {
    assert.equal(dependencies[name], library.devDependencies[name], name);
  }
});

test("arrow, Home and End move between tabs, other keys do not", () => {
  assert.equal(nextTabIndex("ArrowRight", 0, 5), 1);
  assert.equal(nextTabIndex("ArrowRight", 4, 5), 0);
  assert.equal(nextTabIndex("ArrowLeft", 0, 5), 4);
  assert.equal(nextTabIndex("Home", 3, 5), 0);
  assert.equal(nextTabIndex("End", 1, 5), 4);
  assert.equal(nextTabIndex("Enter", 1, 5), null);
  assert.equal(nextTabIndex("Tab", 1, 5), null);
});

test("the light DOM report names what querySelector found", () => {
  const frame = (found, shadowRoot = null) => ({ querySelector: (selector) => (selector === "[data-demo-probe]" ? found : null), shadowRoot });
  assert.deepEqual(lightDomReport(frame({ tagName: "LI" })), { found: true, text: "querySelector found <li data-demo-probe>. shadowRoot: null" });
  assert.deepEqual(lightDomReport(frame(null)), { found: false, text: "querySelector found nothing. shadowRoot: null" });
  assert.match(lightDomReport(frame(null, {})).text, /shadowRoot: present/);
});

test("the shared screen has something to show", () => {
  assert.ok(SCREEN.title && SCREEN.action && SCREEN.rows.length > 0);
});

test("server-rendered phone-sim frames are never hidden by the undefined-element reveal", () => {
  const css = demo("demo.css");
  assert.match(css, /\.ff-stage > phone-sim:not\(:defined\):not\(\[data-phone-sim\]\)/);
  assert.doesNotMatch(css, /\.ff-stage > phone-sim:not\(:defined\)\s*\{/);
});

// The frameworks page's demo (src/components/demos/five-frameworks): its code against README.md and the package's exports, what
// each app is made with, and the Astro config that builds them. Text and data only, no build; the page itself is in
// ./stage-spec.mjs, part `apps`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import config from "../astro.config.mjs";
import { APPS } from "../src/components/demos/five-frameworks/app.mjs";
import { RENDERERS } from "../src/components/demos/five-frameworks/renderers.mjs";
import { SITE } from "../src/lib/site.mjs";
import startChosen from "../src/lib/start-chosen.mjs";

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

test("one word per framework, in the README's order of the package's promise, and an app for each", () => {
  assert.deepEqual(
    RENDERERS.map((renderer) => renderer.id),
    ["html", "react", "vue", "svelte", "astro"],
  );
  assert.deepEqual(
    RENDERERS.map(({ id }) => APPS[id].name),
    RENDERERS.map(({ label }) => label),
  );
});

/** The entry of the package a snippet imports. */
const entryOf = ({ snippet }) => snippet.match(/"(@n-uf\/phone-sim\/[^"]+)"/)[1];

test("every snippet imports a subpath the package exports", () => {
  for (const renderer of RENDERERS) assert.ok(library.exports[entryOf(renderer).replace(library.name, ".")], `${entryOf(renderer)} is exported`);
});

test("each snippet imports and places its header as the README does", () => {
  for (const renderer of RENDERERS) {
    const block = readmeBlock(HEADINGS[renderer.id]);
    assert.deepEqual(imports(renderer.snippet), imports(block), `${renderer.id}: imports`);
    const header = (text) => (renderer.id === "react" ? text.match(/header=\{.*?<\/nav>\}/)?.[0] : lines(text).find((line) => line.includes("<nav")));
    assert.ok(header(block), `${renderer.id}: README header`);
    assert.equal(header(renderer.snippet), header(block), `${renderer.id}: header`);
  }
});

test("the frame tags use only props the README names", () => {
  assert.ok(props.includes("preset") && props.includes("active"), "the props table was read");
  for (const renderer of RENDERERS) {
    const used = frameAttributes(renderer.snippet);
    assert.ok(used.includes("preset"), `${renderer.id}: preset`);
    for (const name of used) assert.ok(props.includes(name), `${renderer.id}: ${name} is a prop`);
  }
});

test("each app runs in what its code says", () => {
  const files = { react: "ReactPhone.tsx", vue: "VuePhone.vue", svelte: "SveltePhone.svelte", astro: "AstroPhone.astro" };
  for (const renderer of RENDERERS) if (renderer.id !== "html") assert.ok(demo(files[renderer.id]).includes(`"${entryOf(renderer)}"`), `${renderer.id}: imports ${entryOf(renderer)}`);
  // The element is defined by the phone's own script; without a frame none is needed.
  assert.ok(read("src/components/demos/phone/demo-phone.ts").includes(`"${entryOf(RENDERERS[0])}"`));
});

test("Astro's app has no script and no island", () => {
  const source = demo("AstroPhone.astro");
  assert.match(source, /<PhoneSim [^>]*interactive=\{false\}/);
  assert.doesNotMatch(source, /<script|client:(load|idle|visible|media|only)/);
});

test("a framework loads once it is chosen", () => {
  const source = demo("FiveFrameworksDemo.astro");
  for (const name of ["ReactPhone", "VuePhone", "SveltePhone"]) assert.match(source, new RegExp(`data-starts hidden><${name} client:chosen />`), name);
});

test("an island that waits to be chosen starts once, and is asked for again if it didn't come", async () => {
  const around = Object.assign(new EventTarget(), { dataset: { starts: "" } });
  const islandOf = () => {
    const files = { "component-url": "/VuePhone.js", "renderer-url": "/client.js" };
    return Object.assign(new EventTarget(), { closest: () => around, getAttribute: (name) => files[name], setAttribute: (name, value) => void (files[name] = value), files });
  };
  const island = islandOf();
  const pause = () => new Promise((next) => setTimeout(next));
  let [asked, started, comes] = [0, 0, false];
  // As Astro's own does: a script that didn't come is no failure of `load`, but an event of the island.
  const load = async () => {
    asked += 1;
    if (comes) return async () => void (started += 1);
    island.dispatchEvent(new Event("astro:hydration-error"));
    return () => {};
  };
  startChosen(load, {}, island);
  await pause();
  assert.deepEqual([asked, started], [0, 0], "nobody has chosen it");
  const choose = async () => {
    around.dataset.starts = "now";
    around.dispatchEvent(new Event("starts"));
    await pause();
  };
  await choose();
  assert.deepEqual([asked, started, ...Object.values(island.files)], [1, 0, "/VuePhone.js?again=1", "/client.js?again=1"]);
  await choose();
  assert.deepEqual([asked, island.files["component-url"]], [2, "/VuePhone.js?again=2"]);
  comes = true;
  await choose();
  await choose();
  assert.deepEqual([asked, started], [3, 1]);
  // One that comes to listen only after it was chosen.
  startChosen(load, {}, islandOf());
  await pause();
  assert.deepEqual([asked, started], [4, 2]);
});

test("an island has one try at a time, and a try that throws is no last one", async (t) => {
  const said = t.mock.method(console, "error", () => {});
  const around = Object.assign(new EventTarget(), { dataset: { starts: "" } });
  const files = { "component-url": "/HtmlPhone.js" }; // it needs no framework's file
  const island = Object.assign(new EventTarget(), { closest: () => around, getAttribute: (name) => files[name] ?? null, setAttribute: (name, value) => void (files[name] = value) });
  const pause = () => new Promise((next) => setTimeout(next, 5));
  const choose = () => around.dispatchEvent(new Event("starts"));
  const tries = [];
  startChosen(() => new Promise((come, fail) => tries.push({ come, fail })), {}, island);
  choose();
  // The word that it is lost comes while the try still runs: picked again now, there is no second one beside it.
  island.dispatchEvent(new Event("astro:hydration-error"));
  choose();
  choose();
  await pause();
  assert.equal(tries.length, 1);
  tries[0].come(() => {});
  await pause();
  choose();
  assert.deepEqual([tries.length, files], [2, { "component-url": "/HtmlPhone.js?again=1" }], "and no file is made up that it doesn't have");
  tries[1].fail(new Error("load"));
  await pause();
  choose();
  assert.equal(tries.length, 3);
  tries[2].come(() => Promise.reject(new Error("hydrate")));
  await pause();
  choose();
  assert.equal(tries.length, 4);
  let started = 0;
  tries[3].come(async () => void (started += 1));
  await pause();
  choose();
  await pause();
  assert.deepEqual([tries.length, started, said.mock.callCount()], [4, 1, 2]);
});

test("the Astro config has its integrations and keeps the site's settings", () => {
  const names = config.integrations.map((integration) => integration.name);
  assert.deepEqual(names, ["@astrojs/react", "@astrojs/vue", "@astrojs/svelte", "client-chosen", "@astrojs/sitemap"]);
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

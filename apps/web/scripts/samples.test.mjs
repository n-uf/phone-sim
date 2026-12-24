// The code on the docs pages does what it says with the library that one gets from npm: it builds, and the pages one can
// follow from top to bottom use only what is there, in the way it is meant. ./stage-spec.mjs runs them, part `samples`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PAGES, WALKS, build, inOneModule, samplesOf, typeFaults } from "./samples.mjs";

/** Right in JavaScript, and only the release's types don't know it yet. One that is fixed there has to go here. */
const KNOWN = [/phone3d\.set\(\{ weight \}\).*Type 'string' is not assignable/, /"phone-sim-keyboard".*Property 'detail' does not exist on type 'Event'/];

test("every piece of JavaScript on the pages builds with the release", async () => {
  const pieces = PAGES.flatMap((page) => samplesOf(page).map((sample, i) => ({ ...sample, name: `${page.replaceAll(/\W/g, "-")}-${i}` }))).filter(({ lang }) => /^(js|ts|jsx|tsx)$/.test(lang));
  assert.ok(pieces.length >= 25, String(pieces.length));
  const warnings = await build(Object.fromEntries(pieces.map(({ name, code }) => [name, code])));
  // React's entry says "use client", for frameworks that ask; a bundler always mentions that.
  assert.deepEqual(warnings.filter((warning) => !warning.includes('"use client"')), []);
});

test("the pages of the library's parts can be followed from top to bottom, with the release and its types", async () => {
  const modules = Object.fromEntries(WALKS.map(({ name, code }) => [name, code]));
  assert.deepEqual(await build(modules), []);
  const faults = await typeFaults(modules);
  assert.deepEqual(faults.filter((fault) => !KNOWN.some((known) => known.test(fault))), []);
  for (const known of KNOWN) assert.ok(faults.some((fault) => known.test(fault)), `${known} is no fault any more`);
  for (const { name, html } of WALKS) assert.match(html, /<phone-sim /, name);
});

test("a name that isn't released, an option that isn't there and a name nobody has given are noticed", async () => {
  await assert.rejects(build({ wrong: 'import { nothing } from "@n-uf/phone-sim/3d";\nnothing();\n' }), /nothing/);
  await assert.rejects(build({ wrong: 'import "@n-uf/phone-sim/nowhere";\n' }));
  const faults = await typeFaults({ wrong: 'import { attachPhone3D } from "@n-uf/phone-sim/3d";\nattachPhone3D(document.body, { torches: 1 });\nphone.set({});\n' });
  assert.equal(faults.length, 2, faults.join("\n"));
  assert.match(faults.join(), /torches.*phone/s);
});

test("a page's pieces become one module: each import once, and a name made again in a block of its own", () => {
  const code = inOneModule(['import { a } from "x";\n\nconst one = a();\n', 'import {\n  a,\n  b,\n} from "x";\nimport "y.css";\n\nb(one);\n', "const one = 2;\n"]);
  assert.equal(code.match(/from "x"/g).length, 1);
  assert.match(code, /import \{ a, b \} from "x";\nimport "y.css";/);
  assert.match(code, /\{\nconst one = 2;\n\}/);
});

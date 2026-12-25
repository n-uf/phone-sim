// Which check sets a change needs: the table in ../README.md, the sets of nuf.yaml and the parts of stage-spec.mjs fit together.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CORE, PIECES, matcher, needs, rowsOf, setsOf, usual } from "./sets.mjs";

const spec = readFileSync(new URL("./stage-spec.mjs", import.meta.url), "utf8");
const [rows, sets] = [rowsOf(), setsOf()];
/** Every part that the check has, in pieces; two of them have no set on purpose. */
const PARTS = spec.match(/list\("PARTS", "([\w,-]+)"\)/)[1].split(",").flatMap((part) => (part in PIECES ? Array.from({ length: PIECES[part] }, (_, i) => `${part}-${i + 1}`) : part));
const WITHOUT = ["pictures", "load"];

test("each set runs parts that are there, and each part has a set", () => {
  assert.deepEqual(JSON.parse(spec.match(/^const PIECES = (\{.*\});$/m)[1].replace(/(\w+):/g, '"$1":')), PIECES);
  const run = sets.flatMap(({ parts }) => parts);
  assert.deepEqual(run.filter((part) => !PARTS.includes(part)), []);
  assert.deepEqual(PARTS.filter((part) => !run.includes(part)), WITHOUT);
});

test("no two sets of an engine run the same share of a part", () => {
  const settings = readFileSync(new URL("../../../nuf.yaml", import.meta.url), "utf8");
  const run = [...settings.matchAll(/(?:SHARE=(\S+) )?PACE=\d .*?ENGINES=(\w+) PARTS=([\w,-]+)/g)].flatMap(([, share = "", engine, parts]) => parts.split(",").map((part) => `${engine} ${part} ${share}`));
  assert.equal(run.length > 40, true);
  assert.deepEqual(run.filter((one, i) => run.indexOf(one) !== i), []);
});

test("the table names parts that are there, and says why", () => {
  assert.ok(rows.length >= 10);
  for (const { files, parts, why } of rows) {
    assert.ok(files.length > 0 && why.length > 0);
    for (const part of parts ?? []) assert.ok(PARTS.includes(part), part);
  }
});

test("a pattern stays in its folder unless it says otherwise", () => {
  assert.ok(matcher("a/*.txt.ts").test("a/llms.txt.ts"));
  assert.ok(!matcher("a/*.txt.ts").test("a/b/llms.txt.ts"));
  assert.ok(!matcher("a/*.txt.ts").test("a/llms-txt.ts"));
  assert.ok(matcher("a/{b,c}/**").test("a/c/d/e.ts"));
  assert.ok(!matcher("a/{b,c}/**").test("a/d/e.ts"));
  assert.ok(!matcher("*.md").test("apps/web/src/docs/3d.md"));
});

test("a text needs the pages that show it, and a test none", () => {
  const text = needs(["apps/web/src/docs/keyboard.md"]);
  assert.deepEqual(text.everything, []);
  assert.deepEqual(text.sets.filter((name) => name.includes("firefox")), ["site-firefox-home", "site-firefox-routes", "site-firefox-docs-1", "site-firefox-docs-2", "site-firefox-docs-3", "site-firefox-tools-1"]);
  assert.ok(text.sets.length < sets.length / 2, String(text.sets.length));
  assert.deepEqual(needs(["apps/web/scripts/light.test.mjs", "README.md", "playground/src/main.ts"]).sets, []);
});

test("any set can notice a change of the stage, of the library and of a file that nobody has thought of", () => {
  for (const file of ["apps/web/src/stage/stage.ts", "packages/phone-sim/src/3d/attach.ts", "apps/web/src/something/new.ts"]) assert.equal(needs(["README.md", file]).sets.length, sets.length, file);
});

test("a usual change runs six sets at most, and a test or a text for people none", () => {
  const six = ["site-chromium-home", "site-chromium-pocket", "site-firefox-home", "site-firefox-pocket", "site-webkit-home", "site-webkit-pocket"];
  for (const file of ["apps/web/src/stage/stage.ts", "packages/phone-sim/src/3d/attach.ts", "apps/web/src/pages/index.astro", "apps/web/src/lib/home.mjs"]) assert.deepEqual(usual(needs([file])).sort(), six, file);
  for (const { files, parts } of rows) {
    if (!parts?.length) continue;
    const some = usual({ sets: sets.filter((set) => set.parts.some((part) => parts.includes(part))).map(({ name }) => name), everything: [] });
    assert.ok(some.length > 0 && some.length <= 6, `${files}: ${some}`);
    // Where a row has too many parts, the core takes their place, and none of what the change is about would be tried.
    if (!CORE.every((part) => parts.includes(part))) assert.ok(some.every((name) => name.startsWith("site-chromium-")), `${files} has too many parts: ${some}`);
  }
  assert.deepEqual(usual(needs(["apps/web/src/docs/3d.md", "apps/web/src/content/a.md", "apps/web/src/components/demos/phone/boot.ts"])).sort(), six);
  assert.deepEqual(usual(needs(["README.md", "apps/web/scripts/light.test.mjs", "nuf.yaml"])), []);
});

test("a changed check is left to a person, and what Chromium can't do there is said", () => {
  const { sets: none, byHand } = needs(["apps/web/scripts/stage-spec.mjs"]);
  assert.deepEqual([none, byHand], [[], ["apps/web/scripts/stage-spec.mjs"]]);
  assert.deepEqual(needs(["apps/web/src/pages/index.astro"]).card, ["room", "contrast"]);
  assert.deepEqual(needs(["apps/web/src/docs/3d.md"]).card, []);
});

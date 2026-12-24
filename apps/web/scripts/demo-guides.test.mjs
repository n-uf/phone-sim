// The demos of the pages about the library's parts: what their lines of code say. The pages themselves are in
// ./stage-spec.mjs, parts `guides` and `tools`, and their code is run there too, part `samples`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { posturesFor } from "@n-uf/phone-sim/controls";
import { PIECES, plain } from "../src/components/demos/controls/pieces.mjs";
import { FLASHES, POSES, START, setSnippet } from "../src/components/demos/flash/logic.mjs";
import { FIELDS, fieldSnippet, keyboardSnippet } from "../src/components/demos/keyboard/fields.mjs";
import { PLACES, htmlSnippet } from "../src/components/demos/whole-site/logic.mjs";
import { STAGE } from "../src/lib/home.mjs";

test("the code of a control fits beside the phone, and its words are the demo's", () => {
  // 560 px of text have room for 66 letters of code.
  for (const { id, snippet } of PIECES) for (const line of snippet.split("\n")) assert.ok(line.length <= 66, `${id}: ${line}`);
  const text = readFileSync(new URL("../src/docs/controls.md", import.meta.url), "utf8");
  for (const { id } of posturesFor("iphone-18-pro", "3d")) assert.ok(text.includes(`${id}: "${STAGE.postures.words[id]}"`), id);
  // All stand in one place, as high as the longest: a much longer one would leave the others alone in a large room.
  const lines = PIECES.map(({ snippet }) => snippet.split("\n").length);
  assert.ok(Math.max(...lines) <= 14, lines.join());
});

test("an angle is said as one says it", () => {
  assert.deepEqual([0, -0.2, 190, -190, 360, 540, -32.4].map(plain), [0, 0, -170, 170, 0, -180, -32]);
});

test("a field's line of code is its markup", () => {
  assert.deepEqual(FIELDS.map(fieldSnippet), [
    '<input name="name" type="text" enterkeyhint="next">',
    '<input name="email" type="email" enterkeyhint="next">',
    '<input name="seats" inputmode="numeric" enterkeyhint="next">',
    '<textarea name="note" rows="2"></textarea>',
  ]);
  assert.equal(keyboardSnippet(true), "attachKeyboard(phone).watch(form);");
  assert.equal(keyboardSnippet(false), 'attachKeyboard(phone, { push: "none" }).watch(form);');
});

test("what the framed page has from the phone, as markup", () => {
  const style = { "--phone-sim-safe-top": " 62px", "--phone-sim-safe-bottom": "34px" };
  const html = { getAttribute: () => "portrait", style: { getPropertyValue: (name) => style[name] ?? "" } };
  assert.equal(htmlSnippet(html), '<html\n  data-phone-sim-orientation="portrait"\n  style="--phone-sim-safe-top: 62px;\n         --phone-sim-safe-right: 0px;\n         --phone-sim-safe-bottom: 34px;\n         --phone-sim-safe-left: 0px"\n>');
  assert.equal(PLACES.filter(({ address }) => address.startsWith("/")).length, 2);
});

test("the flash's line of code is a call that the phone takes", () => {
  assert.equal(setSnippet(START), 'phone3d.set({ pose: "angle", torch: 0 });');
  assert.ok(POSES.some(([pose]) => pose === START.pose) && FLASHES.some(([torch]) => torch === START.torch));
  for (const [torch] of FLASHES) assert.ok(Number(torch) >= 0 && Number(torch) <= 1);
});

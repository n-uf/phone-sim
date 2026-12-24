// The phones page's demo: its choices and the line of markup. The phone itself is in ./stage-spec.mjs, parts `docs` and `apps`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEVICE_PRESETS, DEVICE_PRESET_IDS } from "@n-uf/phone-sim";
import { posturesFor } from "@n-uf/phone-sim/controls";
import { CONTROLS, DEFAULT_STATE, FOLDABLE, FOLDS, PRESET_NAMES, THEMES, THEME_VAR_NAMES, defaultChoice, elementSnippet, heldAs, homeIndicatorValue, readState } from "../src/components/demos/phones/logic.mjs";

test("every phone of the library can be chosen, by a name of its own", () => {
  const [phones] = CONTROLS;
  assert.deepEqual(phones.choices.map(([id]) => id), [...DEVICE_PRESET_IDS]);
  assert.deepEqual(Object.keys(PRESET_NAMES).sort(), [...DEVICE_PRESET_IDS].sort());
  assert.equal(new Set(Object.values(PRESET_NAMES)).size, DEVICE_PRESET_IDS.length);
});

test("the foldable is held in the library's own ways, and its markup says the fold", () => {
  assert.deepEqual(DEVICE_PRESET_IDS.filter((id) => DEVICE_PRESETS[id].body?.cover !== undefined), [FOLDABLE]);
  const ways = posturesFor(FOLDABLE, "3d");
  for (const [id, { fold, orientation }] of Object.entries(FOLDS)) {
    const way = ways.find((one) => one.id === id);
    assert.deepEqual([fold, orientation], [way.fold, way.orientation], id);
  }
  const markup = (folded, preset = FOLDABLE) => elementSnippet({ ...DEFAULT_STATE, preset, folded }, "silver");
  assert.equal(markup("open"), '<phone-sim preset="iphone-duo" finish="silver">…</phone-sim>');
  assert.match(markup("upright"), / orientation="landscape">/);
  assert.match(markup("half"), / fold="122">/);
  assert.match(markup("closed"), / fold="0">/);
  // Another phone minds neither.
  assert.deepEqual(heldAs({ ...DEFAULT_STATE, folded: "closed" }), { orientation: "portrait", fold: 180 });
  assert.doesNotMatch(markup("closed", "android"), /fold=/);
});

test("what isn't a choice falls back to the default", () => {
  assert.deepEqual(readState(() => null), DEFAULT_STATE);
  assert.deepEqual(readState(() => "nonsense"), DEFAULT_STATE);
  for (const { name, choices } of CONTROLS) assert.ok(choices.some(([value]) => value === defaultChoice(name)), name);
  assert.deepEqual(["preset", "on", "off"].map(homeIndicatorValue), [null, "true", "false"]);
  for (const theme of Object.values(THEMES)) for (const name of Object.keys(theme.vars)) assert.ok(THEME_VAR_NAMES.includes(name), name);
});

test("the markup says only what differs from the element's own defaults", () => {
  assert.equal(elementSnippet(DEFAULT_STATE, "burgundy"), '<phone-sim preset="iphone-18-pro" finish="burgundy">…</phone-sim>');
  const chosen = { preset: "android", orientation: "landscape", statusBar: "off", homeIndicator: "on", theme: "sand", active: "off" };
  const snippet = elementSnippet(readState((name) => chosen[name]), "sage");
  for (const part of ['preset="android"', 'finish="sage"', 'orientation="landscape"', 'status-bar="false"', 'home-indicator="true"', 'active="false"', "--phone-sim-bg: #f6efe2"]) assert.ok(snippet.includes(part), `${part} in ${snippet}`);
});

// The mouse swipe and preset playground demos: their pure helpers, and a real Astro build of a throwaway page that
// mounts both (in a temporary folder under .astro, never in src/pages). Needs the library built (`pnpm build`).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "astro";
import { scanText } from "../../../scripts/public-words.mjs";
import {
  CONTROLS,
  DEFAULT_PLAYGROUND_STATE,
  MIN_COMMIT_PX,
  MOUSE_COMMIT_FRACTION,
  PAGE_COUNT,
  PRESET_IDS,
  THEMES,
  THEME_VAR_NAMES,
  clampPage,
  defaultChoice,
  describeCancel,
  describeCommit,
  describePress,
  describeUnmoved,
  elementSnippet,
  homeIndicatorValue,
  pageLabel,
  pagerConfig,
  pressKind,
  readPlaygroundState,
} from "../src/components/demos/mouse-swipe/logic.mjs";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const demos = join(web, "src/components/demos/mouse-swipe");

test("pages clamp and label", () => {
  assert.equal(PAGE_COUNT, 3);
  assert.deepEqual([-1, 0, 2, 3, Number.NaN].map((page) => clampPage(page)), [0, 0, 2, 2, 0]);
  assert.equal(pageLabel(0), "1 / 3");
  assert.equal(pageLabel(9), "3 / 3");
});

test("a mouse commits past the frame's own limit, a finger keeps the pager's default", () => {
  assert.equal(MIN_COMMIT_PX, 24);
  assert.deepEqual(pagerConfig(true), { commitFraction: MOUSE_COMMIT_FRACTION });
  assert.deepEqual(pagerConfig(false), {});
  // On the widest page the demo draws (the preset's screen), the frame's limit is the one that decides.
  assert.ok(MOUSE_COMMIT_FRACTION * 390 < MIN_COMMIT_PX);
});

test("a press is named after what it went down on", () => {
  const on = (...matches) => ({ closest: (selector) => selector.split(",").some((part) => matches.includes(part.trim())) || null });
  const kind = (target, codeKept = false) => pressKind(target, { codeKept });
  assert.equal(kind(on("input")), "field");
  assert.equal(kind(on("[data-swipe-keep]")), "keep");
  assert.equal(kind(on("[data-demo-chips]")), "scroller");
  assert.equal(kind(on("pre")), "code");
  assert.equal(kind(on("code")), "plain");
  assert.equal(kind(on("code"), true), "code");
  assert.equal(kind(on("[data-demo-tap]")), "button");
  assert.equal(kind(on()), "plain");
  assert.equal(kind(null), "plain");
});

test("the readout says what happened", () => {
  const press = (kind, extra = {}) => describePress({ kind, selected: 0, moved: false, taps: 2, ...extra });
  assert.equal(press("button"), "Native click: counter at 2");
  assert.equal(press("plain"), "Native click");
  assert.equal(press("plain", { moved: true }), "Native drag: held or slanted, no swipe");
  assert.equal(press("plain", { selected: 1, moved: true }), "Native: 1 character selected");
  assert.equal(press("plain", { selected: 12 }), "Native: 12 characters selected");
  // What keeps the press wins over a selection left from an earlier one.
  assert.match(press("field", { selected: 4 }), /text field/);
  assert.match(press("keep", { selected: 4 }), /data-swipe-keep/);
  assert.match(press("scroller", { selected: 4 }), /chip strip/);
  assert.equal(press("button", { selected: 4 }), "Native click: counter at 2");
  assert.match(press("code"), /code/);
  assert.equal(describeCommit(1), "Swipe committed: page 2 / 3");
  assert.equal(describeCancel("short-drag"), "Swipe cancelled: under 24 px");
  assert.equal(describeCancel("escape"), "Swipe cancelled: Escape");
  assert.equal(describeCancel("buttons-lost"), "Swipe cancelled: buttons lost");
  assert.equal(describeUnmoved(0, 1), "Swipe: no page that way");
  assert.equal(describeUnmoved(2, -1), "Swipe: no page that way");
  assert.equal(describeUnmoved(1, -1), "Swipe: the page was still settling");
});

test("the playground's defaults, fallbacks and snippet", () => {
  assert.deepEqual([...PRESET_IDS], ["iphone", "iphone-max", "iphone-notch", "iphone-se", "android", "iphone-18-pro", "iphone-18-pro-max", "iphone-air", "iphone-duo"]);
  assert.deepEqual(readPlaygroundState(() => null), DEFAULT_PLAYGROUND_STATE);
  assert.deepEqual(readPlaygroundState(() => "nonsense"), DEFAULT_PLAYGROUND_STATE);
  for (const { name, choices } of CONTROLS) assert.ok(choices.some(([value]) => value === defaultChoice(name)), name);
  assert.deepEqual(["preset", "on", "off"].map(homeIndicatorValue), [undefined, true, false]);
  for (const theme of Object.values(THEMES)) for (const name of Object.keys(theme.vars)) assert.ok(THEME_VAR_NAMES.includes(name), name);

  assert.equal(elementSnippet(DEFAULT_PLAYGROUND_STATE), '<phone-sim preset="iphone">…</phone-sim>');
  const chosen = { preset: "android", orientation: "landscape", surface: "dark", fit: "scale", statusBar: "off", homeIndicator: "on", theme: "sand", active: "off" };
  const snippet = elementSnippet(readPlaygroundState((name) => chosen[name]));
  for (const part of ['preset="android"', 'orientation="landscape"', 'surface="dark"', 'fit="scale"', 'status-bar="false"', 'home-indicator="true"', 'active="false"', "--phone-sim-bg: #f6efe2"]) {
    assert.ok(snippet.includes(part), `${part} in ${snippet}`);
  }
});

describe("the built demos", () => {
  let scratch;
  let html;
  let scripts;

  before(async () => {
    mkdirSync(join(web, ".astro"), { recursive: true });
    scratch = mkdtempSync(join(web, ".astro", "demo-smoke-"));
    const pages = join(scratch, "src/pages");
    mkdirSync(pages, { recursive: true });
    const from = (file) => JSON.stringify(relative(pages, join(demos, file)));
    writeFileSync(
      join(pages, "index.astro"),
      `---
import MouseSwipeDemo from ${from("MouseSwipeDemo.astro")};
import PresetPlaygroundDemo from ${from("PresetPlaygroundDemo.astro")};
---
<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><title>demos</title></head><body><MouseSwipeDemo /><PresetPlaygroundDemo /></body></html>
`,
    );
    await build({ root: scratch, configFile: false, logLevel: "error", build: { inlineStylesheets: "always" }, devToolbar: { enabled: false } });
    html = readFileSync(join(scratch, "dist/index.html"), "utf8");
    scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((match) => match[0]);
  });

  after(() => {
    if (scratch !== undefined) rmSync(scratch, { recursive: true, force: true });
  });

  const tags = (name) => html.match(new RegExp(`<${name}\\b[^>]*>`, "g")) ?? [];
  const tagWith = (attribute) => html.match(new RegExp(`<[a-z-]+\\b[^>]*\\s${attribute}(?=[\\s=>])[^>]*>`))?.[0];

  test("both frames are server-rendered, one with the motion bridge and one without a swipe", () => {
    const [swipe, playground, ...rest] = tags("phone-sim");
    assert.equal(rest.length, 0);
    assert.match(swipe, /data-phone-sim-motion/);
    assert.match(swipe, /data-phone-sim="active"/);
    assert.match(swipe, /preset="iphone"/);
    assert.match(playground, /interactive="false"/);
    assert.doesNotMatch(playground, /data-phone-sim-motion/);
    assert.equal(html.match(/<div data-phone-sim-status-bar/g)?.length, 2);
    assert.ok(scripts.length > 0, "the client scripts are on the page");
  });

  test("the mouse swipe demo has its pages, controls and readout", () => {
    assert.equal(html.match(/\sdata-demo-page="\d"/g)?.length, PAGE_COUNT);
    assert.equal(tags("section").filter((tag) => /\sdata-demo-page=/.test(tag) && /\sinert\b/.test(tag)).length, PAGE_COUNT - 1);
    for (const attribute of ["data-demo-paragraph", "data-demo-input", "data-demo-code", "data-demo-pre", "data-demo-chips", "data-swipe-keep", "data-demo-tap", "data-demo-prev", "data-demo-next", "data-demo-code-toggle", "data-demo-page-readout", "data-demo-gesture", "data-demo-taps"]) {
      assert.ok(tagWith(attribute), attribute);
    }
    assert.match(tagWith("data-demo-input"), /type="text"/);
    assert.match(tagWith("data-demo-code-toggle"), /type="checkbox"/);
    assert.match(html, /Drag horizontally with your mouse as a finger; hold 500 ms to select text\./);
    assert.match(tagWith("data-demo-gesture"), /aria-live="polite"/);
    assert.match(html, /\[data-phone-sim-swipe\] code/);
  });

  test("the playground offers every choice, with the defaults checked", () => {
    const radios = tags("input").filter((tag) => /type="radio"/.test(tag));
    assert.equal(radios.length, CONTROLS.reduce((sum, control) => sum + control.choices.length, 0));
    for (const { name, choices } of CONTROLS) {
      for (const [value] of choices) {
        const radio = radios.find((tag) => tag.includes(`name="${name}"`) && tag.includes(`value="${value}"`));
        assert.ok(radio, `${name}=${value}`);
        assert.equal(/\schecked\b/.test(radio), value === defaultChoice(name), `${name}=${value} checked`);
      }
    }
    for (const attribute of ["data-demo-stage", "data-demo-controls", "data-demo-note", "data-demo-count", "data-demo-plus", "data-demo-snippet"]) assert.ok(tagWith(attribute), attribute);
  });

  test("no unrendered live blocks, no ids to collide, and clean words", () => {
    assert.ok(!html.includes("{{live"));
    assert.doesNotMatch(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ""), /\sid="/);
    for (const file of readdirSync(demos)) {
      const text = readFileSync(join(demos, file), "utf8");
      assert.ok(!text.includes("{{live"), file);
      assert.deepEqual(scanText(text), [], file);
    }
  });
});

// The mouse swipe page's demo: its pure helpers. What a mouse does in it is in ./stage-spec.mjs, part `apps`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEVICE_PRESETS } from "@n-uf/phone-sim";
import {
  MIN_COMMIT_PX,
  MOUSE_COMMIT_FRACTION,
  PAGE_COUNT,
  clampPage,
  describeCancel,
  describeCommit,
  describePress,
  describeUnmoved,
  pageLabel,
  pagerConfig,
  pressKind,
} from "../src/components/demos/mouse-swipe/logic.mjs";

test("pages clamp and label", () => {
  assert.equal(PAGE_COUNT, 3);
  assert.deepEqual([-1, 0, 2, 3, Number.NaN].map((page) => clampPage(page)), [0, 0, 2, 2, 0]);
  assert.deepEqual([pageLabel(0), pageLabel(9)], ["Page 1 of 3", "Page 3 of 3"]);
});

test("a mouse commits past the frame's own limit, a finger keeps the pager's default", () => {
  assert.equal(MIN_COMMIT_PX, 24);
  assert.deepEqual(pagerConfig(true), { commitFraction: MOUSE_COMMIT_FRACTION });
  assert.deepEqual(pagerConfig(false), {});
  // On the widest phone one can choose beside the text, the frame's limit is the one that decides.
  assert.ok(MOUSE_COMMIT_FRACTION * DEVICE_PRESETS["iphone-18-pro-max"].width < MIN_COMMIT_PX);
});

test("a press is named after what it went down on", () => {
  const on = (...matches) => ({ closest: (selector) => selector.split(",").some((part) => matches.includes(part.trim())) || null });
  assert.equal(pressKind(on("input")), "field");
  assert.equal(pressKind(on("[data-swipe-keep]")), "keep");
  assert.equal(pressKind(on("[data-demo-chips]")), "scroller");
  assert.equal(pressKind(on("pre")), "code");
  assert.equal(pressKind(on("code")), "plain");
  assert.equal(pressKind(on("button")), "button");
  assert.equal(pressKind(on()), "plain");
  assert.equal(pressKind(null), "plain");
});

test("the line says what the last press did", () => {
  const press = (kind, extra = {}) => describePress({ kind, selected: 0, moved: false, ...extra });
  assert.equal(press("button"), "A click on the button");
  assert.equal(press("plain"), "A click");
  assert.equal(press("plain", { moved: true }), "Held or slanted: no swipe");
  assert.equal(press("plain", { selected: 1, moved: true }), "1 character selected");
  assert.equal(press("plain", { selected: 12 }), "12 characters selected");
  // What keeps the press wins over a selection left from an earlier one.
  assert.match(press("field", { selected: 4 }), /field/);
  assert.match(press("keep", { selected: 4 }), /slider/);
  assert.match(press("scroller", { selected: 4 }), /strip/);
  assert.equal(press("button", { selected: 4 }), "A click on the button");
  assert.match(press("code"), /code/);
  assert.equal(describeCommit(1), "A swipe to page 2 of 3");
  assert.equal(describeCancel("short-drag"), "Under 24 px: it went back");
  assert.equal(describeCancel("escape"), "Escape: it went back");
  assert.equal(describeCancel("buttons-lost"), "Called off: buttons lost");
  assert.equal(describeUnmoved(0, 1), "A swipe, but no page that way");
  assert.equal(describeUnmoved(2, -1), "A swipe, but no page that way");
  assert.equal(describeUnmoved(1, -1), "A swipe while the page settled");
});

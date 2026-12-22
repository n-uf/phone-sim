// @vitest-environment happy-dom
// <phone-sim>'s attributes and properties: a property set from script wins until its attribute is set again, and the
// `exclusions` attribute (JSON) carries every serializable field, merged with `exclude-selector` and the property.
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { definePhoneSimElement, type PhoneSimElement } from "../src/element.js";
import { recordingSink, pointer } from "./helpers/pointer.js";

const html = (): HTMLElement => document.documentElement;

beforeAll(() => {
  definePhoneSimElement();
});

afterEach(() => {
  document.body.innerHTML = "";
  html().removeAttribute("data-phone-sim-overscroll");
  html().removeAttribute("data-phone-sim-swiping");
});

const mount = (attributes = ""): PhoneSimElement => {
  document.body.innerHTML = `<phone-sim ${attributes}><div id="t">pane</div><pre id="code">x</pre><input id="field"></phone-sim>`;
  return document.querySelector("phone-sim") as PhoneSimElement;
};

describe("a property wins until its attribute is set again", () => {
  it("overscroll: false, then the attribute", () => {
    const el = mount();
    expect(html().getAttribute("data-phone-sim-overscroll")).toBe("x");
    el.overscroll = false;
    expect(html().hasAttribute("data-phone-sim-overscroll")).toBe(false);
    el.setAttribute("overscroll", "both");
    expect(el.overscroll).toBe("both");
    expect(html().getAttribute("data-phone-sim-overscroll")).toBe("both");
    el.removeAttribute("overscroll");
    expect(el.overscroll).toBeUndefined();
    expect(html().getAttribute("data-phone-sim-overscroll")).toBe("x");
  });

  it("preset: a custom object, then the attribute", () => {
    const el = mount('preset="android"');
    const custom = { id: "custom", label: "Custom", width: 300, height: 600, cornerRadius: 30, bezelWidth: 1, insetPadding: 2, statusBarHeight: 40, trackWidth: 100, cutout: { kind: "none" as const }, homeIndicator: null };
    el.preset = custom;
    expect(el.getAttribute("data-phone-sim-preset")).toBe("custom");
    el.setAttribute("preset", "iphone-se");
    expect(el.preset).toBe("iphone-se");
    expect(el.getAttribute("data-phone-sim-preset")).toBe("iphone-se");
  });

  it("thresholds and exclusions: the property, then the attribute", () => {
    const el = mount();
    el.thresholds = { decidePx: 30 };
    el.setAttribute("thresholds", '{"decidePx":4}');
    expect(el.thresholds).toEqual({ decidePx: 4 });
    el.exclusions = { includeDefaults: false };
    el.setAttribute("exclusions", '{"excludeAxisScrollers":false}');
    expect(el.exclusions).toEqual({ excludeAxisScrollers: false });
  });
});

describe("the exclusions attribute", () => {
  it("parses every serializable field and drops the rest", () => {
    const el = mount(
      `exclusions='{"selector":".map","includeDefaults":false,"keepAttributes":["data-keep"],"excludeAxisScrollers":false,"excludeScrollbarGutters":false,"shouldExclude":"nope","extra":1}'`,
    );
    expect(el.exclusions).toEqual({ selector: ".map", includeDefaults: false, keepAttributes: ["data-keep"], excludeAxisScrollers: false, excludeScrollbarGutters: false });
  });

  it("ignores bad JSON and wrong types", () => {
    expect(mount(`exclusions="{nope"`).exclusions).toBeUndefined();
    expect(mount(`exclusions='{"includeDefaults":"no","keepAttributes":[1]}'`).exclusions).toBeUndefined();
    expect(mount(`exclusions='[1,2]'`).exclusions).toBeUndefined();
  });

  it("merges with exclude-selector and the property (the property's fields win)", () => {
    const el = mount(`exclusions='{"selector":".a","includeDefaults":false}' exclude-selector=".b"`);
    expect(el.exclusions).toEqual({ selector: ".a, .b", includeDefaults: false });
    const shouldExclude = (): boolean => false;
    el.exclusions = { includeDefaults: true, shouldExclude };
    expect(el.exclusions).toEqual({ selector: ".a, .b", includeDefaults: true, shouldExclude });
  });

  it("takes effect on presses: includeDefaults false lets code and fields swipe", () => {
    const swipesOn = (el: PhoneSimElement, id: string): boolean => {
      const rec = recordingSink(() => 0);
      el.sink = rec.sink;
      const target = document.getElementById(id) as HTMLElement;
      pointer(target, "pointerdown", { x: 400, y: 300, t: 0 });
      pointer(target, "pointermove", { x: 360, y: 300, t: 16 });
      pointer(target, "pointerup", { x: 360, y: 300, t: 32, buttons: 0 });
      el.sink = null;
      return rec.calls.length > 0;
    };
    const plain = mount();
    expect([swipesOn(plain, "code"), swipesOn(plain, "field"), swipesOn(plain, "t")]).toEqual([false, false, true]);
    const open = mount(`exclusions='{"includeDefaults":false,"keepAttributes":["data-keep"]}'`);
    expect([swipesOn(open, "code"), swipesOn(open, "field")]).toEqual([true, true]);
    document.getElementById("t")?.setAttribute("data-keep", "");
    expect(swipesOn(open, "t")).toBe(false);
  });
});

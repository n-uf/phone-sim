// A status bar down the side: the foldable's, and one of your own. What the page keeps clear of is what Safari gives a page
// on the closed phone: 382 px of width, and 594 on its side (https://webkit.org/blog/18486/webkit-features-for-safari-27-1/).
import { describe, expect, it } from "vitest";
import { defineDevicePreset, resolvePhoneGeometry, toPhoneStyleVars, type PhoneGeometryOptions } from "../src/index.js";
import { resolvePhoneView } from "../src/internal/view.js";

const at = (fold: number, options: PhoneGeometryOptions = {}) => resolvePhoneGeometry("iphone-duo", { fold, finish: "black", ...options });
const sides = ({ insets }: ReturnType<typeof at>) => [insets.top, insets.right, insets.bottom, insets.left];
/** The width that is left to a page that keeps clear of everything. */
const width = (g: ReturnType<typeof at>) => g.screen.width - g.beside.left - g.beside.right - g.insets.left - g.insets.right;

describe("a status bar at the side", () => {
  it("a page on the closed phone is as wide as Safari has it, upright and on its side", () => {
    expect([at(0), at(0, { orientation: "landscape" }), at(0, { orientation: "landscape-secondary" })].map(width)).toEqual([382, 594, 594]);
  });

  it("the page keeps clear of the strip, on the side where it is", () => {
    const table: readonly (readonly [string, number, PhoneGeometryOptions, readonly number[]])[] = [
      ["closed", 0, {}, [17, 84, 21, 0]],
      ["closed, turned to the left", 0, { orientation: "landscape" }, [17, 0, 21, 84]],
      ["closed, turned to the right", 0, { orientation: "landscape-secondary" }, [17, 84, 21, 0]],
      ["open", 180, {}, [17, 88, 21, 0]],
      ["open, upright", 180, { orientation: "landscape" }, [72, 17, 21, 17]],
      ["half open", 120, {}, [17, 0, 21, 0]],
      // Upright and half open the time is on the upper half: the page's only when the phone was turned to the right.
      ["half open, turned to the left", 120, { orientation: "landscape" }, [0, 17, 21, 17]],
      ["half open, turned to the right", 120, { orientation: "landscape-secondary" }, [72, 17, 21, 17]],
    ];
    for (const [name, fold, options, expected] of table) expect([name, ...sides(at(fold, { viewportFit: "cover", ...options }))]).toEqual([name, ...expected]);
  });

  it("a page that the frame pads gets the same as padding", () => {
    const pads = (fold: number, options: PhoneGeometryOptions = {}) => {
      const v = toPhoneStyleVars(at(fold, options)) as Record<string, string>;
      return ["top", "right", "bottom", "left"].map((side) => v[`--phone-sim-pad-${side}`]);
    };
    expect(pads(0).slice(0, 2)).toEqual(["17px", "84px"]);
    expect(pads(0)[3]).toBe("0px");
    expect(pads(180, { orientation: "landscape" })[0]).toBe("72px");
  });

  it("says along which side it runs, and nothing where there is no time", () => {
    const rail = (fold: number, options: PhoneGeometryOptions = {}) => resolvePhoneView({ preset: "iphone-duo", fold, ...options }).rootAttrs["data-phone-sim-rail"];
    expect([rail(0), rail(120), rail(180), rail(180, { orientation: "landscape" })]).toEqual(["side", "side", "side", "top"]);
    // Closed on its side the real phone shows none, whatever one asks for.
    for (const statusBar of [undefined, true, false] as const) expect(rail(0, { orientation: "landscape", statusBar })).toBeUndefined();
    expect(rail(180, { statusBar: false })).toBeUndefined();
    expect(resolvePhoneView({ preset: "iphone-18-pro" }).rootAttrs["data-phone-sim-rail"]).toBeUndefined();
  });

  it("without the time the page has the strip, unless the camera is in it", () => {
    expect(sides(at(180, { viewportFit: "cover", statusBar: false }))[1]).toBe(0);
    expect(sides(at(0, { viewportFit: "cover", statusBar: false }))[1]).toBe(84);
    // Without a finish the camera goes with the time.
    expect(sides(at(0, { viewportFit: "cover", statusBar: false, finish: undefined }))[1]).toBe(0);
  });

  it("a phone of your own can have one", () => {
    const own = defineDevicePreset({ id: "own", width: 400, height: 700, rail: { width: 70, top: 50 } });
    expect(own.rail).toEqual({ width: 70, top: 50 });
    expect(Object.isFrozen(own.rail)).toBe(true);
    const g = resolvePhoneGeometry(own, { viewportFit: "cover" });
    expect([g.insets.right, g.insets.left, g.statusBar?.rail]).toEqual([70, 0, { along: "side", width: 70, top: 50 }]);
    // One that says nothing of it has its bar along the top, as ever.
    expect(resolvePhoneGeometry(defineDevicePreset({ id: "own", width: 400, height: 700 })).statusBar).toMatchObject({ height: 44 });
  });
});

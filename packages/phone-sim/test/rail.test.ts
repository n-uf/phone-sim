// A status bar down the side: the foldable's, and one of your own. What the page keeps clear of is what Safari gives a page
// on the closed phone: 382 px of width, and 594 on its side (https://webkit.org/blog/18486/webkit-features-for-safari-27-1/).
import { describe, expect, it } from "vitest";
import { defineDevicePreset, resolveDevicePreset, resolvePhoneGeometry, toPhoneStyleVars, type DevicePreset, type PhoneGeometryOptions } from "../src/index.js";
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

  it("turned, a phone of your own keeps its page clear of the ring at the top, which reaches 68 px down", () => {
    const own = defineDevicePreset({ id: "own", width: 400, height: 700, rail: { width: 84, top: 50 } });
    expect(own.statusBarHeight).toBe(72);
    for (const orientation of ["landscape", "landscape-secondary"] as const) {
      const g = resolvePhoneGeometry(own, { orientation });
      expect(Math.min(g.insets.top, g.safeArea.top)).toBeGreaterThanOrEqual(68);
    }
  });

  it("refuses a strip or a bar that the time and the ring don't fit in", () => {
    const own = (rail: { width: number; top: number }, more = {}) => () => defineDevicePreset({ id: "own", width: 400, height: 700, rail, ...more });
    for (const rail of [{ width: 67, top: 50 }, { width: 200, top: 50 }, { width: 84, top: 7 }, { width: 84, top: 643 }]) expect(own(rail)).toThrow(RangeError);
    expect(own({ width: 84, top: 50 }, { statusBarHeight: 60 })).toThrow(RangeError);
    for (const rail of [{ width: 68, top: 8 }, { width: 199, top: 642 }]) expect(own(rail)).not.toThrow();
  });

  it("a camera that is not in the strip takes its own room", () => {
    const camera = { kind: "punch-hole", width: 36, height: 36, offset: 30, radius: 18 } as const;
    const duo = resolveDevicePreset("iphone-duo");
    const middle = (options: PhoneGeometryOptions) => resolvePhoneGeometry({ ...duo, cutout: camera }, { finish: "black", ...options });
    for (const options of [{ fold: 180 }, { fold: 122 }, { fold: 180, statusBar: false }]) {
      const g = middle(options);
      expect(Math.min(g.insets.top, g.safeArea.top)).toBeGreaterThanOrEqual(66);
    }
    // With the time off, the strip is the page's.
    expect(middle({ statusBar: false }).insets.right).toBe(0);
    expect(middle({}).insets.right).toBe(88);
    // On the cover, on its side: the camera is at the left, as deep as it is.
    const cover = { ...duo, body: { ...duo.body, cover: { ...duo.body?.cover, cutout: camera } } } as DevicePreset;
    expect(resolvePhoneGeometry(cover, { finish: "black", fold: 0, orientation: "landscape" }).insets).toMatchObject({ left: 78, right: 0 });
  });

  it("the inset padding is there on every side", () => {
    const own = defineDevicePreset({ id: "own", width: 400, height: 700, insetPadding: 24, rail: { width: 84, top: 50 } });
    expect(resolvePhoneGeometry(own).safeArea).toEqual({ top: 24, right: 84, bottom: 24, left: 24 });
    expect(resolvePhoneGeometry(own, { statusBar: false }).safeArea).toEqual({ top: 24, right: 24, bottom: 24, left: 24 });
    // Only a page that the frame pads has it.
    expect(resolvePhoneGeometry(own).insets.left).toBe(0);
  });
});

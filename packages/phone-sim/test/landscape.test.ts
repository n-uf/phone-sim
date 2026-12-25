// Landscape: the faults of 26.12.1 on the built-in presets (a blank band on the cutout's side only, a status bar whose
// icons run into the rounded corner, a cutout that goes with the bar) and the two ways a phone lies on its side.
import { describe, expect, it } from "vitest";
import {
  DEVICE_PRESET_IDS,
  DEVICE_PRESETS,
  defineDevicePreset,
  resolvePhoneGeometry,
  toPhoneStyleVars,
  type DevicePresetId,
  type PhoneGeometryOptions,
  type PhoneOrientation,
} from "../src/index.js";

const SIDES: readonly PhoneOrientation[] = ["landscape", "landscape-secondary"];
const WITH_CUTOUT = DEVICE_PRESET_IDS.filter((id) => DEVICE_PRESETS[id].cutout.kind !== "none");
const PHONES = DEVICE_PRESET_IDS.filter((id) => id !== "android" && id !== "iphone-duo");
const BARS = ["auto", undefined, true, false] as const;
const vars = (id: DevicePresetId, options: PhoneGeometryOptions): Record<string, string> => toPhoneStyleVars(resolvePhoneGeometry(id, options));

describe("landscape", () => {
  it("keeps the same margin left and right", () => {
    expect(resolvePhoneGeometry("iphone", { orientation: "landscape" }).safeArea).toEqual({ top: 2, right: 58, bottom: 2, left: 58 });
    // A notch has no offset of its own: the inset padding parts it from the page.
    expect(resolvePhoneGeometry("iphone-notch", { orientation: "landscape" }).safeArea).toMatchObject({ right: 32, left: 32 });
    for (const id of PHONES) {
      for (const orientation of SIDES) {
        for (const viewportFit of ["contain", "cover"] as const) {
          const { safeArea, insets } = resolvePhoneGeometry(id, { orientation, viewportFit });
          expect([id, orientation, safeArea.left, insets.left]).toEqual([id, orientation, safeArea.right, insets.right]);
        }
      }
    }
  });

  it("draws no status bar there unless it is asked for, but for the android preset", () => {
    for (const id of PHONES) {
      for (const [statusBar, height] of [["auto", undefined], [undefined, undefined], [false, undefined], [true, 32]] as const) {
        const g = resolvePhoneGeometry(id, { orientation: "landscape", statusBar });
        expect([id, statusBar, g.statusBar?.height]).toEqual([id, statusBar, height]);
        expect(g.safeArea.top).toBe((height ?? 0) + DEVICE_PRESETS[id].insetPadding);
      }
    }
    const android = resolvePhoneGeometry("android", { orientation: "landscape" });
    expect(android.statusBar?.height).toBe(32);
    expect(android.safeArea).toMatchObject({ top: 34, right: 2, left: 34 });
    expect(resolvePhoneGeometry("android", { orientation: "landscape-secondary" }).safeArea).toMatchObject({ right: 34, left: 2 });
  });

  it("a custom preset that says nothing of landscape keeps the one of 26.12.1", () => {
    const own = defineDevicePreset({ id: "own", width: 390, height: 844, cutout: { kind: "island", width: 122, height: 36, offset: 11, radius: 18 } });
    const g = resolvePhoneGeometry(own, { orientation: "landscape" });
    expect(g.safeArea).toEqual({ top: 34, right: 2, bottom: 2, left: 49 });
    expect(g.statusBar?.height).toBe(32);
    expect(g.cutout).toMatchObject({ edge: "left", left: 11, top: 133 });
  });

  it("keeps the bar's icons clear of the corners and of the cutout", () => {
    for (const id of DEVICE_PRESET_IDS) {
      const { cornerRadius, rail } = DEVICE_PRESETS[id];
      if (rail !== undefined) continue; // its time has a place of its own: rail.test.ts
      for (const orientation of SIDES) {
        const g = resolvePhoneGeometry(id, { orientation, statusBar: true });
        for (const side of [g.statusBar?.start ?? 0, g.statusBar?.end ?? 0]) {
          // The icons' top corner, 10 px down, lies inside the corner's circle.
          const [dx, dy] = [Math.max(0, cornerRadius - side), Math.max(0, cornerRadius - 10)];
          expect(Math.hypot(dx, dy), `${id} ${orientation}`).toBeLessThanOrEqual(cornerRadius);
        }
        expect(g.statusBar?.start, id).toBeGreaterThanOrEqual(g.safeArea.left);
        expect(g.statusBar?.end, id).toBeGreaterThanOrEqual(g.safeArea.right);
      }
    }
  });

  it("the cutout stays, whatever the bar does; only false without a finish takes it away", () => {
    for (const id of WITH_CUTOUT) {
      for (const orientation of ["portrait", ...SIDES] as const) {
        for (const statusBar of BARS) {
          for (const finish of [undefined, "black"] as const) {
            const { cutout } = resolvePhoneGeometry(id, { orientation, statusBar, finish });
            const edge = statusBar === false && finish === undefined ? undefined : { portrait: "top", landscape: "left", "landscape-secondary": "right" }[orientation as "portrait"];
            expect([id, orientation, statusBar, finish, cutout?.edge]).toEqual([id, orientation, statusBar, finish, edge]);
          }
        }
      }
    }
  });

  it("no cutout reaches into the page's area, contained or covering", () => {
    const all: PhoneGeometryOptions[] = (["portrait", ...SIDES] as const).flatMap((orientation) =>
      BARS.flatMap((statusBar) => ([undefined, "black"] as const).flatMap((finish) => [0, 180].map((fold) => ({ orientation, statusBar, finish, fold })))),
    );
    for (const id of DEVICE_PRESET_IDS) {
      for (const options of all) {
        const { cutout: c, safeArea, insets, screen } = resolvePhoneGeometry(id, options);
        if (c === null) continue;
        for (const s of [safeArea, insets]) {
          const clear = c.left + c.width <= s.left || c.left >= screen.width - s.right || c.top + c.height <= s.top || c.top >= screen.height - s.bottom;
          expect([id, options, clear]).toEqual([id, options, true]);
        }
        expect(c.left >= 0 && c.top >= 0 && c.left + c.width <= screen.width && c.top + c.height <= screen.height).toBe(true);
      }
    }
  });

  it("the second landscape mirrors the first", () => {
    const first = resolvePhoneGeometry("iphone", { orientation: "landscape" });
    const second = resolvePhoneGeometry("iphone", { orientation: "landscape-secondary" });
    expect(second.safeArea).toEqual(first.safeArea);
    expect([second.width, second.height]).toEqual([first.width, first.height]);
    expect(second.cutout).toMatchObject({ edge: "right", width: 36, height: 122, top: first.cutout?.top, left: 842 - 11 - 36 });
  });

  it("takes every word of screen.orientation.type", () => {
    const of = (orientation: PhoneOrientation) => resolvePhoneGeometry("iphone", { orientation });
    expect(of("landscape-primary")).toEqual(of("landscape"));
    expect(of("portrait-primary")).toEqual(of("portrait"));
    expect(of("portrait-secondary")).toEqual(of("portrait"));
  });

  it("holds the cutout at the edge it is nearest to, so it stays there in a clamped frame", () => {
    const at = (options: PhoneGeometryOptions, id: DevicePresetId = "iphone"): Array<string | undefined> => {
      const v = vars(id, options);
      return ["x", "y", "left", "top"].map((name) => v[`--phone-sim-cutout-${name}`]);
    };
    expect(at({})).toEqual(["133px", "11px", "calc(50% + -61px)", "calc(0% + 11px)"]);
    expect(at({ orientation: "landscape" })).toEqual(["11px", "133px", "calc(0% + 11px)", "calc(50% + -61px)"]);
    expect(at({ orientation: "landscape-secondary" })).toEqual(["795px", "133px", "calc(100% + -47px)", "calc(50% + -61px)"]);
    expect(at({ fold: 0 }, "iphone-duo")).toEqual(["398px", "30px", "calc(100% + -66px)", "calc(0% + 30px)"]);
  });
});

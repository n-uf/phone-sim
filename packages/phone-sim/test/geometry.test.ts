// Presets and orientation: every built-in preset and generated custom ones, in both orientations, give a frame with
// positive size, swapped sides in landscape, status tracks that fit, finite safe areas of at least the inset padding,
// and only finite px lengths in its custom properties. Mutated resolvers (red controls) must break a law.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  DEVICE_PRESET_IDS,
  DEVICE_PRESETS,
  defineDevicePreset,
  resolvePhoneGeometry,
  toPhoneStyleVars,
  type DevicePreset,
  type PhoneGeometry,
  type PhoneOrientation,
} from "../src/index.js";

type Resolve = (preset: DevicePreset, orientation: PhoneOrientation) => PhoneGeometry;
type Vars = (geometry: PhoneGeometry) => Record<string, string>;

const LENGTH = /^-?\d+(\.\d+)?px$/;
/** An angle, half the glass, places as a `calc()` from an edge, and the room an island may ask for (landscape.test.ts, body.test.ts). */
const NOT_LENGTHS = new Set(["--phone-sim-fold", "--phone-sim-glass","--phone-sim-cutout-left", "--phone-sim-cutout-top", "--phone-sim-status-gap"]);

/** The laws for one preset; returns the broken ones. */
function broken(preset: DevicePreset, resolve: Resolve, vars: Vars): string[] {
  const out: string[] = [];
  const portrait = resolve(preset, "portrait");
  const landscape = resolve(preset, "landscape");
  for (const g of [portrait, landscape]) {
    if (!(g.width > 0 && g.height > 0)) out.push("positive size");
    const s = g.safeArea;
    for (const side of [s.top, s.right, s.bottom, s.left]) {
      if (!Number.isFinite(side) || side < preset.insetPadding) out.push("safe area finite and >= inset");
    }
    for (const [name, value] of Object.entries(vars(g))) {
      if (NOT_LENGTHS.has(name)) continue;
      if (!LENGTH.test(value) || !Number.isFinite(Number.parseFloat(value))) out.push(`finite length ${name}=${value}`);
    }
  }
  if (portrait.width !== preset.width || portrait.height !== preset.height) out.push("portrait keeps size");
  if (landscape.width !== preset.height || landscape.height !== preset.width) out.push("landscape swaps size");
  const cutoutWidth = preset.cutout.kind === "none" ? 0 : preset.cutout.width;
  if (2 * preset.trackWidth + cutoutWidth > preset.width - 2 * (preset.bezelWidth + preset.insetPadding)) out.push("tracks fit");
  if (preset.cutout.kind !== "none") {
    if (landscape.cutout?.edge !== "left") out.push("landscape cutout on the left edge");
    // 26.12.1 kept only the left side clear, on every preset. Now that is what a preset asks for, or says nothing of.
    const { offset, height } = preset.cutout;
    const both = preset.landscape?.insets === "both";
    const clear = offset + height + (both ? Math.max(preset.insetPadding, Math.min(offset, 12)) : preset.insetPadding);
    if (landscape.safeArea.left !== clear) out.push("landscape safe-left clears the cutout");
    if (landscape.safeArea.right !== (both ? clear : preset.insetPadding)) out.push("landscape safe-right follows the preset");
    if (portrait.cutout?.edge !== "top") out.push("portrait cutout on the top edge");
  }
  return out;
}

let generated = 0;
const presetArb: fc.Arbitrary<DevicePreset> = fc
  .record({
    width: fc.integer({ min: 240, max: 700 }),
    height: fc.integer({ min: 300, max: 1400 }),
    bezelWidth: fc.integer({ min: 0, max: 4 }),
    insetPadding: fc.integer({ min: 0, max: 10 }),
    statusBarHeight: fc.integer({ min: 20, max: 80 }),
    cornerRadius: fc.integer({ min: 0, max: 60 }),
    kind: fc.constantFrom("none", "island", "notch", "punch-hole"),
    cutoutShare: fc.double({ min: 0.02, max: 0.5, noNaN: true }),
    cutoutHeight: fc.integer({ min: 4, max: 40 }),
    offset: fc.integer({ min: 0, max: 16 }),
    trackShare: fc.double({ min: 0, max: 1, noNaN: true }),
    home: fc.option(fc.record({ width: fc.integer({ min: 40, max: 200 }), height: fc.integer({ min: 2, max: 8 }), offset: fc.integer({ min: 0, max: 12 }) }), { nil: null }),
  })
  .map((r) => {
    generated += 1;
    const inner = r.width - 2 * (r.bezelWidth + r.insetPadding);
    const cutoutWidth = r.kind === "none" ? 0 : Math.max(4, Math.floor(inner * r.cutoutShare));
    const trackWidth = Math.floor(((inner - cutoutWidth) / 2) * r.trackShare);
    return defineDevicePreset({
      id: `generated-${generated}`,
      width: r.width,
      height: r.height,
      bezelWidth: r.bezelWidth,
      insetPadding: r.insetPadding,
      statusBarHeight: r.statusBarHeight,
      cornerRadius: r.cornerRadius,
      trackWidth,
      cutout: r.kind === "none" ? { kind: "none" } : { kind: r.kind, width: cutoutWidth, height: r.cutoutHeight, offset: r.offset, radius: r.cutoutHeight / 2 },
      homeIndicator: r.home,
    });
  });

const real: Resolve = (preset, orientation) => resolvePhoneGeometry(preset, { orientation });

describe("presets and orientation", () => {
  it("the built-in catalogue", () => {
    expect(DEVICE_PRESET_IDS).toEqual(["iphone", "iphone-max", "iphone-notch", "iphone-se", "android", "iphone-18-pro", "iphone-18-pro-max", "iphone-air", "iphone-duo"]);
    expect(DEVICE_PRESETS["iphone-18-pro"]).toMatchObject({ width: 402, height: 874, cutout: { kind: "island" } });
    expect(DEVICE_PRESETS["iphone-18-pro-max"]).toMatchObject({ width: 440, height: 956, cutout: { kind: "island" } });
    // Its island lies lower than the other phones': 68 px to keep clear, upright and at both sides.
    expect(DEVICE_PRESETS["iphone-air"]).toMatchObject({ width: 420, height: 912, statusBarHeight: 68, cutout: { kind: "island", offset: 20 } });
    for (const statusBar of [true, false]) expect(resolvePhoneGeometry("iphone-air", { statusBar, finish: "black" }).insets).toEqual({ top: 68, right: 0, bottom: 34, left: 0 });
    expect(resolvePhoneGeometry("iphone-air", { orientation: "landscape" }).insets).toEqual({ top: 0, right: 68, bottom: 21, left: 68 });
    expect(DEVICE_PRESETS["iphone-duo"]).toMatchObject({ width: 951, height: 669, body: { cover: { width: 466, height: 678, cutout: { kind: "punch-hole" } } } });
    const iphone = DEVICE_PRESETS.iphone;
    expect(iphone).toMatchObject({ width: 390, height: 844, cornerRadius: 40, bezelWidth: 1, insetPadding: 2, statusBarHeight: 60, trackWidth: 119, homeIndicator: null });
    expect(iphone.cutout).toEqual({ kind: "island", width: 122, height: 36, offset: 11, radius: 18 });
    expect(DEVICE_PRESETS["iphone-max"]).toMatchObject({ width: 430, height: 932 });
    expect(DEVICE_PRESETS["iphone-notch"]).toMatchObject({ width: 390, height: 844, cutout: { kind: "notch" } });
    expect(DEVICE_PRESETS["iphone-se"]).toMatchObject({ width: 375, height: 667, cutout: { kind: "none" } });
    expect(DEVICE_PRESETS.android).toMatchObject({ width: 412, height: 915, cutout: { kind: "punch-hole" } });
  });

  it("the default preset draws the reference frame", () => {
    const g = resolvePhoneGeometry("iphone");
    expect(g.safeArea).toEqual({ top: 62, right: 2, bottom: 2, left: 2 });
    expect(g.statusBar).toEqual({ height: 60, trackWidth: 119, paddingBottom: 2 });
    expect(g.cutout).toEqual({ kind: "island", edge: "top", width: 122, height: 36, top: 11, left: 133, radius: 18 });
    expect(g.homeIndicator).toBeNull();
    expect(resolvePhoneGeometry("iphone", { homeIndicator: true }).homeIndicator).toEqual({ width: 134, height: 5, offset: 8 });
    expect(resolvePhoneGeometry("iphone", { statusBar: false }).safeArea.top).toBe(2);
  });

  for (const id of DEVICE_PRESET_IDS) {
    it(`built-in ${id}, portrait and landscape`, () => {
      expect(broken(DEVICE_PRESETS[id], real, toPhoneStyleVars)).toEqual([]);
    });
  }

  it("generated presets, portrait and landscape", async () => {
    await fc.assert(
      fc.property(presetArb, (preset) => broken(preset, real, toPhoneStyleVars).length === 0),
      { numRuns: 60 },
    );
  });

  it("rejects presets that cannot be drawn", () => {
    expect(() => defineDevicePreset({ id: "x", width: Number.NaN, height: 800 })).toThrow(RangeError);
    expect(() => defineDevicePreset({ id: "x", width: 300, height: 800, trackWidth: 200 })).toThrow(RangeError);
    expect(() => defineDevicePreset({ id: "x", width: 300, height: 800, cutout: { kind: "island", width: 100, height: -1, offset: 0, radius: 0 } })).toThrow(RangeError);
  });

  it("leaves out custom properties of parts that are not drawn", () => {
    const vars = toPhoneStyleVars(resolvePhoneGeometry("iphone-se"));
    expect(Object.keys(vars).some((name) => name.includes("cutout"))).toBe(false);
    expect(Object.keys(vars).some((name) => name.includes("home"))).toBe(false);
  });
});

describe("presets and orientation: red controls", () => {
  const all = (): DevicePreset[] => DEVICE_PRESET_IDS.map((id) => DEVICE_PRESETS[id]);

  it("forgetting to swap width and height in landscape breaks a law", () => {
    const mutant: Resolve = (preset, orientation) => ({ ...resolvePhoneGeometry(preset, { orientation }), width: preset.width, height: preset.height });
    expect(all().flatMap((p) => broken(p, mutant, toPhoneStyleVars))).toContain("landscape swaps size");
  });

  it("emitting NaNpx for a missing cutout breaks a law", () => {
    const mutant: Vars = (g) => ({ ...toPhoneStyleVars(g), "--phone-sim-cutout-width": `${g.cutout?.width ?? Number.NaN}px` });
    expect(broken(DEVICE_PRESETS["iphone-se"], real, mutant)).toContain("finite length --phone-sim-cutout-width=NaNpx");
  });
});

// The built-in presets as plain data. The tests put each through `defineDevicePreset` and expect it back unchanged.
import type { DevicePreset, DevicePresetId, PhoneBody, PhoneButton, PhoneCutout, PhoneEdge, PhoneHomeIndicator, PhoneLandscape, PhoneRail } from "./types.js";

/** The home indicator drawn when one is asked for on a preset that has none by default. */
export const DEFAULT_HOME_INDICATOR: PhoneHomeIndicator = Object.freeze({ width: 134, height: 5, offset: 8 });

/** The width between the status bar's two tracks, or beside them, that a cutout takes. */
export const takenBy = (cutout: PhoneCutout): number => (cutout.kind === "none" ? 0 : cutout.width + (cutout.right ?? 0));

/** The widest track, at most 120, that leaves room for the cutout in a bar of `inner` px. */
export const defaultTrackWidth = (cutout: PhoneCutout, inner: number): number => Math.max(0, Math.min(120, Math.floor((inner - takenBy(cutout)) / 2)));

const button = (id: string, edge: PhoneEdge, offset: number, length: number): PhoneButton => ({ id, edge, offset, length });

/** An even band of `band` px around a screen, with three buttons on the left and one on the right, in proportion to its height. */
const bodyAround = (width: number, height: number, cornerRadius: number, band: number): PhoneBody => {
  const tall = height + 2 * band;
  const at = (px: number): number => Math.round((px * tall) / 906);
  return {
    width: width + 2 * band,
    height: tall,
    cornerRadius: cornerRadius + band,
    buttons: [button("action", "left", at(185), at(40)), button("volume-up", "left", at(258), at(66)), button("volume-down", "left", at(344), at(66)), button("side", "right", at(281), at(106))],
  };
};

/** The body a finish draws around a preset's screen: its own, or an even band of 16 px with the usual buttons. */
export const resolvePhoneBody = (preset: DevicePreset): PhoneBody => preset.body ?? bodyAround(preset.width, preset.height, preset.cornerRadius, 16);

const frozen = <T extends object>(value: T): T => {
  for (const part of Object.values(value) as unknown[]) if (typeof part === "object" && part !== null) frozen(part);
  return Object.freeze(value);
};

const cutout = (kind: "island" | "notch" | "punch-hole", width: number, height: number, offset: number, radius: number): PhoneCutout => ({ kind, width, height, offset, radius });
const home = (width: number, height = 5): PhoneHomeIndicator => ({ width, height, offset: 8 });

/** What the presets share: a phone lies down without a status bar and with the same margin on both sides. */
const phone = (
  id: DevicePresetId,
  label: string,
  [width, height, cornerRadius, insetPadding, statusBarHeight, trackWidth]: readonly [number, number, number, number, number, number],
  hole: PhoneCutout,
  homeIndicator: PhoneHomeIndicator | null,
  body: PhoneBody | number,
  landscape: PhoneLandscape = { statusBar: false, insets: "both" },
  rail?: PhoneRail,
): DevicePreset =>
  frozen({
    ...(rail && { rail }),
    id,
    label: `${label}, ${width} × ${height}`,
    width,
    height,
    cornerRadius,
    bezelWidth: 1,
    insetPadding,
    statusBarHeight,
    trackWidth,
    cutout: hole,
    homeIndicator,
    body: typeof body === "number" ? bodyAround(width, height, cornerRadius, body) : body,
    landscape,
  });

const NO_CUTOUT: PhoneCutout = { kind: "none" };
const SMALL_ISLAND = cutout("island", 95, 36, 14, 18);
const LOW_HOME: PhoneHomeIndicator = { ...home(140), space: 34 };
/** The same room for a page that covers the glass; a contained one keeps the smaller one of 26.12.1. */
const OLD_HOME: PhoneHomeIndicator = { ...home(134), coverSpace: 34 };

/**
 * The built-in presets. `"iphone"` is the default: 390 × 844 with a 122 × 36 island 11 px from the top, a 60 px
 * status bar with 119 px tracks, a 40 px corner radius, and no home indicator unless one is asked for.
 */
export const DEVICE_PRESETS: Readonly<Record<DevicePresetId, DevicePreset>> = Object.freeze({
  iphone: phone("iphone", "Phone with an island", [390, 844, 40, 2, 60, 119], cutout("island", 122, 36, 11, 18), null, 16),
  "iphone-max": phone("iphone-max", "Large phone with an island", [430, 932, 55, 2, 60, 139], cutout("island", 126, 37, 11, 18.5), OLD_HOME, 16),
  "iphone-notch": phone("iphone-notch", "Phone with a notch", [390, 844, 40, 2, 47, 105], cutout("notch", 162, 30, 0, 16), OLD_HOME, 18),
  "iphone-se": phone("iphone-se", "Compact phone", [375, 667, 28, 2, 28, 120], NO_CUTOUT, null, 18),
  android: phone(
    "android",
    "Phone with a punch-hole camera",
    [412, 915, 36, 2, 44, 150],
    cutout("punch-hole", 20, 20, 12, 10),
    home(108, 4),
    { width: 434, height: 937, cornerRadius: 47, buttons: [button("volume", "right", 214, 96), button("side", "right", 362, 60)] },
    { statusBar: true, insets: "cutout-side" },
  ),
  "iphone-18-pro": phone("iphone-18-pro", "Phone with a small island", [402, 874, 64, 0, 62, 130], SMALL_ISLAND, LOW_HOME, 16),
  "iphone-18-pro-max": phone("iphone-18-pro-max", "Large phone with a small island", [440, 956, 64, 0, 62, 144], SMALL_ISLAND, LOW_HOME, 15),
  "iphone-air": phone("iphone-air", "Thin phone with an island", [420, 912, 64, 0, 68, 136], cutout("island", 122, 36, 20, 18), LOW_HOME, 15),
  "iphone-duo": phone(
    "iphone-duo",
    "Foldable phone",
    [951, 669, 58, 0, 72, 150],
    NO_CUTOUT,
    home(140),
    {
      width: 993,
      height: 711,
      cornerRadius: 79,
      buttons: [button("volume-up", "top", 723, 68), button("volume-down", "top", 801, 70), button("side", "right", 199, 114)],
      cover: { width: 466, height: 678, cornerRadius: 56, hingeRadius: 9, rail: { width: 84, top: 93 }, cutout: { ...cutout("punch-hole", 36, 36, 30, 18), right: 30 } as PhoneCutout },
    },
    { statusBar: true, insets: "both" },
    { width: 88, top: 42 },
  ),
});

/** The built-in preset ids, in catalogue order. */
export const DEVICE_PRESET_IDS: readonly DevicePresetId[] = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.keys(DEVICE_PRESETS) as DevicePresetId[]);

/** Whether `id` names a built-in preset. */
export function isDevicePresetId(id: unknown): id is DevicePresetId {
  return typeof id === "string" && Object.prototype.hasOwnProperty.call(DEVICE_PRESETS, id);
}

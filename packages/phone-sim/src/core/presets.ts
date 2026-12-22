import type { DevicePreset, DevicePresetId, PhoneCutout, PhoneHomeIndicator } from "./types.js";

/** The home indicator drawn when one is asked for on a preset that has none by default. */
export const DEFAULT_HOME_INDICATOR: PhoneHomeIndicator = Object.freeze({ width: 134, height: 5, offset: 8 });

/** A preset as {@link defineDevicePreset} takes it: the frame's size, the rest optional. */
export interface DevicePresetInput {
  readonly id: string;
  readonly label?: string;
  readonly width: number;
  readonly height: number;
  /** Default `min(width, height) / 10`. */
  readonly cornerRadius?: number;
  /** Default `1`. */
  readonly bezelWidth?: number;
  /** Default `2`. */
  readonly insetPadding?: number;
  /** Default `44`. */
  readonly statusBarHeight?: number;
  /** Default: the widest track that leaves room for the cutout, at most 120. */
  readonly trackWidth?: number;
  /** Default `{ kind: "none" }`. */
  readonly cutout?: PhoneCutout;
  /** Default `null`. */
  readonly homeIndicator?: PhoneHomeIndicator | null;
}

const positive = (name: string, value: number): number => {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`Device preset: ${name} must be a finite number above 0 (got ${value}).`);
  return value;
};
const nonNegative = (name: string, value: number): number => {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(`Device preset: ${name} must be a finite number of 0 or more (got ${value}).`);
  return value;
};

/**
 * A device preset from its parts, with defaults filled in and every length checked: finite, not negative, and the two
 * status tracks plus the cutout fit inside the frame's portrait width. Throws a `RangeError` otherwise.
 */
export function defineDevicePreset(input: DevicePresetInput): DevicePreset {
  if (typeof input.id !== "string" || input.id.length === 0) throw new RangeError("Device preset: id must be a non-empty string.");
  const width = positive("width", input.width);
  const height = positive("height", input.height);
  const bezelWidth = nonNegative("bezelWidth", input.bezelWidth ?? 1);
  const insetPadding = nonNegative("insetPadding", input.insetPadding ?? 2);
  const cornerRadius = nonNegative("cornerRadius", input.cornerRadius ?? Math.round(Math.min(width, height) / 10));
  const statusBarHeight = positive("statusBarHeight", input.statusBarHeight ?? 44);
  const source: PhoneCutout = input.cutout ?? { kind: "none" };
  const cutout: PhoneCutout =
    source.kind === "none"
      ? Object.freeze({ kind: "none" })
      : Object.freeze({
          kind: source.kind,
          width: positive("cutout.width", source.width),
          height: positive("cutout.height", source.height),
          offset: nonNegative("cutout.offset", source.offset),
          radius: nonNegative("cutout.radius", source.radius),
        });
  const inner = width - 2 * (bezelWidth + insetPadding);
  const cutoutWidth = cutout.kind === "none" ? 0 : cutout.width;
  const trackWidth = nonNegative("trackWidth", input.trackWidth ?? Math.max(0, Math.min(120, Math.floor((inner - cutoutWidth) / 2))));
  if (2 * trackWidth + cutoutWidth > inner) {
    throw new RangeError(`Device preset: two tracks of ${trackWidth} px and a cutout of ${cutoutWidth} px do not fit in ${inner} px.`);
  }
  if (cutout.kind !== "none" && cutout.offset + cutout.height > height) throw new RangeError("Device preset: the cutout runs past the frame.");
  const home = input.homeIndicator ?? null;
  const homeIndicator: PhoneHomeIndicator | null =
    home === null
      ? null
      : Object.freeze({ width: positive("homeIndicator.width", home.width), height: positive("homeIndicator.height", home.height), offset: nonNegative("homeIndicator.offset", home.offset) });
  return Object.freeze({
    id: input.id,
    label: input.label ?? input.id,
    width,
    height,
    cornerRadius,
    bezelWidth,
    insetPadding,
    statusBarHeight,
    trackWidth,
    cutout,
    homeIndicator,
  });
}

/**
 * The built-in presets. `"iphone"` is the default: 390 × 844 with a 122 × 36 island 11 px from the top, a 60 px
 * status bar with 119 px tracks, a 40 px corner radius, and no home indicator unless one is asked for.
 */
export const DEVICE_PRESETS: Readonly<Record<DevicePresetId, DevicePreset>> = Object.freeze({
  iphone: defineDevicePreset({
    id: "iphone",
    label: "Phone with an island, 390 × 844",
    width: 390,
    height: 844,
    cornerRadius: 40,
    bezelWidth: 1,
    insetPadding: 2,
    statusBarHeight: 60,
    trackWidth: 119,
    cutout: { kind: "island", width: 122, height: 36, offset: 11, radius: 18 },
    homeIndicator: null,
  }),
  "iphone-max": defineDevicePreset({
    id: "iphone-max",
    label: "Large phone with an island, 430 × 932",
    width: 430,
    height: 932,
    cornerRadius: 55,
    bezelWidth: 1,
    insetPadding: 2,
    statusBarHeight: 60,
    trackWidth: 139,
    cutout: { kind: "island", width: 126, height: 37, offset: 11, radius: 18.5 },
    homeIndicator: { width: 134, height: 5, offset: 8 },
  }),
  "iphone-notch": defineDevicePreset({
    id: "iphone-notch",
    label: "Phone with a notch, 390 × 844",
    width: 390,
    height: 844,
    cornerRadius: 40,
    bezelWidth: 1,
    insetPadding: 2,
    statusBarHeight: 47,
    trackWidth: 105,
    cutout: { kind: "notch", width: 162, height: 30, offset: 0, radius: 16 },
    homeIndicator: { width: 134, height: 5, offset: 8 },
  }),
  "iphone-se": defineDevicePreset({
    id: "iphone-se",
    label: "Compact phone, 375 × 667",
    width: 375,
    height: 667,
    cornerRadius: 28,
    bezelWidth: 1,
    insetPadding: 2,
    statusBarHeight: 28,
    trackWidth: 120,
    cutout: { kind: "none" },
    homeIndicator: null,
  }),
  android: defineDevicePreset({
    id: "android",
    label: "Phone with a punch-hole camera, 412 × 915",
    width: 412,
    height: 915,
    cornerRadius: 36,
    bezelWidth: 1,
    insetPadding: 2,
    statusBarHeight: 44,
    trackWidth: 150,
    cutout: { kind: "punch-hole", width: 20, height: 20, offset: 12, radius: 10 },
    homeIndicator: { width: 108, height: 4, offset: 8 },
  }),
});

/** The built-in preset ids, in catalogue order. */
export const DEVICE_PRESET_IDS: readonly DevicePresetId[] = Object.freeze(Object.keys(DEVICE_PRESETS) as DevicePresetId[]);

/** Whether `id` names a built-in preset. */
export function isDevicePresetId(id: unknown): id is DevicePresetId {
  return typeof id === "string" && Object.prototype.hasOwnProperty.call(DEVICE_PRESETS, id);
}

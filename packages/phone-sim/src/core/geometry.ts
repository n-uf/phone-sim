import { DEFAULT_HOME_INDICATOR, DEVICE_PRESETS, isDevicePresetId } from "./presets.js";
import type { DevicePreset, DevicePresetId, PhoneCutout, PhoneHomeIndicator, PhoneOrientation } from "./types.js";

/** Height of the compact status bar along the top edge in landscape. */
export const LANDSCAPE_STATUS_BAR_HEIGHT = 32;

/** Options of {@link resolvePhoneGeometry}. */
export interface PhoneGeometryOptions {
  /** Default `"portrait"`. */
  readonly orientation?: PhoneOrientation;
  /** Draw the status bar (and the cutout, which is part of it). Default `true`. */
  readonly statusBar?: boolean;
  /** Draw the home indicator: `true` uses the preset's (or a default one), `false` none. Default: the preset's. */
  readonly homeIndicator?: boolean;
}

/** The cutout where it is drawn: a box in the frame's padding box, CSS px. */
export interface PhoneCutoutBox {
  readonly kind: Exclude<PhoneCutout["kind"], "none">;
  /** On the top edge in portrait, the left edge in landscape. */
  readonly edge: "top" | "left";
  readonly width: number;
  readonly height: number;
  readonly top: number;
  readonly left: number;
  readonly radius: number;
}

/** The space content must keep clear of on each side, CSS px from the frame's outer edge minus the border. */
export interface PhoneSafeArea {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** Everything a renderer needs to draw a frame. */
export interface PhoneGeometry {
  readonly presetId: string;
  readonly orientation: PhoneOrientation;
  /** Frame width, border included. */
  readonly width: number;
  /** Frame height, border included. */
  readonly height: number;
  readonly cornerRadius: number;
  readonly bezelWidth: number;
  readonly insetPadding: number;
  /** The status bar, or `null` when it is off. */
  readonly statusBar: { readonly height: number; readonly trackWidth: number; readonly paddingBottom: number } | null;
  /** The cutout, or `null` when the preset has none or the status bar is off. */
  readonly cutout: PhoneCutoutBox | null;
  readonly homeIndicator: PhoneHomeIndicator | null;
  readonly safeArea: PhoneSafeArea;
}

/** The preset `preset` names, or `preset` itself. Unknown ids fall back to `"iphone"`. */
export function resolveDevicePreset(preset: DevicePresetId | DevicePreset | string | undefined | null): DevicePreset {
  if (preset != null && typeof preset === "object") return preset;
  return isDevicePresetId(preset) ? DEVICE_PRESETS[preset] : DEVICE_PRESETS.iphone;
}

/**
 * A preset's frame in an orientation. Landscape swaps width and height, moves the cutout onto the left edge (rotated,
 * vertically centred) and grows the left safe area past it, and uses a compact 32 px status bar. The swipe axis is
 * not part of the geometry and never flips.
 */
export function resolvePhoneGeometry(preset: DevicePresetId | DevicePreset, options: PhoneGeometryOptions = {}): PhoneGeometry {
  const p = resolveDevicePreset(preset);
  const orientation: PhoneOrientation = options.orientation === "landscape" ? "landscape" : "portrait";
  const landscape = orientation === "landscape";
  const showStatus = options.statusBar !== false;
  const homeIndicator: PhoneHomeIndicator | null =
    options.homeIndicator === false ? null : options.homeIndicator === true ? (p.homeIndicator ?? DEFAULT_HOME_INDICATOR) : p.homeIndicator;
  const width = landscape ? p.height : p.width;
  const height = landscape ? p.width : p.height;
  const inset = p.insetPadding;
  const innerWidth = width - 2 * p.bezelWidth;
  const innerHeight = height - 2 * p.bezelWidth;
  const c = p.cutout;

  let cutout: PhoneCutoutBox | null = null;
  if (showStatus && c.kind !== "none") {
    cutout = landscape
      ? { kind: c.kind, edge: "left", width: c.height, height: c.width, top: (innerHeight - c.width) / 2, left: c.offset, radius: c.radius }
      : { kind: c.kind, edge: "top", width: c.width, height: c.height, top: c.offset, left: (innerWidth - c.width) / 2, radius: c.radius };
  }

  let statusBar: PhoneGeometry["statusBar"] = null;
  if (showStatus) {
    if (landscape) statusBar = { height: LANDSCAPE_STATUS_BAR_HEIGHT, trackWidth: p.trackWidth, paddingBottom: 0 };
    else {
      // Centre the time and the indicators on the cutout's middle line.
      const middle = c.kind === "none" ? p.statusBarHeight / 2 : c.offset + c.height / 2;
      statusBar = { height: p.statusBarHeight, trackWidth: p.trackWidth, paddingBottom: Math.max(0, p.statusBarHeight - 2 * middle) };
    }
  }

  const bottom = homeIndicator === null ? inset : Math.max(inset, 2 * homeIndicator.offset + homeIndicator.height);
  const top = (statusBar?.height ?? 0) + inset;
  const left = landscape && cutout !== null && c.kind !== "none" ? c.offset + c.height + inset : inset;
  return {
    presetId: p.id,
    orientation,
    width,
    height,
    cornerRadius: p.cornerRadius,
    bezelWidth: p.bezelWidth,
    insetPadding: inset,
    statusBar,
    cutout,
    homeIndicator,
    safeArea: { top, right: inset, bottom, left },
  };
}

/** A CSS custom property name of this package. */
export type PhoneStyleVar = `--phone-sim-${string}`;

const px = (value: number): string => {
  if (!Number.isFinite(value)) throw new RangeError(`Not a finite length: ${value}`);
  return `${Math.round(value * 1000) / 1000}px`;
};

/**
 * The frame's CSS custom properties (`--phone-sim-*`), every value a finite px length. Properties of parts that are
 * not drawn (no status bar, no cutout, no home indicator) are left out rather than given empty or invalid values.
 */
export function toPhoneStyleVars(geometry: PhoneGeometry): Record<PhoneStyleVar, string> {
  const vars: Record<PhoneStyleVar, string> = {
    "--phone-sim-width": px(geometry.width),
    "--phone-sim-height": px(geometry.height),
    "--phone-sim-radius": px(geometry.cornerRadius),
    "--phone-sim-bezel": px(geometry.bezelWidth),
    "--phone-sim-inset": px(geometry.insetPadding),
    "--phone-sim-safe-top": px(geometry.safeArea.top),
    "--phone-sim-safe-right": px(geometry.safeArea.right),
    "--phone-sim-safe-bottom": px(geometry.safeArea.bottom),
    "--phone-sim-safe-left": px(geometry.safeArea.left),
  };
  if (geometry.statusBar !== null) {
    vars["--phone-sim-status-height"] = px(geometry.statusBar.height);
    vars["--phone-sim-status-track"] = px(geometry.statusBar.trackWidth);
    vars["--phone-sim-status-padding-bottom"] = px(geometry.statusBar.paddingBottom);
  }
  if (geometry.cutout !== null) {
    vars["--phone-sim-cutout-width"] = px(geometry.cutout.width);
    vars["--phone-sim-cutout-height"] = px(geometry.cutout.height);
    vars["--phone-sim-cutout-top"] = px(geometry.cutout.top);
    vars["--phone-sim-cutout-left"] = px(geometry.cutout.left);
    vars["--phone-sim-cutout-radius"] = px(geometry.cutout.radius);
  }
  if (geometry.homeIndicator !== null) {
    vars["--phone-sim-home-width"] = px(geometry.homeIndicator.width);
    vars["--phone-sim-home-height"] = px(geometry.homeIndicator.height);
    vars["--phone-sim-home-offset"] = px(geometry.homeIndicator.offset);
  }
  return vars;
}

/** Every custom property {@link toPhoneStyleVars} can emit, so a renderer can clear the ones a new geometry drops. */
export const PHONE_STYLE_VAR_NAMES: readonly PhoneStyleVar[] = Object.freeze([
  "--phone-sim-width",
  "--phone-sim-height",
  "--phone-sim-radius",
  "--phone-sim-bezel",
  "--phone-sim-inset",
  "--phone-sim-safe-top",
  "--phone-sim-safe-right",
  "--phone-sim-safe-bottom",
  "--phone-sim-safe-left",
  "--phone-sim-status-height",
  "--phone-sim-status-track",
  "--phone-sim-status-padding-bottom",
  "--phone-sim-cutout-width",
  "--phone-sim-cutout-height",
  "--phone-sim-cutout-top",
  "--phone-sim-cutout-left",
  "--phone-sim-cutout-radius",
  "--phone-sim-home-width",
  "--phone-sim-home-height",
  "--phone-sim-home-offset",
]);

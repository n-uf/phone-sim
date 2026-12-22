// What every renderer draws for a set of props: the root's attributes and custom properties, and the chrome. Pure; no
// DOM. Internal: renderers import it by relative path.
import { HOME_INDICATOR_ATTRS, HEADER_ATTRS, STATUS_BAR_ATTRS, renderChromeHtml, statusBarChildren, type ChromeNode } from "../core/chrome.js";
import { resolveDevicePreset, resolvePhoneGeometry, toPhoneStyleVars, type PhoneGeometry, type PhoneStyleVar } from "../core/geometry.js";
import { DEFAULT_PHONE_TIME } from "../core/icons.js";
import type { DevicePreset, DevicePresetId, MouseSwipeThresholds, PhoneFit, PhoneOrientation, PhoneSurface, SwipeAxis } from "../core/types.js";
import type { MouseSwipeSink } from "../dom/attach.js";
import type { MouseSwipeExclusions } from "../dom/exclusions.js";

/** What `overscroll` takes: an axis, both, none, or `true` (the swipe's axis) / `false` (none). Omitted: `"x"`. */
export type PhoneSimOverscroll = SwipeAxis | "both" | "none" | boolean;

/** The props every renderer takes, with the same defaults. */
export interface PhoneSimOptions {
  /** Draw the frame. Toggling it never remounts the children. Default `true`. */
  readonly active?: boolean;
  /** A built-in preset id or a custom preset. Default `"iphone"`. */
  readonly preset?: DevicePresetId | DevicePreset;
  /** Default `"portrait"`. */
  readonly orientation?: PhoneOrientation;
  /** Default `"contain"`. */
  readonly fit?: PhoneFit;
  /** Default `"auto"`. */
  readonly surface?: PhoneSurface;
  /** The status bar's clock. Default `"9:41"`. */
  readonly time?: string;
  /** Default `true`. */
  readonly statusBar?: boolean;
  /** Default: the preset's (none on `"iphone"`). */
  readonly homeIndicator?: boolean;
  /** Let the mouse swipe at all. Default `true`. */
  readonly interactive?: boolean;
  /** Where mouse swipes go. The mouse swipe attaches only when `active && interactive && sink != null`. */
  readonly sink?: MouseSwipeSink | null;
  /** Default `"x"`. */
  readonly axis?: SwipeAxis;
  readonly thresholds?: MouseSwipeThresholds;
  readonly exclusions?: MouseSwipeExclusions;
  /**
   * Lock the page's overscroll while active, independent of `sink` and `interactive`. Default `"x"` whatever the
   * `axis` (horizontal overscroll is the browser's back and forward gesture); `true` locks the swipe's axis.
   */
  readonly overscroll?: PhoneSimOverscroll;
}

/** Resolved view of {@link PhoneSimOptions}. */
export interface PhoneView {
  readonly active: boolean;
  readonly geometry: PhoneGeometry | null;
  /** The root's `data-phone-sim*` attributes. */
  readonly rootAttrs: Readonly<Record<string, string>>;
  /** The root's custom properties; empty when inactive. */
  readonly styleVars: Readonly<Record<PhoneStyleVar, string>>;
  /** The status bar's children, or `null` when it is not drawn. */
  readonly statusBar: readonly ChromeNode[] | null;
  /** The same as HTML. */
  readonly statusBarHtml: string;
  readonly homeIndicator: boolean;
}

export { HEADER_ATTRS, HOME_INDICATOR_ATTRS, STATUS_BAR_ATTRS };

const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

export const normalizeAxis = (axis: unknown): SwipeAxis => (axis === "y" ? "y" : "x");

/**
 * The overscroll lock `options` ask for while active, or `null` for none: `false` and `"none"` lock nothing, `true`
 * the swipe's axis, `"x"`, `"y"` and `"both"` themselves, and anything else (omitted) `"x"`, whatever the axis.
 */
export function overscrollLock(options: PhoneSimOptions): SwipeAxis | "both" | null {
  const value = options.overscroll;
  if (value === false || value === "none") return null;
  if (value === true) return normalizeAxis(options.axis);
  if (value === "x" || value === "y" || value === "both") return value;
  return "x";
}

export function resolvePhoneView(options: PhoneSimOptions): PhoneView {
  const active = options.active !== false;
  if (!active) {
    return { active, geometry: null, rootAttrs: { "data-phone-sim": "inactive" }, styleVars: {}, statusBar: null, statusBarHtml: "", homeIndicator: false };
  }
  const preset = resolveDevicePreset(options.preset);
  const orientation = pick<PhoneOrientation>(options.orientation, ["portrait", "landscape"], "portrait");
  const geometry = resolvePhoneGeometry(preset, { orientation, statusBar: options.statusBar !== false, homeIndicator: options.homeIndicator });
  const statusBar = geometry.statusBar === null ? null : statusBarChildren(geometry, typeof options.time === "string" ? options.time : DEFAULT_PHONE_TIME);
  return {
    active,
    geometry,
    rootAttrs: {
      "data-phone-sim": "active",
      "data-phone-sim-preset": preset.id,
      "data-phone-sim-orientation": orientation,
      "data-phone-sim-surface": pick<PhoneSurface>(options.surface, ["auto", "light", "dark"], "auto"),
      "data-phone-sim-fit": pick<PhoneFit>(options.fit, ["contain", "scale", "none"], "contain"),
    },
    styleVars: toPhoneStyleVars(geometry),
    statusBar,
    statusBarHtml: statusBar === null ? "" : renderChromeHtml(statusBar),
    homeIndicator: geometry.homeIndicator !== null,
  };
}

/** Custom properties as a `style` attribute string. */
export function styleVarsToString(vars: Readonly<Record<string, string>>): string {
  return Object.entries(vars)
    .map(([name, value]) => `${name}:${value}`)
    .join(";");
}

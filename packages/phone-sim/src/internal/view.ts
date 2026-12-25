// What every renderer draws for a set of props: the root's attributes and custom properties, and the chrome. Pure; no
// DOM. Internal: renderers import it by relative path.
//
// One tree while active, whatever the preset, orientation, fold, finish and weight: status bar, header (when there is
// one), the page's own children, home bar, system layer, cutout. Only attributes and custom properties change.
import { HOME_INDICATOR_ATTRS, HEADER_ATTRS, STATUS_BAR_ATTRS, SYSTEM_LAYER_ATTRS, cutoutAttrs, renderChromeHtml, statusBarChildren, type ChromeNode } from "../core/chrome.js";
import { resolvePhoneGeometry, type PhoneGeometry } from "../core/geometry.js";
import { DEFAULT_PHONE_TIME } from "../core/icons.js";
import { toPhoneStyleVars, type PhoneStyleVar } from "../core/style-vars.js";
import type { DevicePreset, DevicePresetId, MouseSwipeThresholds, PhoneFinish, PhoneFinishId, PhoneFit, PhoneOrientation, PhoneSurface, PhoneViewportFit, SwipeAxis } from "../core/types.js";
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
  /** Default `"portrait"`. Takes what `screen.orientation.type` gives. */
  readonly orientation?: PhoneOrientation;
  /** A foldable's angle, 0 (closed: its cover) to 180 (flat). Default `180`; other phones ignore it. */
  readonly fold?: number;
  /** Default `"contain"`. */
  readonly fit?: PhoneFit;
  /** The tone of what lies under the status bar. Default `"auto"`. */
  readonly surface?: PhoneSurface;
  /** Draws the body (metal band, black rim, side buttons) in a built-in finish or your own. Default: a thin outline. */
  readonly finish?: PhoneFinishId | PhoneFinish;
  /** Default `"contain"`: the page keeps inside the safe area. `"cover"` lets it fill the glass. */
  readonly viewportFit?: PhoneViewportFit;
  /** The status bar's clock. Default `"9:41"`. */
  readonly time?: string;
  /** The time and the icons. Default `"auto"`: the preset's, for the orientation. */
  readonly statusBar?: boolean | "auto";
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

/** The shape of the phone the page sees, in CSS px, without the frame's own `scale`. */
export interface PhoneSimShape {
  /** The frame's box, border included: `--phone-sim-width` and `-height`. */
  readonly width: number;
  readonly height: number;
  /** What the page keeps clear of, as `--phone-sim-safe-*`: all 0 where the frame pads it. */
  readonly safe: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };
}

/**
 * The `detail` of `phone-sim-change`, which the root fires (it bubbles) when the preset, orientation, fold, finish,
 * viewport fit, insets, weight or pose drawn is a new one, or the frame is turned on or off. Not on the first drawing.
 * In the light frame its shape is the page's already; in 3D the page follows a moment later.
 */
export interface PhoneSimChangeDetail extends PhoneSimShape {
  /** The preset's id. */
  readonly preset: string;
  readonly orientation: "portrait" | "landscape" | "landscape-secondary";
  /** `180` on a phone that doesn't fold. */
  readonly fold: number;
  /** As the 3D entry gives it; `null` in the light frame. */
  readonly pose: unknown;
  readonly weight: "light" | "3d";
}

/** Resolved view of {@link PhoneSimOptions}. */
export interface PhoneView {
  /** `null` when inactive. */
  readonly geometry: PhoneGeometry | null;
  /** The root's `data-phone-sim*` attributes. */
  readonly rootAttrs: Readonly<Record<string, string>>;
  /** The root's custom properties; empty when inactive. */
  readonly styleVars: Readonly<Record<PhoneStyleVar, string>>;
  /** The status bar's children. As HTML: {@link statusBarHtml}. */
  readonly statusBar: readonly ChromeNode[];
  /** The cutout's attributes, or `null` when inactive: then no chrome is drawn at all. */
  readonly cutout: Readonly<Record<string, string>> | null;
}

export { HEADER_ATTRS, HOME_INDICATOR_ATTRS, STATUS_BAR_ATTRS, SYSTEM_LAYER_ATTRS };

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

const INACTIVE: PhoneView = { geometry: null, rootAttrs: { "data-phone-sim": "inactive" }, styleVars: {}, statusBar: [], cutout: null };

export function resolvePhoneView(options: PhoneSimOptions): PhoneView {
  if (options.active === false) return INACTIVE;
  const geometry = resolvePhoneGeometry(options.preset ?? "iphone", options);
  const { fold, orientation, band } = geometry;
  const statusBar = statusBarChildren(typeof options.time === "string" ? options.time : DEFAULT_PHONE_TIME);
  const rootAttrs: Record<string, string> = {
    "data-phone-sim": "active",
    "data-phone-sim-preset": geometry.presetId,
    "data-phone-sim-orientation": orientation,
    "data-phone-sim-surface": pick<PhoneSurface>(options.surface, ["auto", "light", "dark"], "auto"),
    "data-phone-sim-fit": pick<PhoneFit>(options.fit, ["contain", "scale", "none"], "contain"),
    "data-phone-sim-viewport-fit": geometry.viewportFit,
    "data-phone-sim-weight": "light",
    // The web's own words: a page on one flat screen, the cover too, is "continuous".
    "data-phone-sim-posture": fold !== null && fold >= 90 && fold < 180 ? "folded" : "continuous",
    "data-phone-sim-status": geometry.statusBar === null ? "hidden" : "shown",
    "data-phone-sim-home": geometry.homeIndicator === null ? "hidden" : "shown",
  };
  if (fold !== null) rootAttrs["data-phone-sim-hinge"] = orientation === "portrait" ? "vertical" : "horizontal";
  if (geometry.statusBar?.rail) rootAttrs["data-phone-sim-rail"] = geometry.statusBar.rail.along;
  if (band !== null) rootAttrs["data-phone-sim-finish"] = band.finish.id;
  return { geometry, rootAttrs, styleVars: toPhoneStyleVars(geometry), statusBar, cutout: cutoutAttrs(geometry) };
}

/** The status bar's children as HTML, for the renderers that write it; React and Vue make elements, and don't carry this. */
export const statusBarHtml = (view: PhoneView): string => renderChromeHtml(view.statusBar);

/** Custom properties as a `style` attribute string. */
export function styleVarsToString(vars: Readonly<Record<string, string>>): string {
  return Object.entries(vars)
    .map(([name, value]) => `${name}:${value}`)
    .join(";");
}

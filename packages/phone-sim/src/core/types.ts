/** The axis a swipe runs along. */
export type SwipeAxis = "x" | "y";

/** How the phone is held. Landscape swaps width and height and moves the cutout to the left edge. */
export type PhoneOrientation = "portrait" | "landscape";

/**
 * How the frame fits its container: `"contain"` clamps it with CSS (`max-width: 100%`, `max-height: 100%`),
 * `"scale"` scales it down with a transform after mount, `"none"` keeps its full size.
 */
export type PhoneFit = "contain" | "scale" | "none";

/** The page behind the frame. `"dark"` gives the cutout a faint inner ring so it parts from a dark page. */
export type PhoneSurface = "auto" | "light" | "dark";

/** The screen's cutout, in portrait CSS px. `offset` is the distance from the top edge. */
export type PhoneCutout =
  | { readonly kind: "none" }
  | {
      readonly kind: "island" | "notch" | "punch-hole";
      readonly width: number;
      readonly height: number;
      readonly offset: number;
      readonly radius: number;
    };

/** The bar at the bottom of the screen, in CSS px. `offset` is its distance from the bottom edge. */
export interface PhoneHomeIndicator {
  readonly width: number;
  readonly height: number;
  readonly offset: number;
}

/** A device the frame can draw. Lengths are portrait CSS px. */
export interface DevicePreset {
  readonly id: string;
  readonly label: string;
  /** Portrait frame width, border included. */
  readonly width: number;
  /** Portrait frame height, border included. */
  readonly height: number;
  readonly cornerRadius: number;
  /** The frame's border width. */
  readonly bezelWidth: number;
  /** Padding between the border and the content on every side. */
  readonly insetPadding: number;
  /** Height of the portrait status bar. */
  readonly statusBarHeight: number;
  /** Width of each of the status bar's two sides (time on the left, indicators on the right). */
  readonly trackWidth: number;
  readonly cutout: PhoneCutout;
  /** The preset's home indicator, or `null` for none by default. */
  readonly homeIndicator: PhoneHomeIndicator | null;
}

/** The ids of the built-in presets. */
export type DevicePresetId = "iphone" | "iphone-max" | "iphone-notch" | "iphone-se" | "android";

/** Thresholds of the mouse swipe. Lengths are screen px. */
export interface MouseSwipeThresholds {
  /** Radial travel before a press decides between a swipe and the browser's own drag. Default `8`. */
  readonly decidePx?: number;
  /** A press held this long (ms) before it travels `decidePx` stays the browser's (it selects text). Default `500`. */
  readonly holdToSelectMs?: number;
  /** Minimum travel along the axis at release for a swipe to commit; shorter ones are cancelled. Default `24`. */
  readonly minCommitPx?: number;
  /** A swipe's travel along the axis must exceed `axisRatio` times its travel across it. Default `2`. */
  readonly axisRatio?: number;
}

/** What a press has become: still deciding, a swipe, or the browser's own drag (text selection, scrolling). */
export type PressDecision = "wait" | "swipe" | "browser";

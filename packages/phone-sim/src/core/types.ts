/** The axis a swipe runs along. */
export type SwipeAxis = "x" | "y";

/**
 * How the phone is held, in the words of `screen.orientation.type`. `"portrait"` is the way its preset is drawn.
 * `"landscape"` turns it a quarter so its top edge, with the cutout, is at the left; `"landscape-secondary"` turns it the
 * other way, with the cutout at the right. The page stays upright in all of them. `"portrait-primary"` and
 * `"landscape-primary"` are aliases, and `"portrait-secondary"` draws as `"portrait"`.
 */
export type PhoneOrientation = "portrait" | "landscape" | "landscape-secondary" | "portrait-primary" | "portrait-secondary" | "landscape-primary";

/**
 * How the frame fits its container: `"contain"` clamps it with CSS (`max-width: 100%`, `max-height: 100%`),
 * `"scale"` scales it down with a transform after mount, `"none"` keeps its full size.
 */
export type PhoneFit = "contain" | "scale" | "none";

/**
 * The tone of what lies under the status bar. `"dark"` gives the cutout a faint inner ring so it parts from a dark page.
 * With a finish or `viewportFit="cover"` it also sets the ink of the time, icons and home bar (light on `"dark"`, dark on
 * `"light"`, and by the frame's `color-scheme` on `"auto"`), and with a finish the default background (black or white).
 */
export type PhoneSurface = "auto" | "light" | "dark";

/**
 * The words of the viewport meta tag. `"contain"` keeps the page inside the safe area; `"cover"` lets it fill the glass,
 * under the status bar, the cutout and the home bar, and gives it the insets as `--phone-sim-safe-*`.
 */
export type PhoneViewportFit = "contain" | "cover";

/** The ids of the built-in finishes. */
export type PhoneFinishId = "burgundy" | "glacier" | "silver" | "black" | "orange" | "navy" | "sage" | "lavender";

/** The colours of a phone's body, as sRGB hex: its metal and its back. */
export interface PhoneFinish {
  readonly id: string;
  readonly label: string;
  readonly metal: string;
  readonly back: string;
}

/** The screen's cutout, in portrait CSS px. `offset` is the distance from the top edge. */
export type PhoneCutout =
  | { readonly kind: "none" }
  | {
      readonly kind: "island" | "notch" | "punch-hole";
      readonly width: number;
      readonly height: number;
      readonly offset: number;
      readonly radius: number;
      /** Distance from the right edge. Omitted: centred. */
      readonly right?: number;
    };

/** The bar at the bottom of the screen, in CSS px. `offset` is its distance from the bottom edge. */
export interface PhoneHomeIndicator {
  readonly width: number;
  readonly height: number;
  readonly offset: number;
  /** What the page keeps clear for it in portrait. Default: the bar and its offset on both sides, as in landscape. */
  readonly space?: number;
  /** What a page that covers the glass is told of it in portrait. Default: the same. */
  readonly coverSpace?: number;
}

/** A side of the upright phone. */
export type PhoneEdge = "left" | "right" | "top" | "bottom";

/** A side button. Lengths are the body's portrait CSS px. */
export interface PhoneButton {
  /** What it is: `"action"`, `"volume-up"`, `"volume-down"`, `"side"`, or a name of your own. */
  readonly id: string;
  readonly edge: PhoneEdge;
  /** From the body's top (on the left and right) or left (on the top and bottom) to the button's start. */
  readonly offset: number;
  readonly length: number;
}

/**
 * A status bar that runs down the right side instead of along the top: the time, and under it one ring for the battery, Wi-Fi
 * and signal, both with their middle 48 px from the edge. In CSS px of the display it belongs to.
 */
export interface PhoneRail {
  /** What the page keeps clear of at that side: `68` at least, which is how far the ring reaches in. */
  readonly width: number;
  /** From the top to the middle of the time. */
  readonly top: number;
}

/** A foldable's outer display, in its own CSS px, with the hinge on its left. */
export interface PhoneCover {
  readonly width: number;
  readonly height: number;
  readonly cutout: PhoneCutout;
  /** The two corners away from the hinge. Default: the preset's. */
  readonly cornerRadius?: number;
  /** The two corners at the hinge. Default: `cornerRadius`. */
  readonly hingeRadius?: number;
  /** Default: the preset's, or enough for the cutout. */
  readonly statusBarHeight?: number;
  /** On its side the display shows no time, and the page keeps clear of the camera's side only. */
  readonly rail?: PhoneRail;
}

/** The body around a screen, in the screen's CSS px. */
export interface PhoneBody {
  readonly width: number;
  readonly height: number;
  readonly cornerRadius: number;
  /** At most two sides have buttons: the left or the top, and the right or the bottom. Default: none. */
  readonly buttons?: readonly PhoneButton[];
  /** Makes the phone a foldable: the preset's screen is the open, inner one, and this is the one it shows when closed. */
  readonly cover?: PhoneCover;
}

/** What only `./3d` needs of a body: its depth and profile, its cameras and ports. The light frame passes it on. */
export interface PhoneBody3D {
  readonly depth?: number;
  readonly [part: string]: unknown;
}

/** What a phone does on its side. */
export interface PhoneLandscape {
  /** Whether it shows the time and the icons there. */
  readonly statusBar: boolean;
  /** `"both"` keeps the same margin on both sides, `"cutout-side"` only the one with the cutout. */
  readonly insets: "both" | "cutout-side";
}

/** A device the frame can draw. Lengths are portrait CSS px. */
export interface DevicePreset {
  readonly id: string;
  readonly label: string;
  /** Portrait frame width, border included. With a finish: the screen's. */
  readonly width: number;
  /** Portrait frame height, border included. With a finish: the screen's. */
  readonly height: number;
  readonly cornerRadius: number;
  /** The frame's border width. */
  readonly bezelWidth: number;
  /** Padding between the border and the content on every side. */
  readonly insetPadding: number;
  /** Height of the portrait status bar; with a `rail`, of the one that such a phone has along the top once it is turned. */
  readonly statusBarHeight: number;
  /** Width of each of the status bar's two sides (time on the left, indicators on the right). */
  readonly trackWidth: number;
  /** Omitted: the status bar is along the top. Turned, such a phone has it at the right end of the top. */
  readonly rail?: PhoneRail;
  readonly cutout: PhoneCutout;
  /** The preset's home indicator, or `null` for none by default. */
  readonly homeIndicator: PhoneHomeIndicator | null;
  /** The body a finish draws. Omitted: an even band around the screen (`resolvePhoneBody`). */
  readonly body?: PhoneBody;
  readonly body3d?: PhoneBody3D;
  /** Omitted: a status bar, and a margin on the cutout's side. */
  readonly landscape?: PhoneLandscape;
}

/** The ids of the built-in presets. */
export type DevicePresetId =
  | "iphone"
  | "iphone-max"
  | "iphone-notch"
  | "iphone-se"
  | "android"
  | "iphone-18-pro"
  | "iphone-18-pro-max"
  | "iphone-air"
  | "iphone-duo";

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

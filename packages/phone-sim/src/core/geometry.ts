import { resolvePhoneFinish } from "./finishes.js";
import { DEFAULT_HOME_INDICATOR, DEVICE_PRESETS, defaultTrackWidth, isDevicePresetId, resolvePhoneBody } from "./presets.js";
import type { DevicePreset, DevicePresetId, PhoneButton, PhoneCutout, PhoneEdge, PhoneFinish, PhoneFinishId, PhoneHomeIndicator, PhoneOrientation, PhoneViewportFit } from "./types.js";

/** Height of the compact status bar along the top edge in landscape. */
export const LANDSCAPE_STATUS_BAR_HEIGHT = 32;

/** Options of {@link resolvePhoneGeometry}. */
export interface PhoneGeometryOptions {
  /** Default `"portrait"`. */
  readonly orientation?: PhoneOrientation;
  /**
   * Draw the time and the icons. Default `"auto"`: the preset's, for the orientation. `false` without a finish takes the
   * cutout away too; everything else leaves it, since it is part of the hardware.
   */
  readonly statusBar?: boolean | "auto";
  /** Draw the home indicator: `true` uses the preset's (or a default one), `false` none. Default: the preset's. */
  readonly homeIndicator?: boolean;
  /** Draw the body around the screen in a finish. Default: the thin outline. */
  readonly finish?: PhoneFinishId | PhoneFinish;
  /** Default `"contain"`. */
  readonly viewportFit?: PhoneViewportFit;
  /**
   * A foldable's angle, 0 (closed) to 180 (flat, the default). Under 90 its cover is drawn, from 90 to under 180 the page
   * has the half left of the hinge, at 180 the whole inner screen. Every other phone ignores it.
   */
  readonly fold?: number;
}

/** The cutout where it is drawn: a box in the frame's padding box, CSS px. */
export interface PhoneCutoutBox {
  readonly kind: Exclude<PhoneCutout["kind"], "none">;
  /** Where the phone's top edge is: the top in portrait, the left in landscape, the right in the second landscape. */
  readonly edge: "top" | "left" | "right";
  readonly width: number;
  readonly height: number;
  readonly top: number;
  readonly left: number;
  readonly radius: number;
}

/** A space on each side of the screen, CSS px. */
export interface PhoneSafeArea {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** The status bar where it is drawn, CSS px. */
export interface PhoneStatusBarBox {
  readonly height: number;
  readonly trackWidth: number;
  readonly paddingBottom: number;
  /** Only when the cutout's middle line lies below the bar's. */
  readonly paddingTop?: number;
  /** What the time and the icons keep clear of at the left and at the right: the cutout and the corners. */
  readonly start?: number;
  readonly end?: number;
  /**
   * Where the time and the one ring are, for a phone that has them at its side: down the right side, or at the right end of
   * the top. `top` is the middle of the time.
   */
  readonly rail?: { readonly along: "side" | "top"; readonly width: number; readonly top: number };
  /** How far the corners reach in beside the time and the icons: with less room than that, a clamped frame hides them. */
  readonly corner?: number;
}

/** The body around the screen, as the light frame draws it: an even band, metal outside and a black rim inside. */
export interface PhoneBand {
  readonly finish: PhoneFinish;
  readonly metal: number;
  readonly rim: number;
  /** The side buttons in the phone's own axes, however it is held: start and end as fractions of their edge, from its top or left. */
  readonly buttons: ReadonlyArray<{ readonly id: string; readonly edge: PhoneEdge; readonly start: number; readonly end: number }>;
}

/** Everything a renderer needs to draw a frame. */
export interface PhoneGeometry {
  readonly presetId: string;
  /** Without the aliases: `"portrait"`, `"landscape"` or `"landscape-secondary"`. */
  readonly orientation: "portrait" | "landscape" | "landscape-secondary";
  readonly viewportFit: PhoneViewportFit;
  /** A foldable's angle in degrees, or `null` on a phone that doesn't fold. */
  readonly fold: number | null;
  /** Frame width, border included. With a finish: the body's. */
  readonly width: number;
  /** Frame height, border included. With a finish: the body's. */
  readonly height: number;
  /** The glass inside the border, which the page is clipped to. */
  readonly screen: { readonly width: number; readonly height: number };
  /** The frame's outer corner radius: the largest of `corners`. */
  readonly cornerRadius: number;
  /** The frame's outer corner radii: top left, top right, bottom right, bottom left. */
  readonly corners: readonly [number, number, number, number];
  /** The frame's border width. With a finish: the body's band. */
  readonly bezelWidth: number;
  readonly insetPadding: number;
  /** The status bar, or `null` when it is off. */
  readonly statusBar: PhoneStatusBarBox | null;
  /** The cutout, or `null` when it is not drawn. It doesn't need the status bar. */
  readonly cutout: PhoneCutoutBox | null;
  readonly homeIndicator: PhoneHomeIndicator | null;
  /** What a contained page keeps clear of: status bar, cutout, home bar and the inset padding. */
  readonly safeArea: PhoneSafeArea;
  /** What a page that covers the glass is told: cutout, corners, home bar, and the status bar while it is shown. */
  readonly insets: PhoneSafeArea;
  /** The part of the glass beside the page on a folded phone; 0 on every side otherwise. */
  readonly beside: PhoneSafeArea;
  /** The body, or `null` without a finish. */
  readonly band: PhoneBand | null;
}

/** The preset `preset` names, or `preset` itself. Unknown ids fall back to `"iphone"`. */
export function resolveDevicePreset(preset: DevicePresetId | DevicePreset | string | undefined | null): DevicePreset {
  if (preset != null && typeof preset === "object") return preset;
  return isDevicePresetId(preset) ? DEVICE_PRESETS[preset] : DEVICE_PRESETS.iphone;
}

const placeButtons = (buttons: readonly PhoneButton[], width: number, height: number): PhoneBand["buttons"] =>
  buttons.map(({ id, edge, offset, length }) => {
    const along = edge === "left" || edge === "right" ? height : width;
    return { id, edge, start: offset / along, end: (offset + length) / along };
  });

/** A closed foldable's buttons, seen from its cover: both free edges are at the right, and only the right half's top shows. */
const closedButtons = (buttons: readonly PhoneButton[], width: number, scale: number): PhoneButton[] =>
  buttons
    .map((b): PhoneButton => (b.edge === "left" || b.edge === "right" ? { ...b, edge: "right", offset: b.offset * scale, length: b.length * scale } : { ...b, offset: (b.offset - width / 2) * scale, length: b.length * scale }))
    .filter((b) => b.offset >= 0);

/** How far a rounded corner reaches in from the side, `y` px below the top. */
const cornerAt = (radius: number, y: number): number => (radius <= y ? 0 : radius - Math.sqrt(radius ** 2 - (radius - y) ** 2));

const NO_SPACE: PhoneSafeArea = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 });

/** What the page itself has to keep clear of: the insets where it covers the glass, nothing where the frame pads it. */
export const safeOf = ({ viewportFit, insets }: PhoneGeometry): PhoneSafeArea => (viewportFit === "cover" ? insets : NO_SPACE);

/**
 * A preset's frame in an orientation. Landscape swaps width and height and puts the cutout on the left edge (the right one
 * in the second landscape), rotated and centred there; the preset says whether it shows a (compact, 32 px) status bar and
 * which sides keep clear of the cutout. The swipe axis is not part of the geometry and never flips.
 */
export function resolvePhoneGeometry(preset: DevicePresetId | DevicePreset, options: PhoneGeometryOptions = {}): PhoneGeometry {
  const p = resolveDevicePreset(preset);
  const asked = options.orientation;
  const orientation = asked === "landscape-secondary" ? asked : asked === "landscape" || asked === "landscape-primary" ? "landscape" : "portrait";
  const turned = orientation !== "portrait";
  const inset = p.insetPadding;

  // The display that shows: a slab's and an open foldable's is the preset's, a closed foldable's its cover.
  const outer = p.body?.cover;
  const angle = options.fold;
  const fold = outer === undefined ? null : typeof angle === "number" && Number.isFinite(angle) ? Math.min(180, Math.max(0, angle)) : 180;
  const cover = fold !== null && fold < 90 ? outer : undefined;
  const face = cover ?? p;
  const c = face.cutout;
  // Half the shorter side at most, as CSS draws it.
  const half = Math.min(face.width, face.height) / 2;
  const radius = Math.min(half, cover?.cornerRadius ?? p.cornerRadius);
  const hinge = Math.min(half, cover?.hingeRadius ?? radius);

  // Without a finish the border lies inside the preset's size; the body's band lies outside it, in whole px as borders are.
  const finish = resolvePhoneFinish(options.finish);
  const body = finish === null ? null : resolvePhoneBody(p);
  const edge = body === null ? 0 : Math.max(3, Math.round((body.width - p.width + body.height - p.height) / 4));
  // A foldable's halves are thinner, and round off sooner.
  const metal = Math.round(edge * (outer === undefined ? 0.32 : 0.2));
  const border = body === null ? p.bezelWidth : edge;
  const across = face.width + 2 * edge;
  const along = face.height + 2 * edge;
  const [width, height] = turned ? [along, across] : [across, along];
  const screen = { width: width - 2 * border, height: height - 2 * border };

  const landscape = p.landscape ?? { statusBar: true, insets: "cutout-side" };
  const bothSides = landscape.insets === "both";
  let cutout: PhoneCutoutBox | null = null;
  /** What the cutout takes from its edge. */
  let clear = 0;
  if (c.kind !== "none" && (finish !== null || options.statusBar !== false)) {
    const { kind, radius: round } = c;
    const span = turned ? screen.height : screen.width;
    const place = c.right === undefined ? (span - c.width) / 2 : orientation === "landscape" ? c.right : span - c.right - c.width;
    clear = c.offset + c.height + (turned && !bothSides ? inset : Math.max(inset, Math.min(c.offset, 12)));
    cutout = turned
      ? { kind, edge: orientation === "landscape" ? "left" : "right", width: c.height, height: c.width, top: place, left: orientation === "landscape" ? c.offset : screen.width - c.offset - c.height, radius: round }
      : { kind, edge: "top", width: c.width, height: c.height, top: c.offset, left: place, radius: round };
  }

  const homeIndicator: PhoneHomeIndicator | null =
    options.homeIndicator === false ? null : options.homeIndicator === true ? (p.homeIndicator ?? DEFAULT_HOME_INDICATOR) : p.homeIndicator;
  const home = homeIndicator === null ? 0 : ((turned ? undefined : homeIndicator.space) ?? 2 * homeIndicator.offset + homeIndicator.height);

  /** The two sides in landscape, `least` px where the cutout takes nothing. */
  const sides = (least: number): readonly [number, number] => {
    const near = Math.max(least, clear);
    const far = bothSides ? near : least;
    return orientation === "landscape-secondary" ? [far, near] : [near, far];
  };

  // Down the side, but an open display held upright has it at the end of the top, and a closed one on its side none at all.
  const { rail } = face;
  const strip = rail === undefined || (turned && cover === undefined) ? 0 : rail.width;
  const showBar = strip && turned ? false : typeof options.statusBar === "boolean" ? options.statusBar : !turned || landscape.statusBar;
  const barHeight = strip ? 0 : turned && rail === undefined ? LANDSCAPE_STATUS_BAR_HEIGHT : (cover?.statusBarHeight ?? (c.kind === "none" || cover === undefined ? p.statusBarHeight : 2 * c.offset + c.height));
  // A corner of radius r is clear of a page's edge 0.293 r in, at both ends of the phone.
  const corner = Math.ceil(0.293 * radius);
  const folded = fold !== null && fold >= 90 && fold < 180;
  // The strip is the camera's too, if it is in there: without one, and with the time off, the page has it. A camera elsewhere
  // takes its own room, as on every phone.
  const within = cutout !== null && c.kind !== "none" && c.right !== undefined && c.right + c.width <= strip;
  const taken = folded ? 0 : turned ? Math.max(within ? strip : 0, clear) : showBar || within ? strip : 0;
  const top = strip && Math.max(corner, turned || within ? 0 : clear);
  const beside = (least: number): readonly [number, number] => {
    const most = Math.max(least, taken);
    return strip ? (orientation === "landscape" ? [most, least] : [least, most]) : turned ? sides(least) : [least, least];
  };
  // Folded and upright, the time is on the upper half, which is the page's only when the phone was turned to the right.
  const under = !showBar || (rail && folded && orientation === "landscape") ? 0 : barHeight;
  const [left, right] = beside(inset);
  const safeArea: PhoneSafeArea = { top: strip ? Math.max(inset, top) : showBar ? under + inset : turned ? inset : Math.max(inset, clear), right, bottom: Math.max(inset, home), left };

  let statusBar: PhoneStatusBarBox | null = null;
  if (showBar && rail !== undefined) {
    statusBar = { height: barHeight, trackWidth: 0, paddingBottom: 0, rail: strip ? { ...rail, along: "side" } : { ...rail, along: "top", top: 48 } };
  } else if (showBar) {
    const trackWidth = cover === undefined ? p.trackWidth : defaultTrackWidth(c, cover.width - 2 * (p.bezelWidth + inset));
    if (turned) {
      const corner = cornerAt(Math.max(radius, hinge), 8) + 4;
      statusBar = { height: barHeight, trackWidth, paddingBottom: 0, start: Math.max(left, corner), end: Math.max(right, corner) };
    } else {
      // Centre the time and the indicators on the cutout's middle line.
      const below = c.kind === "none" ? 0 : 2 * c.offset + c.height - barHeight;
      statusBar = {
        height: barHeight,
        trackWidth,
        paddingBottom: Math.max(0, -below),
        ...(below > 0 ? { paddingTop: below } : {}),
        ...(c.kind === "none" || c.right === undefined ? {} : { end: c.right + c.width }),
        // A contained page without a finish keeps the narrow bar of 26.12.1.
        ...(finish !== null || options.viewportFit === "cover" ? { corner: cornerAt(Math.max(radius, hinge), (barHeight + below) / 2 - 6) } : {}),
      };
    }
  }

  const [insetLeft, insetRight] = beside(turned && !strip ? corner : 0);
  const [far, near] = [radius + edge, hinge + edge];
  return {
    presetId: p.id,
    orientation,
    viewportFit: options.viewportFit === "cover" ? "cover" : "contain",
    fold,
    width,
    height,
    screen,
    cornerRadius: Math.max(far, near),
    corners: orientation === "portrait" ? [near, far, far, near] : orientation === "landscape" ? [far, far, near, near] : [near, near, far, far],
    bezelWidth: border,
    insetPadding: inset,
    statusBar,
    cutout,
    homeIndicator,
    safeArea,
    insets: { top: Math.max(strip ? top : turned ? 0 : Math.max(corner, clear), under), right: insetRight, bottom: turned ? home : Math.max(corner, homeIndicator?.coverSpace ?? home), left: insetLeft },
    // The page has the half left of the hinge, which a turn to the left puts at the bottom: whole px, an odd one is the hinge's.
    beside: folded ? { ...NO_SPACE, [turned ? (orientation === "landscape" ? "top" : "bottom") : "right"]: Math.ceil((turned ? screen.height : screen.width) / 2) } : NO_SPACE,
    band:
      finish === null || body === null
        ? null
        : {
            finish,
            metal,
            rim: edge - metal,
            buttons: placeButtons(cover === undefined ? (body.buttons ?? []) : closedButtons(body.buttons ?? [], body.width, along / body.height), across, along),
          },
  };
}

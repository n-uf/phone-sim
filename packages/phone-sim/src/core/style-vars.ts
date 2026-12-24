// The frame's geometry as CSS custom properties. A new name goes into style-var-names.ts too.
import { bodyImage, shineOf } from "./body-image.js";
import { safeOf, type PhoneGeometry } from "./geometry.js";

/** A CSS custom property name of this package. */
export type PhoneStyleVar = `--phone-sim-${string}`;

const round = (value: number): number => {
  if (!Number.isFinite(value)) throw new RangeError(`Not a finite length: ${value}`);
  return Math.round(value * 1000) / 1000;
};
const px = (value: number): string => `${round(value)}px`;

const EDGES = ["top", "right", "bottom", "left"] as const;

/** `start` from the near edge, the middle or the far edge of `span`, whichever the box is held at, so a clamped frame keeps it there. */
const anchored = (start: number, size: number, span: number): string => {
  const off = start + size / 2 - span / 2;
  const at = Math.abs(off) < 0.01 ? 0.5 : off < 0 ? 0 : 1;
  return `calc(${at * 100}% + ${px(start - at * span)})`;
};

/**
 * A circle in place of the body's own curve, for browsers without `corner-shape`: nearest to it on both sides, half a
 * pixel out at the ends of a corner and one in at its middle. The picture's thin edge covers the first.
 */
const CIRCLE = 0.84;

/**
 * The frame's CSS custom properties (`--phone-sim-*`). Lengths are finite px values; the cutout's `-left` and `-top` are
 * the same place as its `-x` and `-y`, held at the nearest edge. Properties of parts that are not drawn (no status bar, no
 * cutout, no home indicator, no finish, no fold) are left out rather than given empty or invalid values.
 *
 * `-safe-*` are for the page: the insets of the hardware and of a shown status bar when it covers the glass, 0 when the
 * frame pads it (by `-pad-*`).
 */
export function toPhoneStyleVars(geometry: PhoneGeometry): Record<PhoneStyleVar, string> {
  const { statusBar, cutout, homeIndicator, band, beside, corners, screen } = geometry;
  const cover = geometry.viewportFit === "cover";
  const vars: Record<PhoneStyleVar, string> = {};
  /** Numbers are px; what is missing is left out. */
  const set = (part: string, values: Readonly<Record<string, number | string | undefined>>): void => {
    for (const [name, value] of Object.entries(values)) if (value !== undefined) vars[`--phone-sim-${part}${name}`] = typeof value === "number" ? px(value) : value;
  };

  set("", {
    width: geometry.width,
    height: geometry.height,
    radius: corners.every((corner) => corner === corners[0]) ? corners[0] : corners.map(px).join(" "),
    bezel: geometry.bezelWidth,
    inset: geometry.insetPadding,
    fold: geometry.fold === null ? undefined : String(round(geometry.fold)),
  });
  const safe = safeOf(geometry);
  for (const edge of EDGES) {
    const room = beside[edge];
    set("", { [`safe-${edge}`]: safe[edge], [`pad-${edge}`]: room + (cover ? 0 : geometry.safeArea[edge]), [`beside-${edge}`]: room > 0 ? room : undefined });
  }
  // The half of an open foldable's glass that is not the page's once it is folded, as an `inset`; so it fades in there.
  if (geometry.fold !== null) {
    const { orientation } = geometry;
    const half = (orientation === "portrait" ? screen.width : screen.height) % 2 === 0 ? "50%" : "calc(50% - 0.5px)"; // from the page's edge on
    set("", { glass: { portrait: `0 0 0 ${half}`, landscape: `0 0 ${half} 0`, "landscape-secondary": `${half} 0 0 0` }[orientation] });
  }
  if (statusBar !== null) {
    const { paddingBottom, paddingTop, start, end, corner } = statusBar;
    set("status-", {
      height: statusBar.height,
      track: statusBar.trackWidth,
      "padding-bottom": paddingBottom,
      "padding-top": paddingTop,
      start,
      end,
      corner,
      // An island that grows between the two sides says so by --phone-sim-island-width.
      gap: end === undefined && cutout !== null ? `var(--phone-sim-island-width, ${px(cutout.width)})` : undefined,
    });
  }
  if (cutout !== null) {
    const { left: x, top: y, width, height, radius } = cutout;
    set("cutout-", { x, y, width, height, radius, left: anchored(x, width, screen.width), top: anchored(y, height, screen.height) });
  }
  if (homeIndicator !== null) {
    const { width, height, offset } = homeIndicator;
    set("home-", { width, height, offset });
  }
  if (band !== null) {
    const [body, slice] = bodyImage(geometry, band);
    const edge = geometry.bezelWidth;
    set("", {
      metal: band.finish.metal,
      back: band.finish.back,
      shine: shineOf(band.finish.metal),
      "metal-width": band.metal,
      curve: corners.map((corner) => px(CIRCLE * (corner - edge) + edge)).join(" "),
      body,
      slice: String(slice),
    });
  }
  return vars;
}

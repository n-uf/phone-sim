// The body's band as one picture: what the light of `./3d` makes of its metal, seen from the front. Fitted to that body's
// own light, so that a change of weight shows no other phone.
import type { PhoneBand, PhoneGeometry } from "./geometry.js";

const short = (value: number): number => Math.round(value * 100) / 100;

/** The sides in their order, clockwise. */
export const EDGES = ["top", "right", "bottom", "left"] as const;

/** Where a corner's Bézier handles lie, for the superellipse of `./3d` (exponent 2.45): this far from the corner, in radii. */
const HANDLE = 0.324;

/** How dark each fifth of the metal is, from the outside in, how far a side's light reaches into the corners, in radii, and its gradient. */
const SIDES = [
  [[0.5, 0.25, 0.45, 0.11, 0.56], 0.36, ""],
  [[0.44, 0.51, 0.26, 0.27, 0.67], 0.36, "x2='0' y2='1'"],
  [[0.56, 0.63, 0.29, 0.68, 0.57], 0.36, "x1='1' x2='0'"],
  [[0.88, 0.88, 0.83, 0.78, 0.55], 0.8, "x2='0' y1='1'"],
] as const;

/** How many edges further on each orientation has the phone's top. */
const TURNS = { portrait: 0, landscape: 3, "landscape-secondary": 1 } as const;

const channels = (hex: string): number[] => (hex.length < 5 ? hex.replace(/\w/g, "$&$&") : hex).slice(1).match(/../g)?.map((two) => parseInt(two, 16)) ?? [];

/** The metal where the light falls on it, and mixed with `white` where it glints. The picture mostly darkens it, so a change of finish can glide. */
export function shineOf(metal: string, white = 0): string {
  const rgb = channels(metal);
  const gain = Math.min(1.7, 250 / Math.max(1, ...rgb)) * (1 - white);
  return `#${rgb.map((c) => Math.round(c * gain + 255 * white).toString(16).padStart(2, "0")).join("")}`;
}

/**
 * The picture for `border-image`, 3 px larger than the body on every side for the buttons, and its slice. It is square, as
 * long as the body's longer side: a turned phone then has the same corners in the same places, and one picture can fade
 * into the other. The sides are straight, so the slices bring them to their length.
 */
export function bodyImage(geometry: PhoneGeometry, band: PhoneBand): readonly [image: string, slice: number] {
  const { width, height, corners, bezelWidth, orientation } = geometry;
  const size = Math.max(width, height);
  const { metal } = band;
  const radius = Math.max(...corners);
  const ring = metal / 5;
  const shine = shineOf(band.finish.metal);
  // Bright metal mirrors more of the room, so the same shade is lighter on it.
  const depth = 1 + Math.min(1, Math.max(0, (Math.max(...channels(band.finish.metal)) - 130) / 90));
  const shade = (dark: number): number => short(dark ** depth);

  /** A corner's curve (top left, top right, bottom right, bottom left), `inset` px inside the body, clockwise. */
  const corner = (inset: number) => (r: number, i: number): string => {
    const near = Math.max(0, r - inset);
    const far = near * HANDLE;
    const at = (x: number, y: number): string => `${short(i % 3 ? size - inset - x : inset + x)} ${short(i > 1 ? size - inset - y : inset + y)}`;
    const points = [at(0, near), at(0, far), at(far, 0), at(near, 0)];
    if (i % 2) points.reverse();
    return `${points[0]}C${points.slice(1).join(" ")}`;
  };
  const outline = (inset: number): string => `M${corners.map(corner(inset)).join("L")}Z`;

  // The whole corner with the lines beside it, but no more than half the shorter side: opposite slices never overlap.
  const slice = Math.min(Math.ceil(radius) + 12, Math.min(width, height) / 2 + 3);
  const reach = slice - 3;
  const turn = TURNS[orientation];
  /** The buttons as lines `out` px outside the body, `more` px longer at both ends. */
  const buttons = (out: number, more: number): string =>
    band.buttons
      .map(({ edge, start, end }) => {
        const own = EDGES.indexOf(edge);
        const side = (own + turn) % 4;
        const along = side % 2 ? height : width;
        const turned = turn > 0 && own % 2 !== turn >> 1;
        const at = (part: number, by: number): string => {
          const real = (turned ? 1 - part : part) * along + (turned ? -by : by);
          const a = short(real + Math.min(1, Math.max(0, (real - reach) / Math.max(1, along - 2 * reach))) * (size - along));
          const b = short(side % 3 ? size + out : -out);
          return side % 2 ? `${b} ${a}` : `${a} ${b}`;
        };
        return `M${at(start, -more)}L${at(end, more)}`;
      })
      .join("");
  const path = (d: string, stroke: string, width: number, alpha = 1): string => d && `<path d='${d}' stroke='${stroke}' stroke-width='${short(width)}' stroke-opacity='${alpha}'/>`;

  const mark = radius + 6;
  // None on a side whose straight part is too short for them.
  const room = 2 * mark + 5;
  const marks = [mark, size - mark].map((a) => [0, size - metal].map((b) => (width > room ? `M${a} ${b}v${metal}` : "") + (height > room ? `M${b} ${a}h${metal}` : "")).join("")).join("");
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${size + 6}' height='${size + 6}' viewBox='-3 -3 ${size + 6} ${size + 6}' fill='none'>` +
    SIDES.map(([, fade, line], i) => `<linearGradient id='s${i}' gradientUnits='userSpaceOnUse' ${line.replace("1'", `${size}'`)}>${[metal, metal / 2 + radius * fade].map((at, k) => `<stop offset='${Math.round((at * 1000) / size) / 1000}' stop-opacity='${1 - k}'/>`).join("")}</linearGradient>`).join("") +
    // The light and the shadow in the corners, strongest in their middle.
    corners.map((_, i) => `<linearGradient id='c${i}' ${i % 2 ? "y2" : "y1"}='1'>${[0, 1, 0].map((o, k) => `<stop offset='${k / 2}' stop-color='${i > 1 ? "#000" : shineOf(band.finish.metal, 0.2)}' stop-opacity='${o}'/>`).join("")}</linearGradient>`).join("") +
    path(buttons(1.4, 1), "#000", 2.8) + path(buttons(1.4, 0), shine, 2.8) + path(buttons(1.4, 0), "#000", 2.8, shade(0.45)) + path(buttons(2.4, 0), shine, 0.8) +
    // Each side's shades along that side and its two corners only: without a graphics card a browser goes through every line
    // that comes near what it paints, with every picture. The lightest shade goes over the whole metal, and the darker ones
    // over their own fifths add only what is missing: side by side, two of them would let the metal shine through in every
    // pixel they share, which a small phone shows as dots.
    SIDES.map(([dark], i) => {
      const lay = (shades: number[], from: number, under: number): string => {
        const count = shades.length;
        if (!count) return "";
        const own = Math.min(...shades);
        const at = shades.indexOf(own);
        const inset = (from + count / 2) * ring;
        const bends = corners.map(corner(inset));
        const bend = `${bends[(i + 3) % 4]}L${bends[i]}`;
        // The bottom's reach further up than a small corner does, at a foldable's hinge.
        const up = size - radius;
        const line = path(i > 2 ? `M${short(size - inset)} ${up}L${bend}V${up}` : `M${bend}`, `url(#s${i})`, count * ring, short((own - under) / (1 - under)));
        return line + lay(shades.slice(0, at), from, own) + lay(shades.slice(at + 1), from + at + 1, own);
      };
      return lay(dark.map(shade), 0, 0);
    }).join("") +
    corners.map((r, i) => {
      const curve = (inset: number, light: number, width: number, alpha: number): string => path(`M${corner(inset * metal)(r, i)}`, `url(#c${light})`, width, alpha);
      return i > 1 ? curve(0.5, i, metal, 0.35) + curve(0.42, i - 2, ring * 1.4, 0.28) : curve(0.62, i, ring, 0.75);
    }).join("") +
    path(marks, "#777", 5, 0.25) +
    // A thin dark edge: without it the metal, which lies under the picture, shines out where the two are smoothed.
    path(outline(-0.1), "#000", 1, 0.6) +
    // The rim reaches a little under the glass, and catches a little light where it meets the metal.
    path(outline((metal + bezelWidth + 1.5) / 2), "#0d0d0d", bezelWidth - metal + 1.5) +
    path(outline(metal + 0.45), "#1f1f1f", 0.9) +
    "</svg>";
  return [`url('data:image/svg+xml, ${svg.replace(/'/g, "%22").replace(/#/g, "%23")}')`, slice];
}

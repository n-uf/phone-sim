// Where a flat DOM element lies in space, as the CSS matrix that puts it there, and back from a point of the window to
// a point of the element. The body's shader uses the same matrix and the same perspective. Pure; no DOM.
import { add, apply, dot, type Mat3, type Vec3 } from "./matrix.js";

/** A display of a solid part, in the part's own axes and units. */
export interface Face {
  readonly at: Vec3;
  /** `1` looks along +z, `-1` lies on the back, where its x axis runs the other way. */
  readonly out: 1 | -1;
  readonly w: number;
  readonly h: number;
}

/** The part of an element that lies on the face: its corner and size in the element's px. */
export interface Region {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** An element in space, in px from the phone's middle: its top left corner, its steps per CSS px, its unit normal. */
export interface Plane {
  readonly o: Vec3;
  readonly x: Vec3;
  readonly y: Vec3;
  readonly n: Vec3;
}

/**
 * The plane of an element whose `region` covers `face` of a part turned by `R`, scaled by `unit` px and moved by `T`.
 * The page is a quarter turned on the face when `quarter` is 1 or -1, so it is upright on a phone that lies on its side;
 * `lift` raises it, in the part's units.
 */
export function placePlane(R: Mat3, T: Vec3, unit: number, face: Face, region: Region, quarter = 0, lift = 0): Plane {
  const n = apply(R, [0, 0, face.out]);
  const [across, along] = quarter === 0 ? [face.w, face.h] : [face.h, face.w];
  const c = quarter === 0 ? 1 : 0;
  const kx = (unit * across) / region.w;
  const ky = (unit * along) / region.h;
  const x = apply(R, [face.out * c * kx, quarter * kx, 0]);
  const y = apply(R, [-face.out * quarter * ky, c * ky, 0]);
  const middle = add(add(T, apply(R, face.at), unit), n, lift * unit);
  return { o: add(add(middle, x, -region.x - region.w / 2), y, -region.y - region.h / 2), x, y, n };
}

/** Whether the viewer, `depth` px in front of the phone's middle, sees the plane's front. */
export const faces = ({ o, n }: Plane, depth: number): boolean => dot(n, [-o[0], -o[1], depth - o[2]]) > 0;

/**
 * The plane as CSS for an element whose own top left corner, its `transform-origin`, is at `from`, px from the middle.
 * The perspective is multiplied in and no depth is left: with the `perspective` property a real Firefox window drew the
 * page flat while the phone was being turned, and this way there is nothing for a browser to lose.
 */
export function toMatrix3d({ o, x, y }: Plane, depth: number, from: readonly [number, number]): string {
  const near = 1 - o[2] / depth;
  // Everything is seen from the phone's middle, so what is far moves towards it: hence the share of `from`.
  const column = (v: Vec3): string => {
    const far = -v[2] / depth / near;
    return `${v[0] / near - from[0] * far},${v[1] / near - from[1] * far},0,${far}`;
  };
  return `matrix3d(${column(x)},${column(y)},0,0,1,0,${o[0] / near - from[0]},${o[1] / near - from[1]},0,1)`;
}

/** Where the element's point (px, py) appears, in px from the phone's middle. */
export function project({ o, x, y }: Plane, depth: number, px: number, py: number): readonly [number, number] {
  const p = add(add(o, x, px), y, py);
  const k = depth / (depth - p[2]);
  return [p[0] * k, p[1] * k];
}

/** The element's point that appears at (X, Y): the inverse of {@link project}. Not finite for a plane seen edge on. */
export function unproject({ o, x, y }: Plane, depth: number, X: number, Y: number): readonly [number, number] {
  const line = (at: number, i: 0 | 1): Vec3 => [x[i] * depth + at * x[2], y[i] * depth + at * y[2], at * (depth - o[2]) - o[i] * depth];
  const [a, b, c] = line(X, 0);
  const [d, e, f] = line(Y, 1);
  const det = a * e - b * d;
  return [(c * e - b * f) / det, (a * f - c * d) / det];
}

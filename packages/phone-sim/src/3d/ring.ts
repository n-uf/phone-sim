// The ring of light round the phone's foot: where it lies, and where a point of it appears. Pure; no DOM.
import { apply, mul, rotate, type Mat3, type Vec3 } from "./matrix.js";

/** How far it stands off the phone's sides, its least radius, its height and its near edge under the foot, in the body's units. */
const OFF = 67;
const LEAST = 228;
const TALL = 40;
const BELOW = 188;
/** It leans towards the viewer by this many degrees, whatever the phone does. */
const LEAN = -5;

export interface Ring {
  /** Puts a cylinder of radius 1 and height 1 in its place. */
  readonly R: Mat3;
  readonly T: Vec3;
  /** Half its width as it is seen, and how far its near edge lies under the phone's middle, in px. */
  readonly reach: readonly [number, number];
  /** Where a point of its wall appears, px from the phone's middle: `degrees` to the right of the viewer, `y` from 0 at its top to 1. */
  at(degrees: number, y: number): readonly [number, number];
}

/**
 * The ring for a phone that is `wide` to each side of its middle and stands `foot` below it, turned by `yaw`. Its near
 * edge keeps its distance to the foot however wide the ring is, so nothing under it has to give way.
 */
export function ringOf(wide: number, foot: number, yaw: number, unit: number, depth: number): Ring {
  const r = Math.max(wide + OFF, LEAST) * unit;
  const tall = TALL * unit;
  const edge = (foot + BELOW) * unit;
  const lean = rotate(0, LEAN);
  const front = apply(lean, [0, tall, r]);
  const T: Vec3 = [0, (edge * (depth - front[2])) / depth - front[1], 0];
  const size = [r, tall, r];
  return {
    R: mul(lean, rotate(1, yaw)).map((v, i) => v * size[i % 3]) as unknown as Mat3,
    T,
    reach: [r / Math.sqrt(1 - (r / depth) ** 2), edge],
    at(degrees, y) {
      const a = (degrees * Math.PI) / 180;
      const p = apply(lean, [r * Math.sin(a), y * tall, r * Math.cos(a)]);
      const k = depth / (depth - p[2]);
      return [p[0] * k, (p[1] + T[1]) * k];
    },
  };
}

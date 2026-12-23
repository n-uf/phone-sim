// Two rigid halves on one hinge. The hinge is the y axis and the inner faces lie on z = 0, so flat halves meet in one
// sheet and closed ones lie face to face. Pure; no DOM.
import { apply, rotate, type Mat3, type Vec3 } from "./matrix.js";

export interface Hinge {
  /** The turn of the left half, the right half and the spine between them. */
  readonly turns: readonly [Mat3, Mat3, Mat3];
  /** Moves the folded phone's middle back to the origin. */
  readonly shift: Vec3;
  /** Its extent across the hinge, seen from the front. */
  readonly width: number;
}

/**
 * The halves (each `w` wide) at `fold` degrees between them: 180 is flat, 0 closed. `bias` shares the fold out: at 0
 * both halves turn alike, at 1 the right one stays and the left one takes it all, and past 1 both turn over the left.
 */
export function hinge(fold: number, bias: number, w: number): Hinge {
  const phi = 180 - fold;
  const angle = (phi * (1 + bias)) / 2;
  const left = rotate(1, angle);
  const right = rotate(1, angle - phi);
  const a = apply(left, [-w, 0, 0]);
  const b = apply(right, [w, 0, 0]);
  const ends = (i: 0 | 2): readonly [number, number] => [Math.min(a[i], b[i], 0), Math.max(a[i], b[i], 0)];
  const [x0, x1] = ends(0);
  const [z0, z1] = ends(2);
  return { turns: [left, right, rotate(1, angle - phi / 2)], shift: [-(x0 + x1) / 2, 0, -(z0 + z1) / 2], width: x1 - x0 };
}

/**
 * The bias a fold suits, for a phone held upright (`quarter` 0), on its side with the left half below (-1) or with it
 * above (1). Upright, both halves close alike and then the left one lies down on the right one. On its side the lower
 * half lies in front of the other; folded further with the left half above, the phone stands on its two free edges.
 */
export function biasOf(fold: number, quarter: number): number {
  const shut = Math.min(1, Math.max(0, (99 - fold) / 99));
  if (quarter === 0) return shut * shut * (3 - 2 * shut);
  if (quarter > 0) return fold < 90 ? 180 / (180 - fold) : -0.62;
  return 0.62 + 0.38 * shut;
}

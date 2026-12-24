// What of the body lies under a point of the picture, and where its torch is. Everything is asked in the body's own axes,
// so it holds at every angle and fold. Pure; no DOM.
import { add, apply, dot, type Mat3, type Vec3 } from "./matrix.js";
import { CORNER } from "./mesh.js";
import { torchOf, type PhoneModel } from "./models.js";

/** A part of the body that can be tapped: the torch, the cameras and the plate under them, the rest of the back, the edge. */
export type PhoneTapPart = "torch" | "camera" | "back" | "side";

/** The body as it was drawn: its solid parts' turns, where it stands, px to its unit, and how far away the viewer is. */
export interface Drawn {
  readonly model: PhoneModel;
  readonly turns: readonly Mat3[];
  readonly T: Vec3;
  readonly unit: number;
  readonly depth: number;
}

/** A torch is found this close to its middle at least, and this close where there is no camera, in px of the screen. */
const CLOSE = 12;
const NEAR = 24;
/** How much of the metal around the glass one sees from the front, in the body's units. */
const RIM = 7;

/** Where the torch appears, px from the phone's middle, and its radius there; `null` without one and from the front. */
export function torchSeen({ model, turns, T, unit, depth }: Drawn): readonly [x: number, y: number, r: number] | null {
  const torch = torchOf(model);
  if (torch === null) return null;
  const R = turns[model.folds ? 1 : 0]; // the last of the halves
  const p = add(T, apply(R, torch[0]), unit);
  if (dot(apply(R, [0, 0, -1]), add([0, 0, depth], p, -1)) <= 0) return null;
  const k = depth / (depth - p[2]);
  return [p[0] * k, p[1] * k, torch[1] * unit * k];
}

/** How far a point is outside a rounded box around (0, 0); negative inside. */
function outside(x: number, y: number, hw: number, hh: number, r: number): number {
  const [qx, qy] = [Math.abs(x) - hw + r, Math.abs(y) - hh + r];
  return (qx < 0 || qy < 0 ? Math.max(qx, qy) : (qx ** CORNER + qy ** CORNER) ** (1 / CORNER)) - r;
}

/** The part at (X, Y), px from the phone's middle; `null` beside the body and on its glass. `px` is one of the screen's. */
export function partAt(X: number, Y: number, drawn: Drawn, px = 1): PhoneTapPart | null {
  const { model, turns, T, unit, depth } = drawn;
  const { folds, w, h, d, r, plate, lens } = model;
  const last = folds ? 1 : 0;
  let nearest = Infinity;
  let part: PhoneTapPart | null = null;
  let behind = true; // whether what is there is the part with the cameras
  let onLens = false;
  for (let i = 0; i <= last; i++) {
    // The line of sight in the part's own axes: from the viewer through the point.
    const back = [0, 3, 6, 1, 4, 7, 2, 5, 8].map((k) => turns[i][k] / unit) as unknown as Mat3;
    const middle: Vec3 = folds ? [(i - 0.5) * w, 0, -d / 2] : [0, 0, 0];
    const eye = add(apply(back, add([0, 0, depth], T, -1)), middle, -1);
    const way = apply(back, [X, Y, -depth]);
    let [enter, leave, axis] = [-Infinity, Infinity, 0];
    [w, h, d].forEach((size, a) => {
      const [near, far] = [-0.5, 0.5].map((side) => ((way[a] < 0 ? -side : side) * size - eye[a]) / way[a]);
      if (near > enter) [enter, axis] = [near, a];
      leave = Math.min(leave, far);
    });
    const at = add(eye, way, enter);
    // Towards the hinge a half has neither round corners nor an edge.
    const edge = outside(folds ? Math.max(0, i === 0 ? -at[0] : at[0]) : at[0], at[1], w / 2, h / 2, r);
    if (enter < Math.min(leave, nearest) && (axis !== 2 || edge < 0)) {
      nearest = enter;
      behind = i === last;
      // Around the glass, also around the cover, the metal is the edge.
      part = axis === 2 && at[2] < 0 && behind ? "back" : axis !== 2 || edge > -RIM ? "side" : null;
    }
    if (i === last && way[2] > 0) {
      // The plate and the cameras stand out of the back.
      const t = (-d / 2 - plate[5] - eye[2]) / way[2];
      const p = add(eye, way, t);
      const [bx, by] = [w / 2 - p[0], h / 2 + p[1]]; // seen from behind
      onLens = t < nearest && lens.some(([lx, ly, lr]) => Math.hypot(bx - lx, by - ly) < lr);
      if (onLens || (t < nearest && outside(bx - plate[0], by - plate[1], plate[2], plate[3], plate[4]) < 0)) {
        part = "camera";
        behind = true;
      }
    }
  }
  const torch = behind ? torchSeen(drawn) : null;
  if (torch === null) return part;
  const off = Math.hypot(X - torch[0], Y - torch[1]);
  return off < Math.max((onLens ? CLOSE : NEAR) * px, torch[2]) ? "torch" : part;
}

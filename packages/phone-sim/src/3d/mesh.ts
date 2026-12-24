// The body's triangles. Everything solid is one primitive: a rounded outline swept along a profile. Pure; no DOM.
import { torchOf, type PhoneModel } from "./models.js";
import { apply, rotate, type Vec3 } from "./matrix.js";

// What a vertex is made of; the shader tells them apart by these numbers.
const metal = 0;
const glass = 1;
const back = 2;
const lens = 3;
const flash = 5;
const black = 6;
const light = 10;
const bloom = 12;

/** The outline's corner exponent: 2 is a circle, higher runs into the straight side more gently. */
export const CORNER = 2.45;
/** Steps around a corner, and around the ring. */
const STEPS = 18;
const RING = 120;
/** How far the torch's light reaches over the back. */
export const BLOOM = 170;
/** Numbers per vertex: position, normal, place on its own slab, material. */
export const STRIDE = 9;
/** Triangles smaller than this (px²) are left out: a sharp corner folds its steps into one point. */
const SMALLEST = 1e-3;

/** A mesh, and where each part that turns on its own starts in `indices` and how many it has. */
export interface MeshData {
  readonly vertices: Float32Array;
  readonly indices: Uint32Array;
  readonly parts: readonly (readonly [start: number, count: number])[];
}

/** The corner radii on the +x and on the -x side. */
type Radius = readonly [number, number];
/** One step of a profile: inset, z, the normal's share outwards and along z, material. `null` starts a new surface. */
type Ring = readonly [inset: number, z: number, out: number, nz: number, material: number] | null;
/** Puts a slab somewhere else: a point and its normal. */
type Place = (point: Vec3, normal: Vec3) => readonly [Vec3, Vec3];

const QUADRANTS = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
/** Points around an outline. */
const AROUND = 4 * (STEPS + 1);

/** Points around a rounded box, each with its outward normal. */
function outline(hw: number, hh: number, r: Radius, inset: number): (readonly [number, number, number, number])[] {
  return QUADRANTS.flatMap(([qx, qy], corner) => {
    const own = r[qx > 0 ? 0 : 1] - inset;
    const rr = own < 0.05 ? 0 : Math.min(own, hw, hh);
    const e = Math.abs(hw - hh) < 0.5 && rr >= hw - 0.5 ? 2 : CORNER;
    return Array.from({ length: STEPS + 1 }, (_, i) => {
      const t = ((corner + i / STEPS) * Math.PI) / 2;
      const x = Math.abs(Math.cos(t)) ** (2 / e);
      const y = Math.abs(Math.sin(t)) ** (2 / e);
      return [qx * (hw - rr + rr * x), qy * (hh - rr + rr * y), qx * x ** (e - 1), qy * y ** (e - 1)] as const;
    });
  });
}

/** A quarter round of `rx` × `rz` from a face at `z` into a side (`out`), or from the side into the face. */
const round = (z: number, up: 1 | -1, rx: number, rz: number, steps: number, out: boolean): Ring[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const t = ((out ? i : steps - i) / steps) * (Math.PI / 2);
    return [rx * (1 - Math.sin(t)), z - up * rz * (1 - Math.cos(t)), Math.sin(t) / rx, (up * Math.cos(t)) / rz, metal];
  });

/**
 * The whole phone: one part for a slab; the left half, the right half and the spine for a foldable. The last two parts
 * are light: the ring, and the torch's bloom, which is empty for a phone without one.
 */
export function buildMesh(model: PhoneModel): MeshData {
  const { folds, w, h, d, r: radius, hr, ef, eb, plate, lens: cameras, flash: lamp, lidar, panel, buttons } = model;
  const vertices: number[] = [];
  const indices: number[] = [];
  const starts: number[] = [];
  const [hw, hh] = [w / 2, h / 2];

  const triangle = (a: number, b: number, c: number): void => {
    const side = (to: number, k: number): number => vertices[to * STRIDE + k] - vertices[a * STRIDE + k];
    const cross = (i: number, j: number): number => side(b, i) * side(c, j) - side(b, j) * side(c, i);
    if (Math.hypot(cross(1, 2), cross(2, 0), cross(0, 1)) > 2 * SMALLEST) indices.push(a, b, c);
  };
  /** Sweeps an outline of half size `sw` × `sh` around (x, y) along `rings`, and closes the last one with a flat face. */
  const slab = (x: number, y: number, sw: number, sh: number, r: Radius, rings: readonly Ring[], place?: Place): void => {
    if (sw < 1.5 || sh < 1.5) return; // a part this phone has not
    const last = rings[rings.length - 1];
    let before = -1;
    // The face is one more ring with the normal along z, and one that has shrunk to its middle.
    [...rings, null, last, last].forEach((ring, step) => {
      if (ring === null) {
        before = -1;
        return;
      }
      const face = step - rings.length; // 1 and 2 for the face
      const [inset, z, out, nz, material] = ring;
      const start = vertices.length / STRIDE;
      for (const [px, py, nx, ny] of outline(Math.max(sw - inset, 0.01), Math.max(sh - inset, 0.01), r, inset)) {
        const k = face > 1 ? 0 : 1;
        const l = Math.hypot(nx, ny);
        let at: Vec3 = [px * k + x, py * k + y, z];
        let n: Vec3 = face > 0 ? [0, 0, nz] : [(nx / l) * out, (ny / l) * out, nz];
        if (place !== undefined) [at, n] = place(at, n);
        const size = material === flash ? sw : 1; // of the flash the shader wants to know how near the edge it is
        vertices.push(...at, ...n.map((v) => v / Math.hypot(...n)), (px * k) / size, (py * k) / size, material);
      }
      for (let j = 0; before >= 0 && j < AROUND; j++) {
        const k = (j + 1) % AROUND;
        triangle(before + j, start + j, before + k);
        triangle(before + k, start + j, start + k);
      }
      before = start;
    });
  };
  const disc = (x: number, y: number, r: number, rings: readonly Ring[]): void => slab(x, y, r, r, [r, r], rings);

  /** The metal band of a body centred on `x`, with its front face at `front`. */
  const band = (x: number, front: number, r: Radius): void => {
    const [fx, fz] = ef;
    const [bx, bz] = eb;
    slab(x, 0, hw, hh, r, [
      [fx + 1.2, front - 1.2, 0, 1, black], [fx, front - 0.6, 0, 1, black], null,
      ...round(front - 0.2, 1, fx, fz, 7, true), ...round(front - d, -1, bx, bz, 10, false),
    ]);
  };

  /** The back glass, the cameras and the buttons of a body centred on `x`. */
  const rear = (x: number, front: number): void => {
    const base = front - d;
    const right = x + hw; // seen from behind, x runs the other way

    const [top, inset, own] = panel;
    const pr = Math.max(own, radius - 2 * inset); // as round as the body's at least, where that is rounder than any phone's
    const tall = (h - inset - top) / 2;
    slab(x, top + tall - hh, hw - inset, tall, [pr, folds ? hr : pr], [[-0.6, base - 0.12, 1, 0, metal], [0, base - 0.35, 1, -0.6, metal], null, [0.2, base - 0.35, 0.5, -1, back], [1.4, base - 0.55, 0, -1, back]]);

    const [plx, ply, plw, plh, plr, high] = plate;
    const f = Math.min(7, high * 0.55);
    const deck = base - high;
    slab(right - plx, ply - hh, plw, plh, [plr, plr], [
      [-f, base - 0.12, 0, -1, metal], [-0.6 * f, base - 0.1 * f, 0.4, -0.9, metal], [-0.1 * f, base - 0.6 * f, 0.9, -0.4, metal], [0, base - f, 1, 0, metal],
      ...round(deck, -1, f, f, 6, false),
    ]);
    for (const [lx, ly, r] of cameras) {
      const k = r / 45;
      disc(right - lx, ly - hh, r, [
        [-2.2 * k, deck - 0.15, 0.3, -1, metal], [-0.8 * k, deck - 0.8 * k, 0.8, -0.6, metal], [0, deck - 3 * k, 1, 0, metal], [0, deck - 7 * k, 1, 0, metal],
        [0.8 * k, deck - 9 * k, 0.75, -0.7, metal], [2.8 * k, deck - 10 * k, 0, -1, metal], [4.4 * k, deck - 10 * k, 0, -1, metal], null,
        [4.4 * k, deck - 10 * k, -1, -0.3, black], [5.6 * k, deck - 9 * k, -1, -0.3, black], null, [5.6 * k, deck - 9.2 * k, 0, -1, lens],
      ]);
    }
    for (const [[sx, sy, r], material] of [[lamp, flash], [lidar, black]] as const) {
      const z = Math.abs(sy - ply) > plh || Math.abs(sx - plx) > plw ? base - 0.5 : deck;
      disc(right - sx, sy - hh, r, [[-0.8, z - 0.25, 0, -1, material]]); // the shader draws the flash's dark edge
    }

    const middle = front - ef[1] - (d - ef[1] - eb[1]) / 2;
    const bw = Math.min(8.6, d * 0.19);
    for (const [edge, along, long, high] of buttons) {
      // On its way from one side to another, between two phones, a button sinks into the body and comes out there.
      const side = Math.round(edge) || 1;
      const out = Math.abs(1 - 2 * Math.abs(edge - Math.round(edge)));
      const [half, height] = [long * out, high * out];
      const place: Place =
        side > 1
          ? (q, n) => [[x - hw + q[1], (2 * side - 5) * (hh + q[2]), q[0] + middle], [n[1], (2 * side - 5) * n[2], n[0]]]
          : (q, n) => [[x + side * (hw + q[2]), q[1] - hh, q[0] + middle], [side * n[2], n[1], n[0]]];
      const e = Math.min(1.8, Math.max(height, 0.4));
      slab(0, along, bw + 1.1, half + 1.1, [9, 9], [[0, 0.12, 0, 1, black]], place);
      slab(0, along, bw, half, [9, 9], [[0, 0, 1, 0, metal], [0, height - e + 0.2, 1, 0.1, metal], [e * 0.35, height - e * 0.3 + 0.2, 0.7, 0.7, metal], [e, height + 0.2, 0, 1, metal]], place);
    }
  };

  const part = (): void => void starts.push(indices.length);
  // The front glass stays a little inside the body's outline.
  const g = ef[0] + 0.9;
  part();
  if (!folds) {
    const whole: Radius = [radius, radius];
    slab(0, 0, hw, hh, whole, [[g, d / 2, 0, 1, glass]]);
    band(0, d / 2, whole);
    rear(0, d / 2);
  } else {
    // The inner faces lie on z = 0 and the hinge on x = 0, so flat halves meet in one sheet of glass.
    const inner = (side: 1 | -1): void =>
      slab((side * (w - g)) / 2, 0, (w - g) / 2, hh - g, side < 0 ? [0, radius - g] : [radius - g, 0], [[0, 0, 0, 1, glass]]);
    inner(-1);
    band(-hw, 0, [hr, radius]);
    slab(-hw, 0, hw, hh, [hr, radius], [[3, -d - 0.1, 0.6, -0.8, glass], [3.4, -d - 0.35, 0, -1, glass]]);
    part();
    inner(1);
    band(hw, 0, [radius, hr]);
    rear(hw, 0);
    part();
    slab(0, 0, d * 0.92, hh - 1.2, [3, 3], [[0, -2, 1, 0, metal], ...round(-11, -1, 9, 7, 6, false)]);
  }
  // The ring: the wall of a cylinder of radius 1 and height 1, with its angle and its height for the shader.
  part();
  for (let i = 0; i <= RING; i++) {
    const t = (i * 360) / RING;
    const [x, , z] = apply(rotate(1, t), [0, 0, 1]);
    const at = vertices.length / STRIDE;
    for (const y of [0, 1]) vertices.push(x, y, z, x, 0, z, t, y, light);
    if (i > 0) indices.push(at - 2, at - 1, at, at, at - 1, at + 1);
  }
  // The torch's bloom: a sheet close over it, which the cameras stand out of, with its own axes for the shader.
  part();
  const torch = torchOf(model);
  if (torch !== null) {
    const [[tx, ty, tz]] = torch;
    const at = vertices.length / STRIDE;
    for (const [x, y] of QUADRANTS) vertices.push(tx + x * BLOOM, ty + y * BLOOM, tz - 1.2, 0, 0, -1, x, y, bloom);
    indices.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices), parts: starts.map((start, i) => [start, (starts[i + 1] ?? indices.length) - start]) };
}

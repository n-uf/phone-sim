// Every phone as a list of numbers. Nothing here asks which phone it draws, only whether it is one slab or two halves on
// a hinge. Lengths are CSS px at 460 ppi and 3x: 6.037 to the millimetre. Pure; no DOM.
import type { DevicePreset } from "../core/types.js";
import type { Vec3 } from "./matrix.js";

/** A display, in the body's units: its size and its corner radii away from the hinge and at it. */
export interface Display {
  readonly w: number;
  readonly h: number;
  readonly r: number;
  readonly hr: number;
  /** The body's units per CSS px of the page. */
  readonly q: number;
}

/** Middle and radius. */
type Spot = readonly [x: number, y: number, r: number, ...rest: number[]];

/** A phone. Places on the back are seen from the back: px from its left and from the top. */
export interface PhoneModel {
  /** Whether it folds: every length below is then that of one half, and the left one has `cover` on its back. */
  readonly folds: boolean;
  /** Width, height, depth and corner radius, and the radius at the hinge. */
  readonly w: number;
  readonly h: number;
  readonly d: number;
  readonly r: number;
  readonly hr: number;
  /** How far the front and back edges are rounded: into the face, and along the depth. */
  readonly ef: readonly [number, number];
  readonly eb: readonly [number, number];
  readonly inner: Display;
  readonly cover: Display;
  /** The camera plate: middle, half width, half height, radius, height above the back. */
  readonly plate: readonly [x: number, y: number, hw: number, hh: number, r: number, z: number];
  /** Cameras, flash and sensor: middle and radius. A radius under 1 is not drawn. */
  readonly lens: readonly (Spot)[];
  readonly flash: Spot;
  readonly lidar: Spot;
  /** The back glass: its top, its inset at the other edges, its radius. */
  readonly panel: readonly [number, number, number];
  /** Buttons: side (-1 left, 1 right, 2 top, 3 bottom), middle, half length, height. */
  readonly buttons: readonly (readonly [side: number, at: number, half: number, height: number])[];
}

const MM = 6.037;
const display = (w: number, h: number, r: number, hr = r, q = 1): Display => ({ w: w * q, h: h * q, r: r * q, hr, q });
const flank = (k: number): PhoneModel["buttons"] => [[-1, 205 * k, 20, 2.6], [-1, 291 * k, 33, 2.6], [-1, 377 * k, 33, 2.6], [1, 334 * k, 53, 2.6], [1, 602 * k, 50, 0.5]];

/** A phone of `size` in mm, one half of it if it folds. */
function phone(
  [w, h, d]: Vec3, r: number, ef: PhoneModel["ef"], eb: PhoneModel["eb"], inner: Display,
  plate: PhoneModel["plate"], lens: PhoneModel["lens"], flash: Spot, lidar: Spot, panel: PhoneModel["panel"], buttons: PhoneModel["buttons"], hr = r, cover = inner,
): PhoneModel {
  return { folds: cover !== inner, w: w * MM, h: h * MM, d: d * MM, r, hr, ef, eb, inner, cover, plate, lens, flash, lidar, panel, buttons };
}

const PRO = phone(
  [71.9, 150, 8.75], 80, [5.4, 8], [17, 17], display(402, 874, 64),
  [217, 134, 203, 117, 62, 13], [[79, 81, 45], [79, 189, 45], [180, 135, 45]], [364, 78, 17], [364, 190, 17], [262, 11, 58], flank(1),
);
/** What a preset with nothing known about its body gets: no cameras, a back glass all over. */
const NONE = [0, 0, 0, 0, 0, 0] as const;
const PLAIN: PhoneModel = { ...PRO, plate: NONE, lens: [NONE, NONE, NONE], flash: NONE, lidar: NONE, panel: [8, 8, 66] };

const MODELS: Readonly<Record<string, PhoneModel | undefined>> = {
  "iphone-18-pro": PRO,
  "iphone-18-pro-max": phone(
    [78, 163.4, 8.75], 80, [5.4, 8], [17, 17], display(440, 956, 64),
    [235.5, 138, 221, 121, 62, 13], [[81, 83, 46], [81, 195, 46], [186, 139, 46]], [398, 80, 18], [398, 196, 18], [271, 11, 58], flank(1.075),
  ),
  "iphone-air": phone(
    [74.7, 156.2, 5.64], 80, [5.4, 7], [6, 7], display(420, 912, 64),
    [225.5, 74, 205, 50, 50, 9], [[74, 74, 41], [74, 74, 0], [74, 74, 0]], [352, 74, 15], [352, 74, 0], [6, 6, 74], flank(1.03),
  ),
  android: phone(
    [71.8, 155, 8.2], 47, [4, 5], [7, 8], display(412, 915, 36),
    [76, 164, 47, 134, 47, 10], [[76, 76, 36], [76, 164, 36], [76, 252, 36]], [160, 76, 13], [160, 118, 8], [6, 6, 41],
    [[1, 210, 0, 0], [1, 262, 48, 2.6], [1, 262, 48, 2.6], [1, 392, 30, 2.6], [1, 602, 0, 0]],
  ),
  "iphone-duo": phone(
    [82.3, 117.8, 5.2], 74, [4.4, 6], [5, 7], display(475.5, 669, 58, 0),
    [178, 84, 150, 52, 52, 10], [[84, 84, 43], [180, 84, 43], [84, 84, 0]], [266, 100, 11], [266, 68, 7], [5, 5, 69],
    [[2, 261, 34, 2.4], [2, 341, 35, 2.4], [1, 256, 57, 2.4], [1, 582, 57, 0.6]], 7, display(466, 678, 56, 9),
  ),
};

/** The glass as the frame lays it out, upright: CSS px, and whether it is a foldable's cover. */
export interface Glass {
  readonly w: number;
  readonly h: number;
  readonly r: number;
  readonly cover: boolean;
}

/** What a preset's `body3d` may hold for a back of its own, in the body's units, as a {@link PhoneModel} has it. */
type Back = Partial<Pick<PhoneModel, "plate" | "lens" | "flash" | "lidar" | "panel">>;

/** The back of `m` on a body `k` times as wide. */
const rearOf = ({ plate, lens, flash, lidar, panel }: PhoneModel, k: number): Required<Back> => walk({ plate, lens, flash, lidar, panel }, undefined, (v) => v * k);

/** The body a preset describes: its outline, buttons and cover from `body`, the rest from `body3d` or `like`. */
function described(like: PhoneModel, { width, height, cornerRadius, body, body3d }: DevicePreset): PhoneModel {
  const { depth, ...back } = { ...body3d } as { readonly depth?: number } & Back;
  const cover = body?.cover;
  // A foldable's two displays are equally tall; the inner one's px are as large as that makes them.
  const [m, halves, q] = cover ? [MODELS["iphone-duo"] as PhoneModel, 2, cover.height / height] : [like, 1, 1];
  const w = body ? (body.width * q) / halves : m.w;
  const inner = display(width / halves, height, cornerRadius, cover ? 0 : cornerRadius, q);
  return {
    ...m, ...rearOf(like, w / like.w), panel: m.panel, ...back, d: depth ? depth * q : m.d,
    ...(back.lens && { lens: like.lens.map((_, i) => back.lens?.[i] ?? NONE) }),
    ...(body && {
      w, h: body.height * q, r: body.cornerRadius * q, hr: cover ? m.hr : body.cornerRadius,
      inner, cover: cover ? display(cover.width, cover.height, cover.cornerRadius ?? cornerRadius, cover.hingeRadius) : inner,
      // As many as any phone of the kind has, so one can be mixed into another. A foldable's top ones are on its right half.
      buttons: m.buttons.map((_, i) => {
        const { edge, offset, length } = body.buttons?.[i] ?? { edge: "right", offset: 0, length: 0 };
        const side = { left: -1, right: 1, top: 2, bottom: 3 }[edge];
        return [side, (offset + length / 2) * q - (side > 1 ? w * (halves - 1) : 0), (length / 2) * q, length && 2.6] as const;
      }),
    }),
  };
}

/**
 * The phone for a preset, around the glass the frame really has: a frame clamped by a narrow container gets a body
 * stretched to fit. The rim keeps its width. `own` is the preset itself, which describes a phone that isn't listed.
 */
export function modelOf(preset: string, glass: Glass, own?: DevicePreset): PhoneModel {
  const like = /^iphone(-max|-notch)?$/.test(preset) ? PRO : PLAIN;
  const m = MODELS[preset] ?? (own === undefined ? like : described(like, own));
  const face = m.folds && glass.cover ? m.cover : m.inner;
  const dw = (glass.w * face.q) / (m.folds && !glass.cover ? 2 : 1) - face.w;
  const dh = glass.h * face.q - face.h;
  if (Math.abs(dw) < 3 && Math.abs(dh) < 3) return m; // borders are rounded to whole pixels
  const grow = (of: Display): Display => ({ ...of, w: of.w + dw, h: of.h + dh, ...(m.folds ? null : { r: glass.r, hr: glass.r }) });
  const r = m.folds ? m.r : m.r - m.inner.r + glass.r;
  return {
    ...m, w: m.w + dw, h: m.h + dh, r, hr: m.folds ? m.hr : r, inner: grow(m.inner), cover: grow(m.cover),
    ...rearOf(m, (m.w + dw) / m.w),
    buttons: m.buttons.map(([side, at, half, height]) => [side, (at * (m.h + dh)) / m.h, half, height]),
  };
}

/** The middle of the torch, which is the flash, in the axes of the part with the cameras, and its radius; `null` without one. */
export function torchOf({ folds, w, h, d, plate: [px, py, pw, ph, , high], flash: [x, y, r] }: PhoneModel): readonly [at: Vec3, r: number] | null {
  if (r < 1) return null;
  const off = Math.abs(x - px) > pw || Math.abs(y - py) > ph; // beside the plate
  return [[(folds ? w : w / 2) - x, y - h / 2, (folds ? -d : -d / 2) - (off ? 0 : high)], r];
}

/** `f` of every number in `a` and its fellow in `b`: numbers, lists and records of them; anything else is `b`'s. */
function walk<T>(a: T, b: T | undefined, f: (a: number, b: number) => number): T {
  if (typeof a === "number") return f(a, b as number) as T;
  if (Array.isArray(a)) return a.map((v, i) => walk(v, (b as unknown[] | undefined)?.[i], f)) as T;
  if (typeof a !== "object") return b as T;
  return Object.fromEntries(Object.entries(a as object).map(([key, v]) => [key, walk(v, (b as Record<string, unknown> | undefined)?.[key], f)])) as T;
}

/** `a` part of the way to `b`, which has the same shape. */
export const mix = <T>(a: T, b: T, t: number): T => walk(a, b, (x, y) => x + (y - x) * t);

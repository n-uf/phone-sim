// Three-dimensional arithmetic for the phone. Axes are CSS's: x right, y down, z towards the viewer. Pure; no DOM.

export type Vec3 = readonly [number, number, number];
/** A 3 × 3 matrix, row by row. */
export type Mat3 = readonly [number, number, number, number, number, number, number, number, number];

const RAD = Math.PI / 180;

/** `a · b`: turns by `b` first, then by `a`. */
export const mul = (a: Mat3, b: Mat3): Mat3 =>
  Array.from({ length: 9 }, (_, i) => {
    const row = i - (i % 3);
    const col = i % 3;
    return a[row] * b[col] + a[row + 1] * b[col + 3] + a[row + 2] * b[col + 6];
  }) as unknown as Mat3;

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** `m · v`. */
export const apply = (m: Mat3, v: Vec3): Vec3 => [0, 3, 6].map((i) => m[i] * v[0] + m[i + 1] * v[1] + m[i + 2] * v[2]) as unknown as Vec3;
/** `a + b · k`. */
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** A turn about the x (0), y (1) or z axis (2). */
export function rotate(axis: 0 | 1 | 2, degrees: number): Mat3 {
  const m = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const [j, k] = [(axis + 1) % 3, (axis + 2) % 3];
  m[j * 4] = m[k * 4] = Math.cos(degrees * RAD);
  m[k * 3 + j] = Math.sin(degrees * RAD);
  m[j * 3 + k] = -m[k * 3 + j];
  return m as unknown as Mat3;
}

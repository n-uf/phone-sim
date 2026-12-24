// Where the phone and its controls stand in the window, as plain sums. Two places: beside the words (0) and alone in the
// middle (1); on the way between them every number is mixed (./stage.ts). The first picture has the same sums in CSS, in
// src/components/stage/stage.css. Plain JS, so a test runs it with node.

/**
 * @typedef {object} Place
 * @property {number} gx the phone's middle, from the window's (px)
 * @property {number} gy
 * @property {number} k its scale
 * @property {number} shelf the postures' left edge, the fold's, and the right edges of tilt and finishes, from its middle
 * @property {number} fold
 * @property {number} tilt
 * @property {number} dots
 */

const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.max(lo, Math.min(hi, v));
export const mix = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ t) => a + (b - a) * t;
/** 0 before `from`, 1 after `to`, and a soft way between. */
export const smooth = (/** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ t) => {
  const x = clamp((t - from) / (to - from), 0, 1);
  return x * x * (3 - 2 * x);
};

/**
 * @param {0 | 1} view beside the words, or alone
 * @param {{ width: number, height: number }} stage
 * @param {{ width: number, height: number }} phone the frame's own box, the one it is going to have
 * @param {{ layers?: boolean }} [held] taken apart it needs more room
 * @returns {Place}
 */
export function plan(view, stage, phone, { layers = false } = {}) {
  const { width: W, height: H } = stage;
  const narrow = W < 1180;
  const w = phone.width + 40;
  const h = phone.height + 40;
  // Room for the switches above it, which a phone in the middle only reaches when it is wide or the window isn't.
  const low = view === 0 ? 72 : W < 1240 || w > h ? 64 : 0;
  const reach = view === 1 ? W / 2 : 0.29 * W;
  const free = view === 1 ? Math.min(W, 1256) - 400 : 0.58 * W - (narrow ? 210 : 290);
  // Under it the ring needs a part of the phone's own height, and the list of phones its own.
  const k = clamp(Math.min(free / (w * (layers ? 1.3 : 1.04)), (H - 96 - low) / (h + 236)), 0.2, 0.94);
  return {
    gx: view === 1 ? 0 : 0.21 * W,
    gy: low / 2 - (46 + 78 * k),
    k,
    shelf: Math.max(view === 1 ? -600 : -470, 14 - reach),
    fold: Math.max(view === 1 ? -500 : -384, (narrow ? 74 : 104) - reach),
    tilt: Math.min(view === 1 ? 500 : 427, reach - (narrow ? 70 : 92)),
    dots: Math.min(view === 1 ? 600 : 520, reach - 14),
  };
}

/** Every number of two places mixed. @param {Place} a @param {Place} b @param {number} t @returns {Place} */
export const between = (a, b, t) => /** @type {Place} */ (Object.fromEntries(Object.keys(a).map((name) => [name, mix(a[/** @type {keyof Place} */ (name)], b[/** @type {keyof Place} */ (name)], t)])));

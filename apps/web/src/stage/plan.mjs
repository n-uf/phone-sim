// Where the phone and its controls stand in the window, as plain sums. Two places: beside the words (0) and alone in the
// middle (1); on the way between them every number is mixed (./stage.ts). The first picture has the same sums in CSS, in
// src/components/stage/stage.css. Plain JS, so a test runs it with node.
//
// The controls get their places first, from the window and the words alone, and the phone takes what is left between them. So
// nothing lies on anything else, and no control moves because another phone was chosen.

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

/** Below this there is no room for the arcs between the words and the window's edge: the stylesheet hides them there. */
export const ARCS = 1024;
/** What stands beside the phone, from where its room ends: 14 px, an arc of 54, a gap, the postures or the finishes. */
const BESIDE = { wide: 158, narrow: 141, bare: 81 };
/** The controls keep this far from the window's edge, and this far from the words. */
const [EDGE, WORDS] = [14, 24];
/**
 * How much wider and higher than its flat box a phone looks, held at an angle: any way, taken apart, and the two ways in
 * which a foldable reaches out to the viewer.
 * @type {Record<string, readonly [number, number]>}
 */
const LOOKS = { layers: [1.3, 1.07], laptop: [1.36, 1], standing: [1.2, 1] };
const LOOK = /** @type {const} */ ([1.04, 1]);

/**
 * How far a phone may reach to either side of its middle, and how much its controls take beyond that.
 * @param {0 | 1} view
 * @param {number} width the stage's
 */
export function roomFor(view, width) {
  const beside = width >= 1180 ? BESIDE.wide : view === 1 || width >= ARCS ? BESIDE.narrow : BESIDE.bare;
  /** Where the words end: the column of src/styles/home.css. */
  const words = Math.max(0, (width - 1320) / 2) + 32 + Math.min(500, 0.37 * width);
  const side = view === 1 ? Math.min(width / 2, 628) : Math.min(0.29 * width, 0.71 * width - words - WORDS);
  return { reach: Math.min(487, side - beside - EDGE), beside, words };
}

/**
 * @param {0 | 1} view beside the words, or alone
 * @param {{ width: number, height: number }} stage
 * @param {{ width: number, height: number }} phone the frame's own box, the one it is going to have
 * @param {string} [held] the posture it is held in
 * @returns {Place}
 */
export function plan(view, stage, phone, held = "") {
  const { reach, beside } = roomFor(view, stage.width);
  const [wide, tall] = LOOKS[held] ?? LOOK;
  const w = phone.width + 40;
  const h = phone.height + 40;
  // Room for the switches above it, which a phone in the middle only reaches when it is wide or the window isn't.
  const low = view === 0 ? 72 : stage.width < 1240 || w > h ? 76 : 0;
  // Under it the ring needs a part of the phone's own height, and the list of phones its own.
  const k = clamp(Math.min((2 * reach) / (w * wide), (stage.height - 96 - low) / (h * tall + 236)), 0.2, 0.94);
  return { gx: view === 1 ? 0 : 0.21 * stage.width, gy: low / 2 - (46 + 78 * k), k, shelf: -reach - beside, fold: -reach - 68, tilt: reach + 68, dots: reach + beside };
}

/** On a narrow page: what the header takes above the phone, and the controls at each side. */
const [HEAD, SIDE] = [54, 62];
/** Under the phone its ring, in the frame's own px, and the ring's grip in the page's. */
const [RING, GRIP] = [207, 46];
/** How much of its height the words have, below all that. */
export const wordsIn = (/** @type {number} */ height) => clamp(height * 0.285, 186, 290);

/**
 * Where the phone stands on a narrow page: above the words, between the postures at the left and the finishes at the right.
 * @param {{ width: number, height: number }} stage
 * @param {{ width: number, height: number }} phone
 * @param {string} [held]
 * @param {{ top: number, bottom: number }} [edges] what the window's own edges take: a camera, a home bar
 * @returns {Place}
 */
export function planPocket(stage, phone, held = "", { top, bottom } = { top: 0, bottom: 0 }) {
  const [wide, tall] = LOOKS[held] ?? LOOK;
  const zone = stage.height - top - HEAD - GRIP - wordsIn(stage.height) - bottom;
  const k = clamp(Math.min((stage.width - 2 * SIDE) / (phone.width * wide), zone / (phone.height * tall + RING)), 0.2, 0.94);
  const edge = stage.width / 2 - 4;
  // The phone and its ring together in the middle of what there is.
  return { gx: 0, gy: top + HEAD + (zone - RING * k) / 2 - stage.height / 2, k, shelf: -edge, fold: -edge, tilt: edge, dots: edge };
}

/** Every number of two places mixed. @param {Place} a @param {Place} b @param {number} t @returns {Place} */
export const between = (a, b, t) => /** @type {Place} */ (Object.fromEntries(Object.keys(a).map((name) => [name, mix(a[/** @type {keyof Place} */ (name)], b[/** @type {keyof Place} */ (name)], t)])));

// What a finger's press does, as plain numbers: which way it may pan, which scroller takes it, how a flick runs on, how
// an end gives and springs back, and where a snapping scroller comes to rest. No DOM types here; the constants are
// measured on real touch (`playground/scripts/touch-compare.mjs`).

export type Axis = "x" | "y";
export interface Vec {
  readonly x: number;
  readonly y: number;
}

/** Travel (the page's CSS px) at which a press stops being a tap. */
export const SLOP = 15;
/** Travel (screen px) by which the mouse swipe has decided; the finger never decides earlier. */
export const SWIPE_FIRST = 8;

/** Whether a press that went `travel` in the page's px and `screen` on the screen is a drag. */
export const isDrag = (travel: Vec, screen: Vec): boolean =>
  Math.hypot(travel.x, travel.y) > SLOP && Math.hypot(screen.x, screen.y) >= SWIPE_FIRST;

/** The part of a drag's `travel` the slop took: the page scrolls by what is left. */
export function slopOf(travel: Vec): Vec {
  const share = SLOP / Math.max(Math.hypot(travel.x, travel.y), SLOP);
  return { x: travel.x * share, y: travel.y * share };
}

/** Whether a drag begins so slantwise that it goes both ways; else it stays on its main axis to the end. */
export function isSlanted({ x, y }: Vec): boolean {
  const [less, more] = [Math.abs(x), Math.abs(y)].sort((a, b) => a - b) as [number, number];
  return more < 1.25 * less;
}

// Panning: `touch-action` and `overscroll-behavior`.

/** One element from the pressed one outward, as far as scrolling goes. Room is in px, per direction the view can go. */
export interface Step {
  /** The computed `touch-action`; `auto` for an element it does not apply to. */
  readonly touchAction: string;
  /** Whether the element is a scroll container, which gives panning back to what is inside it. */
  readonly container: boolean;
  /** Room to scroll on each axis, towards the start (`-1`) and the end (`1`); `null` where it does not scroll. */
  readonly room: Readonly<Record<Axis, readonly [start: number, end: number] | null>>;
  /** Whether scrolling is handed on past this element's end, per axis (`overscroll-behavior` is `auto`). */
  readonly chains: Readonly<Record<Axis, boolean>>;
}

const WORDS: Readonly<Record<Axis, readonly [axis: string, start: string, end: string]>> = {
  x: ["pan-x", "pan-left", "pan-right"],
  y: ["pan-y", "pan-up", "pan-down"],
};

/** Whether one `touch-action` lets the view scroll along `axis` towards `sign`. */
export function permits(touchAction: string, axis: Axis, sign: number): boolean {
  const words = touchAction.split(" ");
  const [both, start, end] = WORDS[axis];
  return words.includes("auto") || words.includes("manipulation") || words.includes(both) || words.includes(sign < 0 ? start : end);
}

/** Whether every element from the pressed one to the nearest scroll container lets it pan that way. */
export function mayPan(steps: readonly Step[], axis: Axis, sign: number): boolean {
  for (const step of steps) {
    if (!permits(step.touchAction, axis, sign)) return false;
    if (step.container) break;
  }
  return true;
}

/**
 * The index of the scroller that takes a drag along `axis` towards `sign`: the innermost with room, each one at its end
 * handing on to the next unless its `overscroll-behavior` keeps it. With no room anywhere, the last one asked, which
 * can only give. `-1` when nothing scrolls on that axis.
 */
export function takerOf(steps: readonly Step[], axis: Axis, sign: number): number {
  let last = -1;
  for (let i = 0; i < steps.length; i += 1) {
    const room = steps[i]!.room[axis];
    if (room === null) continue;
    last = i;
    if (room[sign < 0 ? 0 : 1] >= 1 || !steps[i]!.chains[axis]) break;
  }
  return last;
}

// Speed and the flick.

export interface Sample extends Vec {
  readonly t: number;
}

/** How far back (ms) a release looks for its speed. */
const LOOK_BACK = 100;
/** A finger that rested this long (ms), before it was lifted or between two moves, had stopped there. */
const REST = 40;
/** A busy page hears of a moving hand this seldom (ms), or less. */
const SELDOM = 250;
/** Speeds (px/ms) under and over which there is no flick, or none faster. */
const SLOWEST = 0.05;
const FASTEST = 8;

/** The finger's speed (px/ms) when it is lifted at `now`, from where it was in the last tenth of a second. */
export function speedOf(samples: readonly Sample[], now: number): Vec {
  const last = samples[samples.length - 1];
  if (last === undefined || now - last.t > REST) return { x: 0, y: 0 };
  let first = last;
  for (let i = samples.length - 2; i >= 0; i -= 1) {
    const s = samples[i]!;
    const gap = first.t - s.t;
    // The last move counts from the one before it, late as that may be on a slow page. A hand that had stopped there says so
    // by itself: it went a short way in a long time.
    if (first === last ? gap > SELDOM : gap > REST || last.t - s.t > LOOK_BACK) break;
    first = s;
  }
  const dt = last.t - first.t;
  if (dt <= 0) return { x: 0, y: 0 };
  const speed = (d: number): number => (Math.abs(d / dt) < SLOWEST ? 0 : Math.max(-FASTEST, Math.min(FASTEST, d / dt)));
  return { x: speed(last.x - first.x), y: speed(last.y - first.y) };
}

/** Somewhere along a movement: how far it is from its start at `t` ms, and when it is over. */
export interface Course {
  readonly duration: number;
  at(t: number): number;
}

/** A flick slows down by a share of its speed (per ms) and by a constant friction (that many px/ms of speed). */
const DRAG = 0.0037;
const FRICTION = 0.172;

/** The way a flick at `speed` (px/ms) runs on by itself. */
export function flick(speed: number): Course {
  const v = Math.abs(speed) + FRICTION;
  const duration = Math.log(v / FRICTION) / DRAG;
  const at = (t: number): number => {
    const s = Math.min(Math.max(t, 0), duration);
    return Math.sign(speed) * ((v * (1 - Math.exp(-DRAG * s))) / DRAG - FRICTION * s);
  };
  return { duration, at };
}

/** The stiffness of a spring (per ms): it is at rest in about half a second. */
const STIFFNESS = 0.014;

/**
 * A spring with no swing left in it, from `distance` away to 0, that starts at `speed` (px/ms). A page coming to its
 * snap position, an end springing back, and with no distance, a flick running into an end.
 */
export function spring(distance: number, speed: number): Course {
  // Any faster towards the end and it would swing past it.
  const limit = STIFFNESS * Math.abs(distance);
  const v = distance !== 0 && speed * distance < 0 && Math.abs(speed) > limit ? Math.sign(speed) * limit : speed;
  const slope = v + STIFFNESS * distance;
  const at = (t: number): number => (distance + slope * Math.max(t, 0)) * Math.exp(-STIFFNESS * Math.max(t, 0));
  let duration = 0;
  while (duration < 1200 && (duration < 60 || Math.abs(at(duration)) > 0.4)) duration += 20;
  return { duration, at };
}

/** How far (px) an end gives when it is pulled `over` px too far, in a view `size` px long: less and less. */
export function give(over: number, size: number): number {
  const most = Math.min(size / 3, 140);
  return most <= 0 ? 0 : (over * most) / (Math.abs(over) + 2 * most);
}

// Snapping.

/**
 * Asks the browser where a snapping scroller comes to rest: put at `from` (a snap position), then scrolled by `by`
 * (meant to go that way, so `scroll-snap-stop` holds) or, with `by` 0, put at `from` itself.
 */
export type Probe = (from: number, by: number) => number;

/**
 * Where a snapping scroller let go of at `at` comes to rest. `began` is where the press found it, `landing` where the
 * flick would run to without snapping (`at` itself when there was none). A flick ends at the snap position nearest to
 * its landing on its own side of `at`, and never passes one that says `scroll-snap-stop: always`; which that is, the
 * browser tells. It only answers from a snap position, so the way is asked for from one behind `at`, a step at a time.
 */
export function restOf(began: number, at: number, landing: number, probe: Probe): number {
  const way = Math.sign(landing - at);
  if (way === 0) return probe(at, 0);
  const behind = (p: number): boolean => (at - p) * way > 0.5;
  let base = probe(began, 0);
  if (!behind(base)) {
    const back = probe(base, at - base - way);
    if (behind(back)) base = back;
  }
  for (let i = 0; i < 64; i += 1) {
    const next = probe(base, landing - base);
    if (!behind(next)) return next;
    // No further snap position that way: the last one is where it stays.
    if ((next - base) * way <= 0.5) return next;
    base = next;
  }
  return base;
}

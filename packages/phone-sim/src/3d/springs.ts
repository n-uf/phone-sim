// Damped springs. Each one is at rest exactly at its goal, so a phone that has settled schedules nothing. Pure; no DOM.

export interface Spring {
  /** The value now. */
  x: number;
  /** Its speed, per second. */
  v: number;
  /** Where it goes; `null` spins freely until friction stops it. */
  to: number | null;
  /** Its stiffness; the damping follows from it, a little short of critical. */
  readonly k: number;
  /** Below this distance (and ten times this speed) it has arrived. */
  readonly rest: number;
  /** A hand holds it: it stays where it is put, and nothing runs for it. */
  held: boolean;
}

export const spring = (x: number, k: number, rest = 0.0004): Spring => ({ x, v: 0, to: x, k, rest, held: false });

/** Puts a spring at `x`, at rest. */
export function jump(s: Spring, x: number): void {
  s.x = s.to = x;
  s.v = 0;
}

const DAMPING = 1.85;
/** The longest step that keeps every spring here stable. */
const STEP = 1 / 240;
/** How fast a free spin slows, per second, and the speed (degrees per second) at which it stops. */
export const FRICTION = 2.4;
const STOP = 1.2;
/** A free spin that is about to end this close to a quarter turn clicks into it, once it is this slow. */
const NOTCH = 9;
const SLOW = 70;

function stepOne(s: Spring, dt: number): boolean {
  if (s.held) return false;
  if (s.to === null) {
    s.v *= Math.exp(-FRICTION * dt);
    s.x += s.v * dt;
    const end = s.x + s.v / FRICTION;
    const quarter = Math.round(end / 90) * 90;
    if (Math.abs(s.v) < SLOW && Math.abs(end - quarter) < NOTCH) s.to = quarter;
    else if (Math.abs(s.v) < STOP) s.to = s.x;
    return true;
  }
  s.v += (s.k * (s.to - s.x) - DAMPING * Math.sqrt(s.k) * s.v) * dt;
  s.x += s.v * dt;
  if (Math.abs(s.to - s.x) >= s.rest || Math.abs(s.v) >= s.rest * 10) return true;
  jump(s, s.to);
  return false;
}

/**
 * Moves every spring on by `seconds` and says whether any still moves. That holds for no time at all too: a browser may
 * give two frames the same time.
 */
export function advance(springs: readonly Spring[], seconds: number): boolean {
  let busy: boolean;
  let left = seconds;
  do {
    busy = false;
    for (const s of springs) if (stepOne(s, Math.min(left, STEP))) busy = true;
    left -= STEP;
  } while (left > 1e-6);
  return busy;
}

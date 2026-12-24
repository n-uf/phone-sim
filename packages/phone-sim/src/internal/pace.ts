// How fast a hand goes when it lets go, whatever the computer: a quick one sends a move every 8 ms, a slow one a few in a
// whole throw. Pure; no DOM. One for each axis.

/** What counts of a throw is its end, ms. Where the moves come more seldom than that, it is the way from the last but one. */
const END = 100;
/** A single move after a rest doesn't say when the hand set out: not longer ago than this, ms. */
const LONGEST = 150;
/** A hand that rested this long before it let go throws nothing, ms. */
const REST = 80;

export function pace() {
  /** How far the hand had come at which time, from the first move that still counts. */
  let trail: (readonly [way: number, time: number])[] = [];
  return {
    /** It takes hold. */
    start(time: number): void {
      trail = [[0, time]];
    },
    /** It has moved by `by`, in any measure. */
    add(by: number, time: number): void {
      const [way, last] = trail[trail.length - 1];
      if (time === last) trail.pop(); // a browser with a coarse clock says so of two
      trail.push([way + by, time]);
      // A rest before the throw goes with the moves before it.
      while (trail.length > 2 && time - trail[0][1] > END) trail.shift();
    },
    /** It lets go: how fast it was, per second. */
    speed(time: number): number {
      const [way, last] = trail[trail.length - 1];
      return time - last < REST ? ((way - trail[0][0]) / (Math.min(last - trail[0][1], LONGEST) || 1)) * 1000 : 0;
    },
  };
}

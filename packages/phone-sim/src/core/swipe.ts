import type { MouseSwipeThresholds, PressDecision, SwipeAxis } from "./types.js";

/** The default thresholds of the mouse swipe. */
export const DEFAULT_SWIPE_THRESHOLDS: Readonly<Required<MouseSwipeThresholds>> = Object.freeze({
  decidePx: 8,
  holdToSelectMs: 500,
  minCommitPx: 24,
  axisRatio: 2,
});

const finiteOr = (value: number | undefined, fallback: number): number =>
  value !== undefined && Number.isFinite(value) && value >= 0 ? value : fallback;

/** `thresholds` with every field filled from {@link DEFAULT_SWIPE_THRESHOLDS}; invalid values fall back too. */
export function resolveSwipeThresholds(thresholds?: MouseSwipeThresholds): Readonly<Required<MouseSwipeThresholds>> {
  const d = DEFAULT_SWIPE_THRESHOLDS;
  return {
    decidePx: finiteOr(thresholds?.decidePx, d.decidePx),
    holdToSelectMs: finiteOr(thresholds?.holdToSelectMs, d.holdToSelectMs),
    minCommitPx: finiteOr(thresholds?.minCommitPx, d.minCommitPx),
    axisRatio: finiteOr(thresholds?.axisRatio, d.axisRatio),
  };
}

/** A press's travel so far (screen px), how long it has been held (ms), and the swipe's axis (default `"x"`). */
export interface PressSample {
  readonly dx: number;
  readonly dy: number;
  readonly heldMs: number;
  readonly axis?: SwipeAxis;
}

/**
 * What a press has become. Under `decidePx` of radial travel it waits. Past it, a press held `holdToSelectMs` or
 * longer is the browser's (it selects text); otherwise a movement mostly along the axis (more than `axisRatio` times
 * its travel across) is a swipe and any other the browser's.
 */
export function decidePress(sample: PressSample, thresholds?: MouseSwipeThresholds): PressDecision {
  const t = resolveSwipeThresholds(thresholds);
  if (!(Math.hypot(sample.dx, sample.dy) >= t.decidePx)) return "wait";
  if (sample.heldMs >= t.holdToSelectMs) return "browser";
  const along = sample.axis === "y" ? sample.dy : sample.dx;
  const across = sample.axis === "y" ? sample.dx : sample.dy;
  return Math.abs(along) > t.axisRatio * Math.abs(across) ? "swipe" : "browser";
}

/** A swipe's travel at release (screen px) and its axis (default `"x"`). */
export interface ReleaseSample {
  readonly dx: number;
  readonly dy: number;
  readonly axis?: SwipeAxis;
}

/** Whether a swipe released after this travel commits: at least `minCommitPx` along its axis. Shorter ones go back. */
export function shouldCommitSwipe(sample: ReleaseSample, thresholds?: MouseSwipeThresholds): boolean {
  const t = resolveSwipeThresholds(thresholds);
  const along = sample.axis === "y" ? sample.dy : sample.dx;
  return Math.abs(along) >= t.minCommitPx;
}

// Press rules: decidePress and shouldCommitSwipe, their symmetries, and the swipe angle matching @n-uf/motion's paged
// swipe. Each law runs on generated cases of its own branch; mutated rules (red controls) must break at least one.
import { PAGED_SWIPE_DEFAULTS, PAGED_SWIPE_IDLE, pagedSwipeReducer, type PagedSwipeState } from "@n-uf/motion/gestures";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DEFAULT_SWIPE_THRESHOLDS, decidePress, shouldCommitSwipe, type MouseSwipeThresholds, type PressDecision, type SwipeAxis } from "../src/index.js";

type Decide = (sample: { dx: number; dy: number; heldMs: number; axis?: SwipeAxis }, t?: MouseSwipeThresholds) => PressDecision;
type Commit = (sample: { dx: number; dy: number; axis?: SwipeAxis }, t?: MouseSwipeThresholds) => boolean;

const RUNS = 100;
const axisArb = fc.constantFrom<SwipeAxis>("x", "y");
const thresholdsArb = fc.record({
  decidePx: fc.integer({ min: 1, max: 40 }),
  holdToSelectMs: fc.integer({ min: 50, max: 2000 }),
  minCommitPx: fc.integer({ min: 1, max: 120 }),
  axisRatio: fc.double({ min: 1, max: 5, noNaN: true }),
});
const angleArb = fc.double({ min: 0, max: 2 * Math.PI, noNaN: true });
const signArb = fc.constantFrom(-1, 1);

/** A vector of radial length `r` along `angle`, oriented for `axis` (along, across → dx, dy). */
const vector = (axis: SwipeAxis, along: number, across: number): { dx: number; dy: number } =>
  axis === "x" ? { dx: along, dy: across } : { dx: across, dy: along };

/** The laws, each a property over its own branch. */
function laws(decide: Decide, commit: Commit): Array<[string, fc.Property<never>]> {
  const list: Array<[string, fc.Property<unknown[]>]> = [
    [
      "wait: under decidePx of radial travel",
      fc.property(thresholdsArb, angleArb, fc.double({ min: 0, max: 0.999, noNaN: true }), fc.integer({ min: 0, max: 5000 }), axisArb, (t, a, k, held, axis) => {
        const r = k * t.decidePx;
        return decide({ dx: r * Math.cos(a), dy: r * Math.sin(a), heldMs: held, axis }, t) === "wait";
      }),
    ],
    [
      "hold-browser: decidePx reached after holdToSelectMs",
      fc.property(thresholdsArb, angleArb, fc.double({ min: 1, max: 20, noNaN: true }), fc.integer({ min: 0, max: 5000 }), axisArb, (t, a, k, extra, axis) => {
        const r = k * t.decidePx;
        const v = { dx: r * Math.cos(a), dy: r * Math.sin(a) };
        // The rounding of cos and sin can leave a press a hair short of decidePx: that one still waits.
        if (Math.hypot(v.dx, v.dy) < t.decidePx) return true;
        return decide({ ...v, heldMs: t.holdToSelectMs + extra, axis }, t) === "browser";
      }),
    ],
    [
      "slant-browser: not mostly along the axis",
      fc.property(thresholdsArb, fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 1, max: 200, noNaN: true }), signArb, signArb, axisArb, (t, f, across, s1, s2, axis) => {
        const along = f * t.axisRatio * across;
        const v = vector(axis, s1 * along, s2 * across);
        if (Math.hypot(v.dx, v.dy) < t.decidePx) return true;
        return decide({ ...v, heldMs: t.holdToSelectMs - 1, axis }, t) === "browser";
      }),
    ],
    [
      "swipe: mostly along the axis, quick",
      fc.property(thresholdsArb, fc.double({ min: 0, max: 0.999, noNaN: true }), fc.double({ min: 1, max: 400, noNaN: true }), signArb, signArb, axisArb, (t, f, alongBase, s1, s2, axis) => {
        const along = Math.max(alongBase, t.decidePx);
        const across = (f * along) / t.axisRatio;
        const v = vector(axis, s1 * along, s2 * across);
        return decide({ ...v, heldMs: t.holdToSelectMs - 1, axis }, t) === "swipe";
      }),
    ],
    [
      "sign symmetry",
      fc.property(thresholdsArb, fc.double({ min: -300, max: 300, noNaN: true }), fc.double({ min: -300, max: 300, noNaN: true }), fc.integer({ min: 0, max: 3000 }), axisArb, (t, dx, dy, held, axis) => {
        const d = decide({ dx, dy, heldMs: held, axis }, t);
        return decide({ dx: -dx, dy, heldMs: held, axis }, t) === d && decide({ dx, dy: -dy, heldMs: held, axis }, t) === d;
      }),
    ],
    [
      "x / y transpose",
      fc.property(thresholdsArb, fc.double({ min: -300, max: 300, noNaN: true }), fc.double({ min: -300, max: 300, noNaN: true }), fc.integer({ min: 0, max: 3000 }), (t, dx, dy, held) => {
        return decide({ dx, dy, heldMs: held, axis: "x" }, t) === decide({ dx: dy, dy: dx, heldMs: held, axis: "y" }, t);
      }),
    ],
    [
      "commit: at least minCommitPx along the axis",
      fc.property(thresholdsArb, fc.double({ min: 1, max: 10, noNaN: true }), fc.double({ min: -500, max: 500, noNaN: true }), signArb, axisArb, (t, k, across, s, axis) => {
        const v = vector(axis, s * k * t.minCommitPx, across);
        return commit({ ...v, axis }, t);
      }),
    ],
    [
      "short-drag: under minCommitPx along the axis",
      fc.property(thresholdsArb, fc.double({ min: 0, max: 0.999, noNaN: true }), fc.double({ min: -500, max: 500, noNaN: true }), signArb, axisArb, (t, k, across, s, axis) => {
        const v = vector(axis, s * k * t.minCommitPx, across);
        return !commit({ ...v, axis }, t);
      }),
    ],
    [
      "boundary: exactly axisRatio times across is not a swipe",
      fc.property(fc.integer({ min: 4, max: 200 }), signArb, signArb, axisArb, (across, s1, s2, axis) => {
        const v = vector(axis, s1 * 2 * across, s2 * across);
        return decide({ ...v, heldMs: 0, axis }, { axisRatio: 2 }) === "browser";
      }),
    ],
  ];
  return list as unknown as Array<[string, fc.Property<never>]>;
}

/** The paged swipe's verdict on a mouse press moving by (dx, dy): does it start tracking? */
function motionTracks(dx: number, dy: number, axis: SwipeAxis, decidePx: number): boolean {
  const config = { ...PAGED_SWIPE_DEFAULTS, along: axis, thresholds: { mouse: decidePx } };
  let state: PagedSwipeState = PAGED_SWIPE_IDLE;
  state = pagedSwipeReducer(state, { type: "context", hasPrev: true, hasNext: true, size: 400 }, config);
  state = pagedSwipeReducer(state, { type: "mouse-start", x: 0, y: 0, t: 0, size: 400 }, config);
  state = pagedSwipeReducer(state, { type: "mouse-move", x: dx, y: dy, t: 16, size: 400 }, config);
  return state.phase === "tracking";
}

function motionParity(decide: Decide): Array<[string, fc.Property<never>]> {
  const quick = fc.integer({ min: 0, max: DEFAULT_SWIPE_THRESHOLDS.holdToSelectMs - 1 });
  const list: Array<[string, fc.Property<unknown[]>]> = [
    [
      "every swipe is one the paged swipe tracks",
      fc.property(fc.double({ min: -400, max: 400, noNaN: true }), fc.double({ min: -400, max: 400, noNaN: true }), quick, axisArb, (dx, dy, held, axis) => {
        if (decide({ dx, dy, heldMs: held, axis }) !== "swipe") return true;
        return motionTracks(dx, dy, axis, DEFAULT_SWIPE_THRESHOLDS.decidePx);
      }),
    ],
    [
      "every slanted browser drag is one the paged swipe rejects",
      fc.property(fc.double({ min: -400, max: 400, noNaN: true }), fc.double({ min: -400, max: 400, noNaN: true }), quick, axisArb, (dx, dy, held, axis) => {
        if (decide({ dx, dy, heldMs: held, axis }) !== "browser") return true;
        return !motionTracks(dx, dy, axis, DEFAULT_SWIPE_THRESHOLDS.decidePx);
      }),
    ],
    [
      "the 2 : 1 boundary agrees",
      fc.property(fc.integer({ min: 4, max: 200 }), signArb, signArb, axisArb, quick, (across, s1, s2, axis, held) => {
        const v = vector(axis, s1 * 2 * across, s2 * across);
        return (decide({ ...v, heldMs: held, axis }) === "swipe") === motionTracks(v.dx, v.dy, axis, DEFAULT_SWIPE_THRESHOLDS.decidePx);
      }),
    ],
  ];
  return list as unknown as Array<[string, fc.Property<never>]>;
}

/** Whether `property` finds a counterexample. */
const fails = async (property: fc.Property<never>): Promise<boolean> => {
  try {
    await fc.assert(property, { numRuns: RUNS, seed: 7 });
    return false;
  } catch {
    return true;
  }
};

async function failures(properties: Array<[string, fc.Property<never>]>): Promise<string[]> {
  const failed: string[] = [];
  for (const [name, property] of properties) if (await fails(property)) failed.push(name);
  return failed;
}

describe("press rules", () => {
  for (const [name, property] of laws(decidePress, shouldCommitSwipe)) {
    it(name, () => fc.assert(property, { numRuns: RUNS }));
  }
  for (const [name, property] of motionParity(decidePress)) {
    it(`@n-uf/motion parity: ${name}`, () => fc.assert(property, { numRuns: 300 }));
  }
  it("defaults", () => {
    expect(DEFAULT_SWIPE_THRESHOLDS).toEqual({ decidePx: 8, holdToSelectMs: 500, minCommitPx: 24, axisRatio: 2 });
    expect(Object.isFrozen(DEFAULT_SWIPE_THRESHOLDS)).toBe(true);
  });
});

describe("press rules: red controls", () => {
  const resolve = (t?: MouseSwipeThresholds) => ({ ...DEFAULT_SWIPE_THRESHOLDS, ...t });
  const alongAcross = (s: { dx: number; dy: number; axis?: SwipeAxis }) => (s.axis === "y" ? [s.dy, s.dx] : [s.dx, s.dy]);

  it("measuring |dx| instead of the radial distance breaks a law", async () => {
    const mutant: Decide = (s, t) => {
      const r = resolve(t);
      if (Math.abs(s.dx) < r.decidePx) return "wait";
      return decidePress(s, t);
    };
    expect((await failures(laws(mutant, shouldCommitSwipe))).length).toBeGreaterThan(0);
  });

  it("using >= on axisRatio breaks a law and motion parity", async () => {
    const mutant: Decide = (s, t) => {
      const r = resolve(t);
      if (!(Math.hypot(s.dx, s.dy) >= r.decidePx)) return "wait";
      if (s.heldMs >= r.holdToSelectMs) return "browser";
      const [along, across] = alongAcross(s);
      return Math.abs(along) >= r.axisRatio * Math.abs(across) ? "swipe" : "browser";
    };
    expect(await failures(laws(mutant, shouldCommitSwipe))).toContain("boundary: exactly axisRatio times across is not a swipe");
    expect((await failures(motionParity(mutant))).length).toBeGreaterThan(0);
  });

  it("ignoring axis y breaks a law", async () => {
    const mutant: Decide = (s, t) => decidePress({ ...s, axis: "x" }, t);
    const mutantCommit: Commit = (s, t) => shouldCommitSwipe({ ...s, axis: "x" }, t);
    expect((await failures(laws(mutant, mutantCommit))).length).toBeGreaterThan(0);
  });
});

// The finger's rules as plain numbers: what a press may scroll, who takes over at an end, the flick, the give, the
// spring and the snap.
import { describe, expect, it } from "vitest";
import { flick, give, isDrag, isSlanted, mayPan, permits, restOf, SLOP, slopOf, speedOf, spring, takerOf, type Probe, type Step } from "../src/touch/rules.js";

const step = (over: Partial<Step> = {}): Step => ({ touchAction: "auto", container: false, room: { x: null, y: null }, chains: { x: true, y: true }, ...over });
const down = (start: number, end: number, over: Partial<Step> = {}): Step => step({ container: true, room: { x: null, y: [start, end] }, ...over });

describe("a press becomes a drag", () => {
  it("past the slop on the page, once the mouse swipe has had its say on the screen", () => {
    expect(isDrag({ x: SLOP, y: 0 }, { x: SLOP, y: 0 })).toBe(false);
    expect(isDrag({ x: SLOP + 1, y: 0 }, { x: SLOP + 1, y: 0 })).toBe(true);
    // A phone drawn at a third: far enough on the page, not yet on the screen.
    expect(isDrag({ x: 18, y: 0 }, { x: 6, y: 0 })).toBe(false);
    expect(isDrag({ x: 27, y: 0 }, { x: 9, y: 0 })).toBe(true);
  });
});

describe("the slop", () => {
  it("is taken off the way the drag goes, and off nothing more", () => {
    expect(slopOf({ x: 0, y: -40 })).toEqual({ x: 0, y: -SLOP });
    expect(slopOf({ x: 30, y: 40 })).toEqual({ x: 9, y: 12 });
    expect(slopOf({ x: 3, y: 4 })).toEqual({ x: 3, y: 4 });
  });
});

describe("a slanted drag", () => {
  it("goes both ways only close to the diagonal", () => {
    expect([[-70, -70], [-100, 88], [88, 100], [-100, -75], [-100, 0], [0, 40]].map(([x, y]) => isSlanted({ x: x!, y: y! }))).toEqual([true, true, true, false, false, false]);
  });
});

describe("touch-action", () => {
  it("reads every word it can have", () => {
    for (const [value, x, y] of [["auto", true, true], ["none", false, false], ["manipulation", true, true], ["pan-x", true, false], ["pan-y", false, true], ["pan-x pan-y", true, true], ["pinch-zoom", false, false], ["pan-y pinch-zoom", false, true]] as const) {
      expect([value, permits(value, "x", 1), permits(value, "y", -1)]).toEqual([value, x, y]);
    }
    expect([permits("pan-down", "y", 1), permits("pan-down", "y", -1), permits("pan-left", "x", -1), permits("pan-left", "x", 1)]).toEqual([true, false, true, false]);
  });

  it("holds from the pressed element to the scroller around it, and no further", () => {
    expect(mayPan([step(), step({ touchAction: "none" }), down(0, 9)], "y", 1)).toBe(false);
    expect(mayPan([step(), down(0, 9), step({ touchAction: "none" })], "y", 1)).toBe(true);
    expect(mayPan([down(0, 9, { touchAction: "pan-x" })], "y", 1)).toBe(false);
    expect(mayPan([step({ touchAction: "pan-y" }), step({ touchAction: "pan-x" })], "y", 1)).toBe(false);
  });
});

describe("which scroller takes a drag", () => {
  it("is the innermost with room that way; one at its end hands on", () => {
    const steps = [step(), down(0, 50), down(200, 300)];
    expect(takerOf(steps, "y", 1)).toBe(1);
    expect(takerOf(steps, "y", -1)).toBe(2);
    expect(takerOf(steps, "x", 1)).toBe(-1);
  });

  it("stays with a scroller that keeps its scrolling, even at its end", () => {
    const steps = [down(0, 50, { chains: { x: true, y: false } }), down(200, 300)];
    expect(takerOf(steps, "y", -1)).toBe(0);
  });

  it("with no room anywhere, is the outermost, which gives", () => {
    expect(takerOf([down(0, 50), down(0, 300)], "y", -1)).toBe(1);
  });
});

describe("speed at the release", () => {
  const steady = Array.from({ length: 11 }, (_, i) => ({ x: 0, y: i * 16, t: i * 16 }));
  it("is the last tenth of a second's", () => {
    expect(speedOf(steady, 160)).toEqual({ x: 0, y: 1 });
    // A slow start says nothing of how fast it ended, nor does what came before a rest.
    expect(speedOf([{ x: 0, y: 0, t: 0 }, { x: 0, y: 0, t: 400 }, { x: 0, y: 60, t: 430 }, { x: 0, y: 120, t: 460 }], 465).y).toBe(2);
    expect(speedOf([{ x: 0, y: 0, t: 0 }, { x: 0, y: 90, t: 60 }, { x: 0, y: 110, t: 70 }], 72).y).toBe(2);
    expect(speedOf([{ x: 0, y: 0, t: 0 }, { x: 0, y: 90, t: 251 }], 255).y).toBe(0);
  });
  it("is the hand's, however seldom a slow page hears of it", () => {
    for (const every of [8, 16, 33, 45, 65, 90, 130, 240]) {
      const heard = Array.from({ length: Math.floor(250 / every) + 1 }, (_, i) => ({ x: -1.4 * i * every, y: 0, t: i * every }));
      expect([every, speedOf(heard, heard.at(-1)!.t + 2).x.toFixed(3)]).toEqual([every, "-1.400"]);
    }
  });
  it("is next to nothing for a hand that stood still and twitched as it let go", () => {
    expect(speedOf([{ x: 0, y: 0, t: 0 }, { x: 0, y: 200, t: 100 }, { x: 0, y: 203, t: 190 }], 195).y).toBe(0);
  });
  it("is nothing after a rest, for one point, or for a crawl", () => {
    expect(speedOf(steady, 160 + 51)).toEqual({ x: 0, y: 0 });
    expect(speedOf(steady.slice(0, 1), 0)).toEqual({ x: 0, y: 0 });
    expect(speedOf([], 0)).toEqual({ x: 0, y: 0 });
    expect(speedOf([{ x: 0, y: 0, t: 0 }, { x: 0, y: 2, t: 80 }], 80)).toEqual({ x: 0, y: 0 });
  });
});

describe("the flick", () => {
  it("starts at the finger's speed, only ever slows down, and stops", () => {
    for (const v of [0.3, 1, 4, -2]) {
      const course = flick(v);
      expect(course.at(1)).toBeCloseTo(v, 1);
      let speed = Infinity;
      for (let t = 0; t < course.duration - 1; t += 16) {
        const now = (Math.abs(course.at(t + 1)) - Math.abs(course.at(t))) / 1;
        expect(now).toBeLessThanOrEqual(speed + 1e-9);
        expect(now).toBeGreaterThanOrEqual(0);
        speed = now;
      }
      expect(speed).toBeLessThan(0.02);
      expect(course.at(course.duration + 500)).toBe(course.at(course.duration));
    }
  });
  it("goes further when it is faster, and nowhere at rest", () => {
    const far = (v: number): number => flick(v).at(Infinity);
    expect(far(2)).toBeGreaterThan(far(1) * 2);
    expect(far(-1)).toBeCloseTo(-far(1), 9);
    expect(flick(0).duration).toBe(0);
    expect(far(0)).toBeCloseTo(0, 9);
  });
});

describe("an end", () => {
  it("gives less and less, never more than a third of the view", () => {
    expect(give(0, 600)).toBe(0);
    expect(give(20, 600)).toBeGreaterThan(give(10, 600));
    expect(give(20, 600)).toBeLessThan(10);
    expect(give(1e6, 300)).toBeLessThan(100);
    expect(give(-40, 600)).toBe(-give(40, 600));
    expect(give(40, 0)).toBe(0);
  });
  it("springs back to nothing without swinging past it", () => {
    for (const [distance, speed] of [[60, 0], [60, -9], [-60, 9], [60, 2]] as const) {
      const course = spring(distance, speed);
      expect(course.at(0)).toBe(distance);
      for (let t = 0; t <= course.duration; t += 10) expect(course.at(t) * Math.sign(distance)).toBeGreaterThanOrEqual(-1e-9);
      expect(Math.abs(course.at(course.duration))).toBeLessThan(0.5);
      expect(course.duration).toBeLessThanOrEqual(1200);
    }
  });
  it("lets a flick that runs into it out a little and back", () => {
    const course = spring(0, 1);
    expect(course.at(1 / 0.014)).toBeGreaterThan(15);
    expect(Math.abs(course.at(course.duration))).toBeLessThan(0.5);
  });
});

/** A browser's snapping, over pages 360 px wide: `scrollTo` goes to the nearest, `scrollBy` on to the nearest that way. */
const pages = (count: number, always = false): Probe => {
  const all = Array.from({ length: count }, (_, i) => i * 360);
  const nearest = (list: number[], at: number): number => list.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a));
  return (from, by) => {
    const base = nearest(all, from);
    if (by === 0) return base;
    const ahead = all.filter((p) => (p - base) * by > 0);
    if (ahead.length === 0) return base;
    return always ? nearest(ahead, base) : nearest(ahead, base + by);
  };
};

describe("a snapping scroller comes to rest", () => {
  it("at the nearest page when it is let go of at rest", () => {
    expect(restOf(720, 620, 620, pages(8))).toBe(720);
    expect(restOf(720, 1000, 1000, pages(8))).toBe(1080);
  });
  it("at the next page after a small flick, on the flick's side", () => {
    expect(restOf(720, 760, 800, pages(8))).toBe(1080);
    expect(restOf(720, 680, 640, pages(8))).toBe(360);
    // Dragged one way, flicked the other: back to the page it came from.
    expect(restOf(720, 1000, 900, pages(8))).toBe(720);
    expect(restOf(720, 440, 540, pages(8))).toBe(720);
  });
  it("several pages on after a hard flick, unless each page stops it", () => {
    expect(restOf(720, 800, 1900, pages(8))).toBe(1800);
    expect(restOf(720, 800, 1900, pages(8, true))).toBe(1080);
    // Dragged past a page already: that one is behind it.
    expect(restOf(720, 1200, 2600, pages(8, true))).toBe(1440);
  });
  it("at the last page when there is none further", () => {
    expect(restOf(2520, 2520, 3400, pages(8))).toBe(2520);
    expect(restOf(0, 0, -500, pages(8))).toBe(0);
  });
});

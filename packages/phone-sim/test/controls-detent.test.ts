// The rule by which the controls click in. Pure, so it runs without a DOM.
import * as fc from "fast-check";
import { beforeEach, describe, expect, it } from "vitest";
import { detents } from "../src/controls/detent.js";

const GAP = 45;
const ZONE = 2.3;
let told: number[] = [];
const make = (gap = GAP, zone = ZONE) => detents(gap, zone, (place) => told.push(place));
const see = (rule: ReturnType<typeof make>, ...values: number[]): number[] => {
  told = [];
  for (const v of values) rule.see(v);
  return told;
};
beforeEach(() => {
  told = [];
});

describe("a place holds", () => {
  it("for its zone to either side, then lets the value catch up over the next one", () => {
    const { shown } = make();
    for (const travel of [-ZONE, -1, 0, 1, ZONE]) expect(shown(travel)).toBeCloseTo(0, 9);
    expect(shown(1.5 * ZONE)).toBeCloseTo(ZONE, 9);
    for (const travel of [2 * ZONE, 20, -20]) expect(shown(travel)).toBeCloseTo(travel, 9);
  });

  it("never jumps, never goes back, and is taken hold of where it is", () => {
    const { shown, travel } = make();
    const value = fc.double({ min: -400, max: 400, noNaN: true });
    fc.assert(
      fc.property(value, fc.double({ min: 0, max: 1, noNaN: true }), (v, by) => {
        const step = shown(v + by) - shown(v);
        expect(step).toBeGreaterThanOrEqual(-1e-9);
        expect(step).toBeLessThanOrEqual(2 * by + 1e-9);
        expect(Math.abs(shown(travel(v)) - v)).toBeLessThanOrEqual(0.05);
      }),
    );
  });

  it("holds an end on its inner side only, when the hand's travel stops there", () => {
    const { shown } = make();
    expect([45, 44, 43].map(shown)).toEqual([45, 45, 45]);
    expect(shown(45 - 2 * ZONE)).toBeCloseTo(45 - 2 * ZONE, 9);
  });
});

describe("a place tells", () => {
  it("once for one arrival, however small or large the steps", () => {
    for (const steps of [[-20, 15], [-20, -5, -0.5, -0.3, -0.1, 0.05, 0.3, 0.5, 9], [-20, 0, 0, 0, 12], [-1, -0.41, -0.39, -0.2, 0, 0.001, -0.001, 0]]) {
      const rule = make();
      rule.moves("hand");
      expect(see(rule, ...steps), String(steps)).toEqual([0]);
    }
  });

  it("once for each crossing of any monotonous way, and again on the way back", () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: 0.01, max: 30, noNaN: true }), { minLength: 30, maxLength: 80 }), (steps) => {
        const way = steps.reduce<number[]>((all, by) => [...all, all[all.length - 1] + by], [-100]);
        const rule = make();
        rule.moves("hand");
        const end = way[way.length - 1];
        const places: number[] = [];
        for (let p = -90; p <= end + 0.4; p += GAP) places.push(p);
        expect(see(rule, ...way)).toEqual(places);
        expect(see(rule, ...[...way].reverse()).length).toBeGreaterThanOrEqual(places.length - 1);
      }),
    );
  });

  it("the last place, when the hand passes several at once", () => {
    const rule = make();
    rule.moves("hand");
    expect(see(rule, -44, 45)).toEqual([45]);
    expect(see(rule, -44)).toEqual([0]);
  });

  it("nothing where the drag begins, nor when the page opens or moves it", () => {
    const rule = make();
    expect(see(rule, 0, 20, -20, 45)).toEqual([]);
    rule.moves("hand");
    expect(see(rule, 45, 45, 44)).toEqual([]);
  });

  it("on the way to where a key sent it and no further, and nothing once it rests", () => {
    const rule = make();
    see(rule, -20);
    rule.moves(5);
    expect(rule.goal()).toBe(5);
    expect(see(rule, -10, -1, 0.2, 4, 5)).toEqual([0]);
    expect(rule.goal()).toBeNull();
    expect(see(rule, -20)).toEqual([]);
    rule.moves(5);
    see(rule, -15);
    // The page takes it elsewhere: the other way, or past that goal.
    expect(see(rule, -30, -46)).toEqual([]);
    rule.moves(-40);
    expect(see(rule, -44)).toEqual([-45]);
    expect(see(rule, 60)).toEqual([]);
  });

  it("a pushed ring at every quarter while it spins, and where it rolls back into one", () => {
    const rule = make(90, 3);
    see(rule, -32);
    rule.moves("free");
    expect(see(rule, -10, 20, 80, 100, 170, 186, 184, 180.2, 180)).toEqual([0, 90, 180, 180]);
    rule.see(180, true);
    expect(rule.by()).toBeNull();
    // Turned round far from any quarter, it is the page that turns it.
    see(rule, 180);
    rule.moves("free");
    expect(see(rule, 200, 240, 200, 170, 80)).toEqual([]);
  });

  it("while a hand holds it, also at rest", () => {
    const rule = make();
    rule.moves("hand");
    rule.see(-20, true);
    expect(see(rule, 3)).toEqual([0]);
  });
});

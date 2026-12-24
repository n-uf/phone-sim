// How fast a hand went when it let go, however seldom its moves arrive. Pure, so it runs without a DOM.
import { describe, expect, it } from "vitest";
import { pace } from "../src/internal/pace.js";

/** A throw of `lasts` ms at `speed` per ms, seen every `every` ms, by a hand that rested for `rest` ms before it. */
const thrown = ({ every, rest = 0, lasts = 130, speed = 1, late = 4 }: { every: number; rest?: number; lasts?: number; speed?: number; late?: number }): number => {
  const hand = pace();
  hand.start(0);
  for (let t = every; t <= lasts; t += every) hand.add(speed * every, rest + t);
  return hand.speed(rest + lasts + late) / 1000;
};

describe("the speed of a throw", () => {
  it.each([8, 16, 33, 65, 130])("is the hand's, with a move every %d ms, with and without a rest before it", (every) => {
    for (const rest of [0, 40, 120, 900, 5000]) {
      for (const speed of [0.3, 2, -1]) {
        const share = thrown({ every, rest, speed }) / speed;
        expect(share, `after ${rest} ms`).toBeGreaterThan(0.8);
        expect(share, `after ${rest} ms`).toBeLessThan(1.15);
      }
    }
  });

  it("is that of its end, not of its beginning", () => {
    const hand = pace();
    hand.start(0);
    for (let t = 8; t <= 400; t += 8) hand.add(t <= 200 ? 40 : 8, t);
    expect(hand.speed(402)).toBeCloseTo(1000, 6);
  });

  it("is none after a rest at the end, without a move, and for two moves at one time", () => {
    expect(thrown({ every: 16, late: 200 })).toBe(0);
    const hand = pace();
    hand.start(10);
    expect(hand.speed(12)).toBe(0);
    hand.add(0, 10);
    expect(hand.speed(12)).toBe(0);
    hand.add(5, 10);
    expect(Number.isFinite(hand.speed(12))).toBe(true);
  });

  it("forgets the throw before", () => {
    const hand = pace();
    hand.start(0);
    hand.add(500, 20);
    hand.start(1000);
    hand.add(10, 1010);
    expect(hand.speed(1012)).toBeCloseTo(1000, 6);
  });
});

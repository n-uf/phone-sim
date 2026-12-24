// @vitest-environment happy-dom
// The hand on the 3D body: what a throw keeps of its speed, at whatever rate the moves arrive. The browser spec has the
// rest (playground/scripts/phone-3d-spec.mjs).
import { describe, expect, it } from "vitest";
import { merged, sound } from "../src/3d/numbers.js";
import { advance, spring } from "../src/3d/springs.js";
import { attachTurning, createHand } from "../src/3d/turning.js";

/** A body of its own, and the speeds, degrees per second, with which a hand lets go of it. */
function body() {
  const grip = document.createElement("div");
  let captured = false;
  Object.assign(grip, { setPointerCapture: () => (captured = true), hasPointerCapture: () => captured });
  const thrown = { yaw: 0, pitch: 0 };
  const hand = { hold() {}, turn() {}, letGo: (axis: "yaw" | "pitch", speed = 0) => void (thrown[axis] = speed) };
  attachTurning(grip, { yaw: spring(0, 80), pitch: spring(0, 80) }, hand, () => {}, () => {}, () => false)(true, false);
  const send = (type: string, x: number, y: number, t: number): void => {
    const event = new Event(type, { bubbles: true });
    for (const [name, value] of Object.entries({ button: 0, buttons: 1, pointerId: 1, pointerType: "mouse", clientX: x, clientY: y, timeStamp: t })) Object.defineProperty(event, name, { value });
    grip.dispatchEvent(event);
  };
  return {
    grip,
    /** 120 px to the right and 60 up in 130 ms, seen every `every` ms, from a press that rested for `rest` ms. */
    throw(every: number, rest = 0, still = 4) {
      captured = false;
      send("pointerdown", 0, 0, 0);
      for (let t = every; t <= 130; t += every) send("pointermove", (120 * t) / 130, (-60 * t) / 130, rest + t);
      send("lostpointercapture", 120, -60, rest + 130 + still);
      return { ...thrown };
    },
  };
}

describe("a number that is none", () => {
  const NONE = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, "x", null, {}] as unknown as number[];
  /** A hand on two springs, and how many steps of 1/60 s they take to rest; 6000 is never. */
  const free = () => {
    const springs = { yaw: spring(0, 80, 0.02), pitch: spring(0, 80, 0.02) };
    const steps = (): number => {
      for (let i = 0; i < 6000; i += 1) if (!advance(Object.values(springs), 1 / 60)) return i;
      return 6000;
    };
    return { springs, steps, hand: createHand(springs, () => false, () => false, () => {}) };
  };

  it.each(NONE.map((v) => [String(v), v] as const))("%s turns nothing, and the phone comes to rest where it was", (_, none) => {
    for (const axis of ["yaw", "pitch"] as const) {
      for (const go of [(on: ReturnType<typeof free>["hand"]) => on.turn(axis, none), (on: ReturnType<typeof free>["hand"]) => on.letGo(axis, none), (on: ReturnType<typeof free>["hand"]) => on.letGo(axis, 0, none), (on: ReturnType<typeof free>["hand"]) => on.letGo(axis, none, none)]) {
        const { springs, steps, hand } = free();
        hand.turn(axis, 20);
        const at = springs[axis].x;
        go(hand);
        hand.letGo(axis, 0, at);
        expect([steps() < 600, springs[axis].x]).toEqual([true, at]);
        go(hand);
        expect(steps()).toBeLessThan(600);
        expect(Number.isFinite(springs[axis].x)).toBe(true);
      }
    }
  });

  it("one that is finite but huge comes to rest too", () => {
    for (const huge of [1e300, -1e300, Number.MAX_VALUE]) {
      const { springs, steps, hand } = free();
      for (let i = 0; i < 3; i += 1) hand.turn("yaw", huge);
      hand.letGo("yaw", huge, huge);
      expect(steps()).toBeLessThan(6000);
      expect(Math.abs(springs.yaw.x)).toBeLessThan(1e7);
      expect(sound(huge, 0) + 360 * Math.round((20 - sound(huge, 0)) / 360)).toBeGreaterThan(-161);
      expect(sound(huge, 0) + 360 * Math.round((20 - sound(huge, 0)) / 360)).toBeLessThan(201);
    }
  });

  it("in the options leaves the last good ones", () => {
    const given = { pose: { yaw: 10, pitch: 5 }, torch: 0.4 as boolean | number, ring: true };
    for (const none of NONE) {
      expect(merged(given, { torch: none } as never)).toEqual(given);
      expect(merged(given, { pose: { yaw: none, pitch: 0 } } as never)).toEqual(given);
      expect(merged(given, { pose: { yaw: 0, pitch: none }, torch: 1 } as never)).toEqual({ ...given, torch: 1 });
    }
    expect(merged({ pose: "angle" } as { pose?: unknown }, { pose: { yaw: Number.NaN, pitch: 0 } })).toEqual({ pose: "angle" });
    // What is meant to be taken away or named goes as before.
    expect(merged(given as { pose?: unknown; torch?: boolean | number }, { pose: "back", torch: undefined })).toEqual({ pose: "back", torch: undefined, ring: true });
    expect(merged(given as { pose?: unknown }, { pose: undefined }).pose).toBeUndefined();
  });
});

it("a press that can't be captured doesn't keep the next ones out", () => {
  const phone = body();
  const capture = phone.grip.setPointerCapture;
  phone.grip.setPointerCapture = () => {
    throw new DOMException("no such pointer", "NotFoundError");
  };
  expect(phone.throw(8)).toEqual({ yaw: 0, pitch: 0 });
  phone.grip.setPointerCapture = capture;
  expect(phone.throw(8).yaw).toBeGreaterThan(100);
});

it("no browser drags the selection away instead of turning the phone", () => {
  const event = new Event("dragstart", { bubbles: true, cancelable: true });
  body().grip.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
});

describe("a throw of the body", () => {
  it.each([["yaw", 120], ["pitch", 60]] as const)("is as fast as the hand was, however seldom its moves arrive, with and without a rest before it: %s", (axis, px) => {
    const phone = body();
    const hand = (px * 0.36) / 0.13; // degrees per second
    for (const every of [8, 16, 33, 65, 130]) {
      for (const rest of [0, 40, 900]) {
        const share = phone.throw(every, rest)[axis] / hand;
        expect(share, `every ${every} ms, after ${rest} ms`).toBeGreaterThan(0.8);
        expect(share, `every ${every} ms, after ${rest} ms`).toBeLessThan(1.15);
      }
    }
  });

  it("is none for a hand that rests at the end", () => {
    expect(body().throw(33, 0, 200)).toEqual({ yaw: 0, pitch: 0 });
  });
});

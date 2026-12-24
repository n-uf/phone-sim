// @vitest-environment happy-dom
// The hand on the 3D body: what a throw keeps of its speed, at whatever rate the moves arrive. The browser spec has the
// rest (playground/scripts/phone-3d-spec.mjs).
import { describe, expect, it } from "vitest";
import { spring } from "../src/3d/springs.js";
import { attachTurning } from "../src/3d/turning.js";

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

it("no browser drags the selection away instead of turning the phone", () => {
  const event = new Event("dragstart", { bubbles: true, cancelable: true });
  body().grip.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
});

describe("a throw of the body", () => {
  it.each(["yaw", "pitch"] as const)("is as strong on a slow computer, where few moves arrive in it: %s", (axis) => {
    const phone = body();
    const quick = phone.throw(8)[axis];
    expect(quick).toBeGreaterThan(100);
    const kept = (every: number, rest?: number): number => phone.throw(every, rest)[axis] / quick;
    for (const every of [16, 33, 65]) {
      expect(kept(every), `every ${every} ms`).toBeGreaterThan(0.8);
      expect(kept(every), `every ${every} ms`).toBeLessThan(1.25);
    }
    expect(kept(130), "a single move").toBeGreaterThan(0.8);
    // Who holds still first throws as well.
    for (const every of [8, 33]) expect(kept(every, 900), `every ${every} ms, after a rest`).toBeGreaterThan(0.6);
  });

  it("is none for a hand that rests at the end", () => {
    expect(body().throw(33, 0, 200)).toEqual({ yaw: 0, pitch: 0 });
  });
});

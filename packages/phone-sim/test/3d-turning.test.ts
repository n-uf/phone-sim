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

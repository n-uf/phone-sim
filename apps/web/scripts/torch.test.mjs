// The torch of the stage (src/stage/torch.ts) with stand-ins for the page and the phone: when it blinks, and when it is dark.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, mock, test } from "node:test";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.includes(".css")) return { url: "data:text/javascript,export default '';", shortCircuit: true };
    if (specifier === "./style") return { url: "data:text/javascript,export const addStyle = () => {};", shortCircuit: true };
    if (specifier === "./page") return { url: "data:text/javascript,export const still = globalThis.still;", shortCircuit: true };
    if (specifier === "./light") return next("./light.ts", context);
    return next(specifier, context);
  },
});
globalThis.still = { matches: false };
globalThis.document = Object.assign(new EventTarget(), { hidden: false, createElement: () => ({ style: {} }) });
mock.timers.enable({ apis: ["setTimeout", "Date"] });
globalThis.performance = { now: () => Date.now() };
globalThis.requestAnimationFrame = (run) => setTimeout(run, 16);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
const { createTorch } = await import("../src/stage/torch.ts");

/** A phone that shows each brightness 16 ms after it was asked for. */
const phoneOf = () => {
  let hear = () => {};
  const asked = [];
  return {
    asked,
    set({ torch }) {
      asked.push(torch);
      setTimeout(() => hear({ yaw: 180, pitch: 0, fold: 180, weight: "3d", torch }), 16);
    },
    subscribe: (run) => (hear = run),
  };
};
/** The frame, and a pointer that comes to the torch or taps it. */
const made = () => {
  const frame = Object.assign(new EventTarget(), { getAttribute: (name) => (name === "preset" ? "iphone-18-pro" : null) });
  const give = createTorch(frame, { prepend() {} });
  const fire = (name) => frame.dispatchEvent(Object.assign(new Event(`phone-sim-${name}`), { detail: { part: "torch" } }));
  return { give, hover: () => fire("hover"), tap: () => fire("tap") };
};
const pass = async (ms) => { for (let i = 0; i < ms; i += 8) { mock.timers.tick(8); await null; } };

beforeEach(async () => {
  globalThis.still.matches = false;
  await pass(3000); // what the lights of this page did before is long ago
});

test("under the pointer it blinks three times and is dark again", async () => {
  const { give, hover } = made();
  const phone = phoneOf();
  give(phone);
  hover();
  await pass(3000);
  assert.deepEqual(phone.asked, [1, 0, 1, 0, 1, 0]);
});

test("less motion switched on in the middle of a blink ends it, softly", async () => {
  const { give, hover } = made();
  const phone = phoneOf();
  give(phone);
  hover();
  await null;
  globalThis.still.matches = true;
  await pass(4000);
  const { asked } = phone;
  assert.equal(asked[0], 1);
  assert.equal(asked.at(-1), 0);
  assert.ok(asked.every((v, i) => i === 0 || v < asked[i - 1]), `it only goes down: ${asked}`);
  assert.ok(asked.length > 20, "and in many steps");
});

test("a phone made anew begins dark, and the first tap lights it", async () => {
  const { give, tap, hover } = made();
  const [first, second] = [phoneOf(), phoneOf()];
  give(first);
  tap();
  await pass(3000);
  assert.deepEqual(first.asked, [1]);
  give(second);
  await pass(3000);
  assert.deepEqual(second.asked, []);
  hover();
  await pass(3000);
  assert.deepEqual(second.asked, [1, 0, 1, 0, 1, 0], "it blinks again too");
  tap();
  await pass(100);
  assert.equal(second.asked.at(-1), 1);
});

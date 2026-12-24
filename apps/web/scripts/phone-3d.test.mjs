// The change between the light frame and the 3D body (src/stage/parts/phone-3d.ts), with stand-ins for the body and for the
// browser's view transitions, whose change runs only later: what is asked for in between has the last word.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.includes(".css") || specifier.endsWith("/style")) return { url: "data:text/javascript,export default '';export const addStyle = () => {};", shortCircuit: true };
    if (specifier === "@n-uf/phone-sim/3d") return { url: "data:text/javascript,export const attachPhone3D = (...given) => globalThis.attachBody(...given);", shortCircuit: true };
    return next(specifier, context);
  },
});

/** The bodies that are drawn now, and the changes a view transition has been given and not yet made. */
let bodies = 0;
let changes = [];
globalThis.attachBody = () => {
  bodies += 1;
  let gone = false;
  return { state: { weight: "3d", webgl: "ready", moving: false, yaw: 0, pitch: 0, fold: 180, torch: 0, ring: null }, set() {}, destroy() { if (!gone) bodies -= 1; gone = true; } };
};
globalThis.matchMedia = () => ({ matches: false });
globalThis.document = {
  hidden: false,
  startViewTransition(change) {
    let done;
    const finished = new Promise((ready) => (done = ready));
    changes.push(() => { change(); done(); });
    return { finished };
  },
};
const { attachPhone3D } = await import("../src/stage/parts/phone-3d.ts");
const pause = (ms) => new Promise((ready) => setTimeout(ready, ms));
/** The browser makes the changes it was given. */
const paint = async () => {
  while (changes.length > 0) changes.shift()();
  await pause(5);
};

beforeEach(() => {
  bodies = 0;
  changes = [];
});

test("2D asked for while the body is on its way back ends without a body", async () => {
  const phone = attachPhone3D({});
  phone.set({ weight: "light" });
  await pause(200);
  await paint();
  assert.deepEqual([bodies, phone.state.weight], [0, "light"]);
  phone.set({ weight: "3d" });
  phone.set({ weight: "light" });
  await paint();
  await pause(200);
  await paint();
  assert.deepEqual([bodies, phone.state.weight], [0, "light"]);
});

test("3D asked for while the body is about to go keeps it", async () => {
  const phone = attachPhone3D({});
  phone.set({ weight: "light" });
  await pause(200);
  assert.equal(changes.length, 1);
  phone.set({ weight: "3d" });
  await paint();
  assert.deepEqual([bodies, phone.state.weight], [1, "3d"]);
});

test("nothing comes after destroy()", async () => {
  const phone = attachPhone3D({});
  phone.set({ weight: "light" });
  await pause(200);
  await paint();
  phone.set({ weight: "3d" });
  phone.destroy();
  await paint();
  assert.equal(bodies, 0);
});

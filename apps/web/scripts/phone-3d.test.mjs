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
/** When a body draws its pictures after it was asked for something (ms), whether it moves in each, and where it has turned to. */
let pictures = [[10, false, 0]];
/** The body that was made last. */
let latest;
globalThis.attachBody = (_frame, { onFrame }) => {
  bodies += 1;
  let gone = false;
  latest = { weight: "3d", webgl: "ready", moving: false, yaw: 0, pitch: 0, fold: 180, torch: 0, ring: null };
  const mine = latest;
  return {
    get state() { return { ...mine }; },
    set() {
      for (const [after, moving, yaw] of pictures) setTimeout(() => {
        if (gone) return;
        Object.assign(mine, { moving, yaw });
        onFrame({ ...mine });
      }, after);
    },
    destroy() { if (!gone) bodies -= 1; gone = true; },
  };
};
globalThis.matchMedia = () => ({ matches: false });
/** The browser skips the fade, as it does in a tab that is hidden just then. */
let skips = false;
globalThis.document = {
  hidden: false,
  startViewTransition(change) {
    let done;
    const finished = new Promise((ready) => (done = ready));
    changes.push(() => { change(); done(); });
    return { ready: skips ? Promise.reject(new Error("skipped")) : Promise.resolve(), finished };
  },
};
const { attachPhone3D } = await import("../src/stage/parts/phone-3d.ts");
const { again } = await import("../src/stage/again.ts");
const pause = (ms) => new Promise((ready) => setTimeout(ready, ms));
/** The browser makes the changes it was given. */
const paint = async () => {
  while (changes.length > 0) changes.shift()();
  await pause(5);
};

beforeEach(() => {
  bodies = 0;
  changes = [];
  pictures = [[10, false, 0]];
  skips = false;
});

test("on a slow computer the body is there until it has turned to the front", async () => {
  const phone = attachPhone3D({});
  await pause(20);
  latest.yaw = -32;
  // The first picture is of a change on the frame, before the turn has begun: it still says that nothing moves.
  pictures = [[5, false, -32], [300, true, -20], [600, false, 0]];
  phone.set({ weight: "light" });
  await pause(500);
  assert.equal(changes.length, 0, "it hasn't faced the viewer yet");
  await pause(200);
  assert.equal(changes.length, 1);
  await paint();
  assert.equal(phone.state.weight, "light");
});

test("a body that isn't drawn at all is not waited for", async () => {
  const phone = attachPhone3D({});
  await pause(20);
  latest.yaw = -32;
  pictures = [];
  phone.set({ weight: "light" });
  await pause(1700);
  assert.equal(changes.length, 1);
  phone.destroy();
});

test("the state is the body's own, also between two pictures", async () => {
  const phone = attachPhone3D({});
  await pause(20);
  latest.yaw = 12;
  assert.equal(phone.state.yaw, 12);
  phone.destroy();
});

test("a part that doesn't load is asked for once more", async () => {
  const fails = async () => { throw new TypeError("Failed to fetch dynamically imported module: data:text/javascript,export const part = 'a stranger'; //x.js"); };
  const whole = ({ part }) => part !== undefined;
  // What the second try asks for is the address it was given, whatever the error names.
  const soon = [5, 300];
  assert.equal((await again(fails, "data:text/javascript,export const part = 'there'; //", whole, soon)).part, "there");
  assert.equal((await again(async () => ({ part: "at once" }), "data:text/javascript,throw 1 //", whole, soon)).part, "at once");
  // An answer that isn't the part counts as none, both times.
  assert.equal((await again(async () => ({}), "data:text/javascript,export const part = 'there'; //", whole, soon)).part, "there");
  await assert.rejects(again(fails, "data:text/javascript,export const other = 1; //", whole, soon));
  // One that never answers counts as none too, both times.
  const never = () => new Promise(() => {});
  assert.equal((await again(never, "data:text/javascript,export const part = 'there'; //", whole, soon)).part, "there");
  await assert.rejects(again(never, "data:text/javascript,await new Promise((ready) => setTimeout(ready, 1000)); //", whole, soon), /doesn't answer/);
});

// An unhandled rejection fails the test file.
test("a fade that the browser skips is no fault, and the change is made", async () => {
  skips = true;
  const phone = attachPhone3D({});
  phone.set({ weight: "light" });
  await pause(200);
  await paint();
  assert.deepEqual([bodies, phone.state.weight], [0, "light"]);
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

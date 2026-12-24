// The phone beside an article, as far as node can tell: a wish that ends early leaves nobody listening
// (src/components/demos/phone/until.ts), and a phone in another one's place stands as that did (stand.ts), with the library's
// own hand on it. The rest is in ./stage-spec.mjs, parts `demos` and `apps`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHand } from "../../../packages/phone-sim/dist/3d/turning.js";
import { standAs, turning } from "../src/components/demos/phone/stand.ts";
import { untilLight } from "../src/components/demos/phone/until.ts";

const phoneOf = (weight) => {
  const hearers = new Set();
  return { hearers, state: { weight }, subscribe: (fn) => (hearers.add(fn), () => hearers.delete(fn)), says: (now) => [...hearers].forEach((fn) => fn({ weight: now })) };
};

test("it waits for the light frame, and then listens no more", async () => {
  const phone = phoneOf("3d");
  let there = false;
  const done = untilLight(phone, new AbortController().signal).then(() => (there = true));
  phone.says("3d");
  await new Promise((next) => setTimeout(next));
  assert.deepEqual([there, phone.hearers.size], [false, 1]);
  phone.says("light");
  await done;
  assert.equal(phone.hearers.size, 0);
  await untilLight(phoneOf("light"), new AbortController().signal);
});

test("a wish that is taken back ends the waiting at once", async () => {
  const phone = phoneOf("3d");
  for (let i = 0; i < 5; i += 1) {
    const wish = new AbortController();
    const done = untilLight(phone, wish.signal);
    assert.equal(phone.hearers.size, 1, "never more than the one that is wanted");
    wish.abort();
    await done;
  }
  assert.equal(phone.hearers.size, 0);
  const gone = new AbortController();
  gone.abort();
  await untilLight(phone, gone.signal);
  assert.equal(phone.hearers.size, 0);
});

test("a phone turns while its angles change, and not while only its ring or its paint settles", () => {
  const hearers = new Set();
  const phone = { state: { yaw: 180, pitch: 0 }, subscribe: (fn) => (hearers.add(fn), () => hearers.delete(fn)) };
  const picture = (yaw, pitch, moving) => { phone.state = { yaw, pitch, moving }; for (const hear of hearers) hear(phone.state); };
  const turns = turning(phone, false);
  assert.equal(turns(), false);
  picture(180, 0, true); // the ring's light comes
  assert.equal(turns(), false);
  picture(171, 0, true);
  assert.equal(turns(), true);
  picture(168, 1, true);
  picture(168, 1, true); // the library draws one twice now and then
  assert.equal(turns(), true);
  picture(167.9, 1, false); // the last one of a turn
  assert.equal(turns(), false);
  // One that was sent on its way and has drawn nothing yet turns already.
  const sent = turning(phone, true);
  assert.equal(sent(), true);
  picture(167.9, 1, true);
  assert.equal(sent(), true);
  for (let i = 0; i < 3; i += 1) picture(167.9, 1, true); // its ring's light still comes, and it stands
  assert.equal(sent(), false);
});

test("a phone in another one's place stands as that did at once, and is let go", () => {
  for (const [yaw, pitch] of [[-32, 6], [180, 0], [-395, -12], [90, 40], [0, 45], [12, -45]]) {
    const springs = Object.fromEntries(["yaw", "pitch"].map((axis) => [axis, { x: 0, v: 3, to: 9, held: false }]));
    const phone = { ...createHand(springs, () => false, () => false, () => {}), get state() { return { yaw: springs.yaw.x, pitch: springs.pitch.x }; } };
    standAs(phone, { yaw, pitch });
    for (const [axis, want] of Object.entries({ yaw, pitch })) {
      assert.ok(Math.abs(springs[axis].x - want) < 0.05, `${axis} ${want}: ${springs[axis].x}`);
      assert.deepEqual([springs[axis].held, springs[axis].v, springs[axis].to], [false, 0, want], axis);
    }
  }
});

// The phone beside an article, as far as node can tell: a wish that ends early leaves nobody listening
// (src/components/demos/phone/until.ts). The rest is in ./stage-spec.mjs, part `demos`.
import assert from "node:assert/strict";
import { test } from "node:test";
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

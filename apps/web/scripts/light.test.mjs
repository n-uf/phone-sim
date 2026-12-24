// The flash of the site (src/stage/light.ts): never more than three times in any second, and softly with less motion.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SOFTLY, createLight } from "../src/stage/light.ts";

/** A clock that goes on when it is told to; a picture comes every 16 ms. */
const clock = () => {
  let now = 0;
  let id = 0;
  const due = new Map();
  const at = (run, ms) => (due.set((id += 1), [now + ms, run]), id);
  return {
    now: () => now,
    later: at,
    forget: (one) => due.delete(one),
    picture: (run) => at(run, 16),
    dismiss: (one) => due.delete(one),
    pass(ms) {
      const end = now + ms;
      for (;;) {
        const next = [...due].filter(([, [time]]) => time <= end).sort((a, b) => a[1][0] - b[1][0])[0];
        if (next === undefined) break;
        due.delete(next[0]);
        now = Math.max(now, next[1][0]);
        next[1][1]();
      }
      now = end;
    },
  };
};
const made = (calm = false) => {
  const time = clock();
  const seen = [[0, 0]];
  const light = createLight((brightness) => seen.push([time.now(), brightness]), () => calm, time);
  /** The most that it lit up from dark within any second. */
  const most = () => {
    const rises = seen.filter(([, to], i) => i > 0 && to >= 0.5 && seen[i - 1][1] < 0.5).map(([at]) => at);
    return Math.max(0, ...rises.map((from) => rises.filter((at) => at >= from && at < from + 1000).length));
  };
  return { time, seen, light, most, last: () => seen.at(-1)[1] };
};

test("switched thirty times a second for ten seconds it lights up three times a second at most", () => {
  for (const calm of [false, true]) {
    const { time, light, most, last } = made(calm);
    for (let i = 0; i < 300; i += 1) {
      light.set(i % 2);
      time.pass(33);
    }
    light.set(1);
    time.pass(3000);
    assert.ok(most() <= 3 && most() >= 1, String(most()));
    assert.equal(last(), 1, "the last wish counts");
  }
});

test("a single press is answered at once, and going dark never waits", () => {
  const { time, seen, light, last } = made();
  light.set(1);
  assert.deepEqual(seen.at(-1), [0, 1]);
  for (let i = 0; i < 5; i += 1) {
    time.pass(100);
    light.set(i % 2);
    if (i % 2 === 0) assert.equal(last(), 0);
  }
});

test("a wish that waits is overtaken by the next", () => {
  const { time, seen, light } = made();
  for (let i = 0; i < 3; i += 1) {
    light.set(1);
    light.set(0);
  }
  light.set(1); // the fourth within a second
  light.set(0);
  time.pass(5000);
  assert.deepEqual(seen.at(-1), [0, 0]);
});

test("with less motion no picture is much brighter or darker than the one before", () => {
  const { time, seen, light, last } = made(true);
  light.set(1);
  time.pass(SOFTLY / 2);
  light.set(0);
  time.pass(100);
  light.set(1);
  time.pass(2000);
  for (let i = 1; i < seen.length; i += 1) assert.ok(Math.abs(seen[i][1] - seen[i - 1][1]) < 0.07, `${seen[i - 1]} ${seen[i]}`);
  assert.equal(last(), 1);
  // It is bright to the eye long before its middle, so it begins very dim: a tenth of the way in it has a thousandth of its light.
  const { time: again, seen: first, light: other } = made(true);
  other.set(1);
  again.pass(SOFTLY / 10);
  assert.ok(first.at(-1)[1] > 0 && first.at(-1)[1] < 0.0015, String(first.at(-1)));
});

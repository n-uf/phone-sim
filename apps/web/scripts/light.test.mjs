// The flashes of the site (src/stage/light.ts): together never more than three times in any second, and softly with less motion.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SOFTLY, createLight } from "../src/stage/light.ts";

/** A clock that goes on when it is told to. A picture comes every 16 ms, and none while the page is hidden. */
const clock = () => {
  let now = 0;
  let id = 0;
  let hidden = false;
  const due = new Map();
  const seen = new Set();
  const at = (run, ms, picture = false) => {
    const mine = (id += 1);
    due.set(mine, { time: now + ms, run, picture });
    return () => due.delete(mine);
  };
  return {
    now: () => now,
    later: (run, ms) => at(run, ms),
    picture: (run) => at(run, 16, true),
    seen(run) {
      if (!hidden) return null;
      seen.add(run);
      return () => seen.delete(run);
    },
    hide: () => (hidden = true),
    show() {
      hidden = false;
      for (const one of due.values()) if (one.picture) one.time = Math.max(one.time, now + 16);
      for (const run of [...seen]) {
        seen.delete(run);
        run();
      }
    },
    pass(ms) {
      const end = now + ms;
      for (;;) {
        const next = [...due].filter(([, { time, picture }]) => time <= end && !(picture && hidden)).sort((a, b) => a[1].time - b[1].time)[0];
        if (next === undefined) break;
        due.delete(next[0]);
        now = Math.max(now, next[1].time);
        next[1].run();
      }
      now = end;
    },
  };
};
/** A page with some lights. `seen` has each brightness of each, as a phone draws it: in a hidden page nothing is. */
const page = ({ calm = false, lights = 1 } = {}) => {
  const time = clock();
  const rises = [];
  const now = { calm };
  const all = Array.from({ length: lights }, () => {
    const seen = [[0, 0]];
    return { seen, light: createLight((brightness) => seen.push([time.now(), brightness]), () => now.calm, time, rises), last: () => seen.at(-1)[1] };
  });
  /** The most that they lit up from dark within any second. */
  const most = () => {
    const ups = all.flatMap(({ seen }) => seen.filter(([, to], i) => i > 0 && to >= 0.5 && seen[i - 1][1] < 0.5).map(([at]) => at));
    return Math.max(0, ...ups.map((from) => ups.filter((at) => at >= from && at < from + 1000).length));
  };
  return { time, now, all, most, ...all[0] };
};
const flicker = ({ time }, light, times, ms = 33) => {
  for (let i = 0; i < times; i += 1) {
    light.set((i + 1) % 2);
    time.pass(ms);
  }
};

test("switched thirty times a second for ten seconds it lights up three times a second at most", () => {
  for (const calm of [false, true]) {
    const one = page({ calm });
    flicker(one, one.light, 300);
    one.light.set(1);
    one.time.pass(3000);
    assert.ok(one.most() <= 3 && one.most() >= 1, String(one.most()));
    assert.equal(one.last(), 1, "the last wish counts");
  }
});

test("a single press is answered at once, and going dark never waits", () => {
  const { time, seen, light, last } = page();
  light.set(1);
  assert.deepEqual(seen.at(-1), [0, 1]);
  for (let i = 0; i < 5; i += 1) {
    time.pass(100);
    light.set(i % 2);
    if (i % 2 === 0) assert.equal(last(), 0);
  }
});

test("a wish that waits is overtaken by the next", () => {
  const one = page();
  flicker(one, one.light, 6, 0);
  one.light.set(1); // the fourth within a second
  one.light.set(0);
  one.time.pass(5000);
  assert.deepEqual(one.seen.at(-1), [0, 0]);
});

test("the lights of a page share the three", () => {
  const two = page({ lights: 2 });
  const [first, second] = two.all;
  flicker(two, first.light, 6, 20);
  flicker(two, second.light, 6, 20);
  second.light.set(1);
  assert.equal(second.last(), 0, "the first has had them all");
  two.time.pass(3000);
  assert.equal(second.last(), 1);
  assert.ok(two.most() <= 3, String(two.most()));
});

test("in a hidden tab nothing lights up, and what waited counts when it is seen", () => {
  const { time, seen, light, last, most } = page();
  flicker({ time }, light, 6, 20);
  light.set(1); // waits for its turn, and the tab is hidden meanwhile
  time.hide();
  time.pass(5000);
  assert.equal(last(), 0);
  time.show();
  assert.equal(last(), 1);
  for (let i = 0; i < 8; i += 1) {
    light.set(i % 2);
    time.pass(30);
  }
  light.set(0);
  time.pass(3000);
  assert.ok(most() <= 3, JSON.stringify(seen.slice(-12)));
});

test("a tab that comes back goes on softly from where the light was", () => {
  const { time, seen, light, last } = page({ calm: true });
  light.set(1);
  time.pass(100);
  const before = last();
  time.hide();
  time.pass(10_000);
  time.show();
  time.pass(16);
  assert.ok(last() < 0.02, `${before} ${last()}`);
  time.pass(SOFTLY);
  assert.equal(last(), 1);
  assert.ok(seen.every(([, v], i) => i === 0 || v - seen[i - 1][1] < 0.2));
});

test("with less motion no picture is much brighter or darker than the one before", () => {
  const { time, seen, light, last } = page({ calm: true });
  light.set(1);
  time.pass(SOFTLY / 2);
  light.set(0);
  time.pass(100);
  light.set(1);
  time.pass(2000);
  for (let i = 1; i < seen.length; i += 1) assert.ok(Math.abs(seen[i][1] - seen[i - 1][1]) < 0.07, `${seen[i - 1]} ${seen[i]}`);
  assert.equal(last(), 1);
  // It is bright to the eye long before its middle, so it begins very dim: a tenth of the way in it has a thousandth of its light.
  const other = page({ calm: true });
  other.light.set(1);
  other.time.pass(SOFTLY / 10);
  assert.ok(other.last() > 0 && other.last() < 0.0015, String(other.last()));
});

test("a soft rise counts from when it is bright, also when less motion is switched off then", () => {
  const { time, now, light, most, seen } = page({ calm: true });
  light.set(1);
  time.pass(SOFTLY + 20);
  now.calm = false;
  for (let i = 0; i < 12; i += 1) {
    light.set(i % 2);
    time.pass(30);
  }
  light.set(0);
  time.pass(3000);
  assert.ok(most() <= 3, JSON.stringify(seen.filter(([, v]) => v === 0 || v === 1)));
});

test("a light whose phone has gone begins in the dark, and what it did still counts", () => {
  const one = page();
  flicker(one, one.light, 5, 10); // three, the last still on
  one.light.end();
  one.light.set(1);
  assert.equal(one.seen.filter(([, v]) => v === 1).length, 3, "the fourth waits");
  one.time.pass(3000);
  assert.equal(one.seen.filter(([, v]) => v === 1).length, 4);
  one.light.end();
  one.time.pass(3000);
  one.light.set(1);
  assert.equal(one.seen.filter(([, v]) => v === 1).length, 5, "a tap on a new phone lights it at once");
});

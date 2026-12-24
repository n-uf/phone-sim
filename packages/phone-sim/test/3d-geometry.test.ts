// The 3D body's arithmetic: turns, planes and the way back from the window to a pane, the hinge, springs, meshes and
// models. Pure, so it runs without a DOM.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DEVICE_PRESETS, defineDevicePreset } from "../src/index.js";
import { biasOf, hinge } from "../src/3d/hinge.js";
import { add, apply, dot, mul, rotate, type Mat3, type Vec3 } from "../src/3d/matrix.js";
import { buildMesh, CORNER, STRIDE } from "../src/3d/mesh.js";
import { mix, modelOf, torchOf, type Glass, type PhoneModel } from "../src/3d/models.js";
import { linear, paintOf } from "../src/3d/paint.js";
import { faces, placePlane, project, toMatrix3d, unproject, type Face, type Plane } from "../src/3d/plane.js";
import { anglesOf, PHONE_POSTURES } from "../src/3d/poses.js";
import { ringOf } from "../src/3d/ring.js";
import { advance, jump, shine, spring } from "../src/3d/springs.js";
import { partAt, torchSeen, type Drawn } from "../src/3d/tap.js";

const degrees = fc.double({ min: -360, max: 360, noNaN: true });
const near = (a: readonly number[], b: readonly number[], digits = 9): void => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], digits));
const glass = (w: number, h: number, cover = false, r = 64): Glass => ({ w, h, r, cover });

const PHONES: Readonly<Record<string, PhoneModel>> = {
  "iphone-18-pro": modelOf("iphone-18-pro", glass(402, 874)),
  "iphone-18-pro-max": modelOf("iphone-18-pro-max", glass(440, 956)),
  "iphone-air": modelOf("iphone-air", glass(420, 912)),
  android: modelOf("android", glass(412, 915)),
  "iphone-duo": modelOf("iphone-duo", glass(951, 669)),
  iphone: modelOf("iphone", glass(390, 844, false, 40)),
  "one of my own": modelOf("mine", glass(300, 500, false, 20)),
  "clamped by its container": modelOf("iphone-18-pro", glass(300, 520)),
  "a clamped foldable, shut": modelOf("iphone-duo", glass(300, 440, true)),
};
const duo = PHONES["iphone-duo"];

describe("matrices", () => {
  it("turn without stretching, and in the order they are written", async () => {
    await fc.assert(
      fc.property(fc.constantFrom(0, 1, 2), degrees, fc.constantFrom(0, 1, 2), degrees, fc.tuple(degrees, degrees, degrees), (i, a, j, b, v) => {
        const [A, B] = [rotate(i as 0, a), rotate(j as 0, b)];
        near(apply(mul(A, B), v), apply(A, apply(B, v)), 6);
        expect(Math.hypot(...apply(A, v))).toBeCloseTo(Math.hypot(...v), 6);
      }),
    );
  });
  it("turn the way CSS does", () => {
    near(apply(rotate(2, 90), [1, 0, 0]), [0, 1, 0]); // clockwise on a screen whose y runs down
    near(apply(rotate(1, 90), [0, 0, 1]), [1, 0, 0]);
    near(apply(rotate(0, 90), [0, 1, 0]), [0, 0, 1]);
  });
});

/** Every face a pane can lie on, as the posture holds it. */
function faceOn(id: keyof typeof PHONE_POSTURES, view: { yaw: number; pitch: number }): readonly { readonly name: string; readonly plane: Plane }[] {
  const { fold, orientation } = PHONE_POSTURES[id];
  const quarter = orientation === "portrait" ? 0 : orientation === "landscape" ? -1 : 1;
  const root = mul(mul(rotate(0, view.pitch), rotate(1, view.yaw)), rotate(2, quarter * 90));
  const { turns, shift } = hinge(fold, biasOf(fold, quarter), duo.w);
  const T = apply(root, shift);
  const put = (name: string, R: Mat3, face: Face): { name: string; plane: Plane } => ({ name, plane: placePlane(mul(root, R), T, 0.8, face, { x: 19, y: 7, w: 475, h: 669 }, -quarter) });
  const { inner, cover } = duo;
  return [
    put("the left half", turns[0], { at: [-inner.w / 2, 0, 0], out: 1, w: inner.w, h: inner.h }),
    put("the right half", turns[1], { at: [inner.w / 2, 0, 0], out: 1, w: inner.w, h: inner.h }),
    put("the cover", turns[0], { at: [-duo.w / 2, 0, -duo.d - 0.35], out: -1, w: cover.w, h: cover.h }),
  ];
}
const DEPTH = 2905 * 0.8;
const POSTURES = Object.keys(PHONE_POSTURES) as (keyof typeof PHONE_POSTURES)[];

describe("a pane in space", () => {
  it.each(POSTURES)("%s: the way back from the window is the inverse of the projection, on every face", async (id) => {
    await fc.assert(
      fc.property(fc.double({ min: -180, max: 180, noNaN: true }), fc.double({ min: -45, max: 45, noNaN: true }), fc.double({ min: 0, max: 669, noNaN: true }), fc.double({ min: 0, max: 669, noNaN: true }), (yaw, pitch, x, y) => {
        for (const { plane } of faceOn(id, { yaw, pitch })) {
          // Not from a view along the glass, where a hair's breadth is the whole page.
          const across = dot(plane.n, [0, 0, 1]);
          if (Math.abs(across) < 0.15 || !faces(plane, DEPTH)) continue;
          near(unproject(plane, DEPTH, ...project(plane, DEPTH, x, y)), [x, y], 4);
        }
      }),
    );
  });

  it.each(POSTURES)("%s: the CSS matrix puts a point where the projection says, and leaves no depth", (id) => {
    for (const { plane } of faceOn(id, { yaw: 23, pitch: -8 })) {
      const from = [-210, -340] as const;
      const m = toMatrix3d(plane, DEPTH, from).slice(9, -1).split(",").map(Number);
      expect(m).toHaveLength(16);
      expect([m[2], m[6], m[14], m[15]]).toEqual([0, 0, 0, 1]);
      for (const [x, y] of [[0, 0], [475, 0], [120, 669]]) {
        const w = m[3] * x + m[7] * y + m[15];
        near([(m[0] * x + m[4] * y + m[12]) / w + from[0], (m[1] * x + m[5] * y + m[13]) / w + from[1]], project(plane, DEPTH, x, y), 6);
      }
    }
  });

  it("lies where the light frame has it, seen from the front", () => {
    const { inner, d } = PHONES["iphone-18-pro"];
    for (const [quarter, region, corner] of [[0, { x: 16, y: 16, w: 402, h: 874 }, [-217, -453]], [1, { x: 16, y: 16, w: 874, h: 402 }, [-453, -217]], [-1, { x: 16, y: 16, w: 874, h: 402 }, [-453, -217]]] as const) {
      const plane = placePlane(rotate(2, -quarter * 90), [0, 0, -d / 2], 1, { at: [0, 0, d / 2], out: 1, w: inner.w, h: inner.h }, region, quarter);
      near(plane.o, [...corner, 0]);
      near(plane.x, [1, 0, 0]);
      near(plane.y, [0, 1, 0]);
      expect(faces(plane, 2905)).toBe(true);
    }
  });
});

describe("the hinge", () => {
  const { w } = duo;
  const edges = (fold: number, bias: number): readonly [Vec3, Vec3, Vec3] => {
    const { turns, shift } = hinge(fold, bias, w);
    return [add(apply(turns[0], [-w, 0, 0]), shift), add(apply(turns[1], [w, 0, 0]), shift), shift];
  };
  it("holds flat halves in one sheet, whatever the bias", () => {
    for (const bias of [0, 0.62, 1]) {
      const [left, right, middle] = edges(180, bias);
      near(left, [-w, 0, 0]);
      near(right, [w, 0, 0]);
      near(middle, [0, 0, 0]);
    }
  });
  it("lays closed halves face to face", () => {
    for (const quarter of [-1, 0, 1]) {
      const { turns } = hinge(0, biasOf(0, quarter), w);
      near(apply(turns[0], [0, 0, 1]), apply(turns[1], [0, 0, -1]));
      near(apply(turns[0], [-w, 0, 0]), apply(turns[1], [w, 0, 0]));
      near(apply(turns[1], [0, 0, 1]), [0, 0, 1]); // the right one lies still
    }
  });
  it("has the angle it is asked for between the halves", async () => {
    await fc.assert(
      fc.property(fc.double({ min: 0, max: 180, noNaN: true }), fc.double({ min: 0, max: 1.5, noNaN: true }), (fold, bias) => {
        const { turns } = hinge(fold, bias, w);
        expect(dot(apply(turns[0], [-1, 0, 0]), apply(turns[1], [1, 0, 0]))).toBeCloseTo(Math.cos((fold * Math.PI) / 180), 9);
      }),
    );
  });
  it("stands level on its two free edges", () => {
    for (const fold of [20, 56, 89]) {
      const [left, right, top] = edges(fold, biasOf(fold, 1)).map((v) => apply(rotate(2, 90), v));
      expect(left[1]).toBeCloseTo(right[1], 9);
      expect(top[1]).toBeLessThan(left[1]);
    }
  });
  it("stays in its middle", () => {
    for (const fold of [0, 56, 104, 122, 180]) {
      const xs = edges(fold, biasOf(fold, 0)).map((v) => v[0]);
      expect(Math.min(...xs) + Math.max(...xs)).toBeCloseTo(0, 9);
    }
  });
});

describe("the ring", () => {
  const rings = [[217, 453], [453, 217], [497, 356], [249, 356]].map(([wide, foot]) => ({ wide, foot, ring: ringOf(wide, foot, 40, 0.8, DEPTH) }));
  it("has its near edge at the same distance under the foot, however wide it is", () => {
    for (const { foot, ring } of rings) {
      const [x, y] = ring.at(0, 1);
      expect(x).toBeCloseTo(0, 9);
      expect(y - foot * 0.8).toBeCloseTo(188 * 0.8, 9);
    }
  });
  it("goes round the phone, and says how far it is seen", () => {
    for (const { wide, ring } of rings) {
      const xs = Array.from({ length: 361 }, (_, i) => ring.at(i, 0)[0]);
      expect(Math.max(...xs)).toBeGreaterThan(wide * 0.8);
      expect(Math.max(...xs)).toBeCloseTo(ring.reach[0], 0);
      expect(ring.at(180, 0)[1]).toBeLessThan(ring.at(0, 0)[1]);
    }
  });
  it("is drawn where it says, and turns with the phone", () => {
    const { ring } = rings[0];
    for (const [degrees, y] of [[0, 0], [30, 0.5], [-70, 1]] as const) {
      const a = ((degrees - 40) * Math.PI) / 180; // the phone's own angle there: it is turned by 40
      const p = add(apply(ring.R, [Math.sin(a), y, Math.cos(a)]), ring.T);
      const k = DEPTH / (DEPTH - p[2]);
      near([p[0] * k, p[1] * k], ring.at(degrees, y), 6);
    }
  });
});

describe("springs", () => {
  const settle = (s: ReturnType<typeof spring>, frame = 1 / 60): number => {
    let seconds = 0;
    while (advance([s], frame)) {
      seconds += frame;
      if (seconds > 20) throw new Error("never at rest");
    }
    return seconds;
  };
  it("arrive exactly, soon, and with hardly a swing past", () => {
    for (const k of [60, 80, 260, 420]) {
      const s = spring(0, k, 0.02);
      s.to = 90;
      let most = 0;
      while (advance([s], 1 / 120)) most = Math.max(most, s.x);
      expect([s.x, s.v]).toEqual([90, 0]);
      expect(most).toBeLessThan(91);
    }
    const s = spring(0, 60, 0.02);
    s.to = 90;
    expect(settle(s)).toBeLessThan(2.5);
  });
  it("light a torch in about 90 ms, a little over its goal, and put it out in about 220 ms without that", () => {
    const run = (on: boolean): readonly [reached: number, most: number, least: number] => {
      const s = spring(on ? 0 : 1, 400);
      shine(s, on ? 1 : 0);
      let [reached, most, least, t] = [0, 0, 1, 0];
      while (advance([s], 1 / 240)) {
        t += 1000 / 240;
        if (reached === 0 && (on ? s.x >= 0.98 : s.x <= 0.04)) reached = t;
        [most, least] = [Math.max(most, s.x), Math.min(least, s.x)];
      }
      expect(s.x).toBe(on ? 1 : 0);
      return [reached, most, least];
    };
    const [up, over] = run(true);
    expect(Math.abs(up - 90)).toBeLessThan(12);
    expect(over).toBeGreaterThan(1.02);
    expect(over).toBeLessThan(1.08);
    const [down, , under] = run(false);
    expect(Math.abs(down - 220)).toBeLessThan(30);
    expect(under).toBeGreaterThan(-0.004);
  });
  it("light a torch as bright as it is asked to, and from there straight to full", () => {
    const s = spring(0, 400);
    const run = (to: number): readonly number[] => {
      shine(s, to);
      const seen = [s.x];
      while (advance([s], 1 / 240)) seen.push(s.x);
      return seen;
    };
    expect(Math.max(...run(0.65))).toBeLessThan(0.7);
    expect(s.x).toBe(0.65);
    const on = run(1);
    expect(on.every((x, i) => x >= 0.65 && (i === 0 || i > 20 || x > on[i - 1]))).toBe(true);
    // Darker, but not dark: as slowly as it goes out, and not below.
    expect(Math.min(...run(0.3))).toBeGreaterThan(0.297);
  });
  it("go the same way at any frame rate", () => {
    const at = (frame: number): number => {
      const s = spring(0, 80, 0.02);
      s.to = 100;
      for (let t = 0; t < 0.3 - 1e-9; t += frame) advance([s], frame);
      return s.x;
    };
    expect(at(1 / 120)).toBeCloseTo(at(1 / 60), 6);
    expect(at(1 / 20)).toBeCloseTo(at(1 / 60), 6);
  });
  it("still move when two frames have the same time", () => {
    for (const to of [90, null]) {
      const s = spring(0, 80, 0.02);
      s.to = to;
      s.v = 100;
      expect(advance([s], 0)).toBe(true);
      expect([s.x, s.v]).toEqual([0, 100]);
    }
  });
  it("say at once that nothing moves", () => {
    const s = spring(3, 80);
    expect(advance([s], 1 / 60)).toBe(false);
    s.to = 5;
    s.held = true;
    expect(advance([s], 1 / 60)).toBe(false);
    expect(s.x).toBe(3);
    s.held = false;
    jump(s, 7);
    expect(advance([s], 1 / 60)).toBe(false);
  });
  it("spin freely until friction stops them, and click into a quarter turn close by", async () => {
    await fc.assert(
      fc.property(fc.double({ min: -360, max: 360, noNaN: true }), fc.double({ min: -900, max: 900, noNaN: true }), (x, v) => {
        const s = spring(x, 80, 0.02);
        s.to = null;
        s.v = v;
        settle(s);
        const quarters = s.x / 90;
        const off = Math.abs(quarters - Math.round(quarters)) * 90;
        expect(off === 0 || off > 7.9).toBe(true);
        expect(Math.abs(s.x - (x + v / 2.4))).toBeLessThan(10);
      }),
    );
  });
});

describe("meshes", () => {
  it.each(Object.entries(PHONES))("%s: every normal is a unit and every triangle has a size", (_, phone) => {
    const { vertices, indices, parts } = buildMesh(phone);
    const count = vertices.length / STRIDE;
    expect(Number.isInteger(count)).toBe(true);
    let bad = 0;
    for (let i = 0; i < vertices.length; i += STRIDE) {
      if (Math.abs(Math.hypot(vertices[i + 3], vertices[i + 4], vertices[i + 5]) - 1) > 1e-6) bad++;
      if (!vertices.subarray(i, i + STRIDE).every(Number.isFinite)) bad++;
    }
    expect(bad).toBe(0);
    let flat = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => vertices.subarray(indices[i + k] * STRIDE, indices[i + k] * STRIDE + 3));
      const p = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const q = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      if (Math.hypot(p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]) / 2 < 5e-4) flat++;
    }
    expect(flat).toBe(0);
    expect(Math.max(...indices)).toBeLessThan(count);
    expect(parts).toHaveLength(phone.folds ? 5 : 3); // the ring and the torch's bloom are the last
    expect(parts.at(-1)?.[1]).toBe(torchOf(phone) === null ? 0 : 6);
    expect(parts.reduce((sum, [start, length]) => (expect(start).toBe(sum), sum + length), 0)).toBe(indices.length);
    expect(indices.length / 3).toBeLessThan(20000);
  });
  it("are as wide, tall and deep as the phone", () => {
    const { vertices } = buildMesh(PHONES["iphone-18-pro"]);
    const { w, h, d, plate } = PHONES["iphone-18-pro"];
    const along = (axis: number): number[] => Array.from({ length: vertices.length / STRIDE }, (_, i) => vertices[i * STRIDE + axis]);
    const most = (list: readonly number[]): number => list.reduce((a, b) => Math.max(a, b));
    expect(most(along(1))).toBeCloseTo(h / 2, 1);
    expect(most(along(0))).toBeCloseTo(w / 2 + 2.8, 1); // with the buttons
    expect(most(along(2))).toBeCloseTo(d / 2, 0);
    expect(-most(along(2).map((z) => -z))).toBeLessThan(-d / 2 - plate[5]);
  });
  it("have a back glass that nowhere sticks out behind the body, also behind very round corners", () => {
    const pill = defineDevicePreset({ id: "pill", width: 300, height: 600, cornerRadius: 150 });
    for (const phone of [...Object.values(PHONES), modelOf("pill", glass(300, 600, false, 150), pill), modelOf("pill", glass(300, 600, false, 110), pill)]) {
      if (phone.folds) continue; // its halves have a middle of their own
      const { vertices } = buildMesh(phone);
      const r = Math.min(phone.r, phone.w / 2);
      let most = Number.NEGATIVE_INFINITY;
      for (let i = 0; i < vertices.length; i += STRIDE) {
        if (vertices[i + 8] !== 2) continue; // the back glass
        const [x, y] = [Math.abs(vertices[i]) - phone.w / 2 + r, Math.abs(vertices[i + 1]) - phone.h / 2 + r];
        most = Math.max(most, x > 0 && y > 0 ? (x ** CORNER + y ** CORNER) ** (1 / CORNER) - r : Math.max(x, y) - r);
      }
      expect(most).toBeLessThan(0);
    }
  });
});

describe("phones", () => {
  it("are the listed ones, or a body stretched around the glass with the same rim", () => {
    const pro = PHONES["iphone-18-pro"];
    expect(modelOf("iphone-18-pro", glass(401, 875))).toBe(pro); // borders are rounded to whole pixels
    const clamped = PHONES["clamped by its container"];
    expect([clamped.inner.w, clamped.inner.h]).toEqual([300, 520]);
    expect(clamped.w - clamped.inner.w).toBeCloseTo(pro.w - pro.inner.w, 9);
    expect(clamped.h - clamped.inner.h).toBeCloseTo(pro.h - pro.inner.h, 9);
    const shut = PHONES["a clamped foldable, shut"];
    expect([shut.cover.w, shut.cover.h]).toEqual([300, 440]);
    expect(shut.folds).toBe(true);
    expect(PHONES["one of my own"].lens.every(([, , r]) => r === 0)).toBe(true);
  });
  it("are as a preset of one's own describes them", () => {
    const body = { width: 334, height: 634, cornerRadius: 50, buttons: [{ id: "side", edge: "left", offset: 100, length: 60 }, { id: "mute", edge: "bottom", offset: 40, length: 20 }] } as const;
    const own = defineDevicePreset({ id: "mine", width: 300, height: 600, cornerRadius: 33, body, body3d: { depth: 40, lens: [[80, 80, 30]], plate: [80, 80, 40, 40, 40, 6] } });
    const mine = modelOf("mine", glass(300, 600, false, 33), own);
    expect([mine.w, mine.h, mine.d, mine.r, mine.inner.r, mine.folds]).toEqual([334, 634, 40, 50, 33, false]);
    expect(mine.buttons.slice(0, 2)).toEqual([[-1, 130, 30, 2.6], [3, 50, 10, 2.6]]);
    expect(mine.lens.map(([, , r]) => r)).toEqual([30, 0, 0]);
    const reach = (phone: PhoneModel): readonly [number, number] => {
      const { vertices } = buildMesh(phone);
      expect(vertices.every(Number.isFinite)).toBe(true);
      // Of what is solid: light may go further.
      return vertices.reduce<[number, number]>(([least, most], v, i) => (i % STRIDE === 1 && vertices[i + 7] < 10 ? [Math.min(least, v), Math.max(most, v)] : [least, most]), [0, 0]);
    };
    // Its lower edge has a button, and nothing sticks out at the upper one.
    near(reach(mine), [-317, 317 + 2.8], 1);
    // It has as many numbers as any other slab, so one can become the other; no button flies about on the way.
    for (const t of [0.2, 0.25, 0.4, 0.5, 0.8]) {
      const between = mix(mine, PHONES.android, t);
      reach(between).forEach((y) => expect(Math.abs(y)).toBeLessThan(between.h / 2 + 3));
    }
    // Without a body it is the plain one around its glass.
    expect(modelOf("bare", glass(300, 600, false, 33), defineDevicePreset({ id: "bare", width: 300, height: 600 })).w).toBeCloseTo(300 + PHONES["one of my own"].w - 300, 9);
  });
  it("fold if their body has a cover, and are built like the listed foldable", () => {
    const listed = DEVICE_PRESETS["iphone-duo"];
    for (const cover of [false, true]) {
      const mine = modelOf("mine", cover ? glass(466, 678, true) : glass(951, 669), listed);
      expect(mine.folds).toBe(true);
      for (const side of ["w", "h", "d"] as const) expect(Math.abs(mine[side] / duo[side] - 1)).toBeLessThan(0.03);
      expect(Math.abs(mine.inner.w / duo.inner.w - 1)).toBeLessThan(0.03);
      expect(mine.cover).toEqual(duo.cover);
      expect(mine.buttons.map(([side]) => side)).toEqual([2, 2, 1, 1]);
      mine.buttons.slice(0, 2).forEach(([, at], i) => expect(Math.abs(at - duo.buttons[i][1])).toBeLessThan(12));
      expect(buildMesh(mix(duo, mine, 0.5)).vertices.every(Number.isFinite)).toBe(true);
    }
  });
  it("the foldable keeps its size in mm, open and closed, around a page of 951 or 466 points", () => {
    expect(modelOf("iphone-duo", glass(951, 669))).toBe(duo);
    expect(modelOf("iphone-duo", glass(466, 678, true))).toBe(duo);
    near([duo.w / 6.037, duo.h / 6.037, duo.inner.w * 2, duo.inner.h, duo.inner.q], [82.3, 117.8, 951, 669, 1]);
    // As far from the edge as before, when 890 larger points filled the same glass.
    expect(Math.abs(duo.inner.w - (445 * 460) / 430)).toBeLessThan(1);
  });
  it("mix into each other within their kind, end to end", () => {
    const [a, b] = [PHONES["iphone-18-pro"], PHONES.android];
    expect(mix(a, b, 0)).toEqual(a);
    expect(mix(a, b, 0.5).w).toBeCloseTo((a.w + b.w) / 2, 9);
    near(mix(a, b, 1).plate, b.plate);
    const { indices } = buildMesh(mix(a, b, 0.37));
    expect(indices.length).toBeGreaterThan(0);
    for (const phone of Object.values(PHONES)) expect(Object.keys(phone).sort()).toEqual(Object.keys(a).sort());
  });
  it("take their paint from two colours", () => {
    const black = [0, 0, 0] as const;
    near(linear([255, 255, 255]), [1, 1, 1]);
    near(linear(black), black);
    const { room } = paintOf([124, 59, 73], [77, 35, 44], black);
    expect(room[0]).toBeGreaterThan(room[1]);
    expect(paintOf(black, black, black).room.every(Number.isFinite)).toBe(true);
  });
});

describe("taps", () => {
  const held = (model: PhoneModel, yaw: number, pitch: number, roll: number, fold: number, unit = 0.8): Drawn => {
    const root = mul(mul(rotate(0, pitch), rotate(1, yaw)), rotate(2, roll));
    const bend = model.folds ? hinge(fold, biasOf(fold, 0), model.w) : null;
    return { model, turns: bend === null ? [root] : bend.turns.map((R) => mul(root, R)), T: bend === null ? [0, 0, 0] : add([0, 0, 0], apply(root, bend.shift), unit), unit, depth: 2905 * unit };
  };
  const onScreen = ({ turns, T, unit, depth }: Drawn, part: number, p: Vec3): readonly [number, number] => {
    const q = add(T, apply(turns[part], p), unit);
    return [(q[0] * depth) / (depth - q[2]), (q[1] * depth) / (depth - q[2])];
  };
  /** What the drawn triangles have at a point: the material of the nearest one. They are laid on the screen once for all points. */
  const drawnOn = ({ turns, T, unit, depth }: Drawn, mesh: ReturnType<typeof buildMesh>): ((X: number, Y: number) => number | null) => {
    const corners: (readonly [x: number, y: number, k: number, material: number])[] = [];
    turns.forEach((R, i) => {
      const [start, length] = mesh.parts[i];
      const known = new Map<number, (typeof corners)[number]>();
      for (let j = start; j < start + length; j++) {
        const index = mesh.indices[j];
        let corner = known.get(index);
        if (corner === undefined) {
          const v = index * STRIDE;
          const q = add(T, apply(R, [mesh.vertices[v], mesh.vertices[v + 1], mesh.vertices[v + 2]]), unit);
          const k = depth / (depth - q[2]);
          known.set(index, (corner = [q[0] * k, q[1] * k, k, mesh.vertices[v + 8]]));
        }
        corners.push(corner);
      }
    });
    return (X, Y) => {
      let [best, material]: [number, number | null] = [-Infinity, null];
      for (let j = 0; j < corners.length; j += 3) {
        const [a, b, c] = [corners[j], corners[j + 1], corners[j + 2]];
        const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        const u = ((X - a[0]) * (c[1] - a[1]) - (Y - a[1]) * (c[0] - a[0])) / area;
        const w = ((b[0] - a[0]) * (Y - a[1]) - (b[1] - a[1]) * (X - a[0])) / area;
        if (!(u >= 0 && w >= 0 && u + w <= 1)) continue;
        const near = a[2] + u * (b[2] - a[2]) + w * (c[2] - a[2]); // 1 / distance runs straight over the screen
        if (near > best) [best, material] = [near, a[3]];
      }
      return material;
    };
  };
  const angle = fc.integer({ min: -180, max: 180 });

  it.each(Object.entries(PHONES))("%s: are of the part that is drawn there, at every angle and fold", async (_, model) => {
    const mesh = buildMesh(model);
    let [asked, wrong, torches] = [0, 0, 0];
    await fc.assert(
      fc.property(angle, fc.integer({ min: -45, max: 45 }), fc.constantFrom(0, 90, -90), fc.integer({ min: 0, max: 180 }), fc.array(fc.tuple(fc.integer({ min: -420, max: 420 }), fc.integer({ min: -420, max: 420 })), { minLength: 60, maxLength: 60 }), (yaw, pitch, roll, fold, points) => {
        const drawn = held(model, yaw, pitch, roll, fold);
        const drawnAt = drawnOn(drawn, mesh);
        for (const [X, Y] of points) {
          const material = drawnAt(X, Y);
          const part = partAt(X, Y, drawn);
          if (part === "torch") {
            const seen = torchSeen(drawn);
            expect(seen).not.toBeNull();
            expect(Math.hypot(X - (seen?.[0] ?? 0), Y - (seen?.[1] ?? 0))).toBeLessThan(Math.max(24, seen?.[2] ?? 0));
            torches++;
            continue;
          }
          asked++;
          // Metal is the side, the rim of the plate and of the cameras; black is where two parts meet.
          const right = material === null ? part === null : material === 1 ? part === null : material === 2 ? part === "back" : material === 3 ? part === "camera" : material === 0 ? part !== null : true;
          if (!right) wrong++;
        }
      }),
      { numRuns: 30 },
    );
    expect(asked).toBeGreaterThan(1200);
    // The very edges: here the body is a box, there it is rounded. In 270 such rounds it was 0.0134 at most.
    expect(wrong / asked).toBeLessThan(0.03);
    if (torchOf(model) === null) expect(torches).toBe(0);
  });
  it("find the torch where it is drawn, with room around it, and only from behind", async () => {
    for (const [name, model] of Object.entries(PHONES)) {
      const torch = torchOf(model);
      expect(torch === null).toBe(["one of my own"].includes(name));
      if (torch === null) continue;
      await fc.assert(
        fc.property(angle, fc.integer({ min: -60, max: 60 }), fc.constantFrom(0, 90, -90), fc.constantFrom(0.25, 0.5, 0.8), fc.integer({ min: 0, max: 359 }), (yaw, pitch, roll, unit, way) => {
          const drawn = held(model, yaw, pitch, roll, 180, unit);
          const seen = torchSeen(drawn);
          if (Math.abs(yaw) < 80) expect(seen).toBeNull();
          if (Math.abs(yaw) > 100) expect(seen).not.toBeNull();
          if (seen === null) return;
          near(seen.slice(0, 2), onScreen(drawn, model.folds ? 1 : 0, torch[0]), 6);
          // Nearly edge on, the other half of a foldable is as close as that, and may be in front.
          if (model.folds && (Math.abs(yaw) < 125 || Math.abs(pitch) > 35)) return;
          // 24 px of the screen across, however small the phone; here a page around it scales it by half.
          for (const [px, far] of [[1, 11.9], [2, 23.8]] as const) {
            expect(partAt(seen[0] + far * Math.cos(way), seen[1] + far * Math.sin(way), drawn, px)).toBe("torch");
          }
          expect(partAt(seen[0] + Math.max(24, seen[2]) * 1.01, seen[1], drawn)).not.toBe("torch");
        }),
      );
    }
  });
  it("keep a camera beside the torch a camera", () => {
    const model = PHONES["iphone-18-pro"];
    const drawn = held(model, 180, 0, 0, 180, 0.3);
    const [lx, ly] = model.lens[2];
    const at = onScreen(drawn, 0, [model.w / 2 - lx - 40, ly - model.h / 2, -model.d / 2 - model.plate[5]]);
    expect(partAt(...at, drawn)).toBe("camera");
  });
  it("tell the edge from the glass and from what is beside the phone", () => {
    for (const model of Object.values(PHONES)) {
      const { w, h } = model;
      const across = model.folds ? w : w / 2;
      const aside = held(model, 90, 0, 0, 180);
      expect(partAt(...onScreen(aside, 0, [-across, 0, model.folds ? -model.d / 2 : 0]), aside)).toBe("side");
      const front = held(model, 0, 0, 0, 180);
      expect(partAt(...onScreen(front, model.folds ? 1 : 0, [across - 2, 0, 0]), front)).toBe("side");
      expect(partAt(...onScreen(front, 0, [-across + 40, 0, 0]), front)).toBeNull();
      expect(partAt(...onScreen(front, 0, [0, h / 2 + 30, 0]), front)).toBeNull();
      // The corner is round.
      expect(partAt(...onScreen(front, 0, [-across + 3, -h / 2 + 3, 0]), front)).toBeNull();
    }
  });
});

describe("views", () => {
  it("are the pose's, or suit how a foldable is held", () => {
    expect(anglesOf("front", true, 0)).toEqual({ yaw: 0, pitch: 0 });
    expect(anglesOf({ yaw: 5, pitch: 6 }, false, null)).toEqual({ yaw: 5, pitch: 6 });
    for (const { fold, orientation, pose } of Object.values(PHONE_POSTURES)) expect(anglesOf("angle", orientation !== "portrait", fold)).toEqual(pose);
    expect(anglesOf("angle", false, null)).not.toEqual(anglesOf("angle", true, null));
  });
});

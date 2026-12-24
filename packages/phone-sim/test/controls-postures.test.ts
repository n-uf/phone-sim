// The ways to hold a phone: plain data, held against the 3D body's own angles and against the presets.
import { describe, expect, it } from "vitest";
import { DEVICE_PRESET_IDS, DEVICE_PRESETS, defineDevicePreset } from "../src/index.js";
import { postureAt, posturesFor, type PostureId } from "../src/controls.js";
import { biasOf, hinge } from "../src/3d/hinge.js";
import { anglesOf, PHONE_POSTURES } from "../src/3d/poses.js";

const WEIGHTS = ["light", "3d"] as const;
const DUO = "iphone-duo";
const SLAB = "iphone-18-pro";
const ids = (preset: Parameters<typeof posturesFor>[0], weight: "light" | "3d" = "3d") => posturesFor(preset, weight).map(({ id }) => id);

describe("posturesFor", () => {
  it("knows which built-in phones fold, and asks a preset of one's own", () => {
    for (const id of DEVICE_PRESET_IDS) expect(ids(id).includes("half"), id).toBe(DEVICE_PRESETS[id].body?.cover !== undefined);
    const { body, ...rest } = DEVICE_PRESETS[DUO];
    expect(ids(defineDevicePreset({ ...rest, id: "mine", body }))).toEqual(ids(DUO));
    expect(ids(defineDevicePreset({ ...rest, id: "flat" }))).toEqual(ids(SLAB));
    expect(ids("one-nobody-knows")).toEqual(ids(SLAB));
  });

  it("holds a foldable as PHONE_POSTURES of ./3d does", () => {
    const own = Object.fromEntries(posturesFor(DUO, "3d").filter(({ id }) => id !== "front").map(({ id, fold, orientation, pose }) => [id, { fold, orientation, pose }]));
    expect(own).toEqual(PHONE_POSTURES);
  });

  it("turns a slab as the pose \"angle\" of ./3d does", () => {
    const [front, angle, landscape, layers] = posturesFor(SLAB, "3d");
    expect(front.pose).toBe("front");
    expect(angle.pose).toEqual(anglesOf("angle", false, null));
    expect(landscape.pose).toEqual(anglesOf("angle", true, null));
    expect([front, angle, landscape, layers].map(({ exploded }) => exploded)).toEqual([false, false, false, true]);
  });

  it.each(WEIGHTS)("in weight %s keeps every posture in its place and names a nearest one that can be shown", (weight) => {
    for (const [preset, other] of [[SLAB, DUO], [DUO, SLAB]]) {
      const here = posturesFor(preset, weight);
      expect(here.map(({ id }) => id)).toEqual(ids(preset));
      for (const { id, needs3d, disabled, nearest } of here) {
        expect(disabled, id).toBe(needs3d && weight === "light");
        const there = posturesFor(disabled ? preset : other, weight).find((one) => one.id === nearest);
        expect(there, `${id} → ${nearest}`).toBeDefined();
        expect(there?.disabled, `${id} → ${nearest}`).toBe(false);
      }
    }
  });
});

describe("postureAt", () => {
  it.each<[number, string, PostureId, PostureId]>([
    [180, "portrait", "open", "front"], [173, "portrait", "open", "front"], [172, "portrait", "half", "half"], [90, "portrait", "half", "half"], [8, "portrait", "half", "half"], [7, "portrait", "closed", "closed"], [0, "portrait", "closed", "closed"],
    [180, "landscape", "upright", "upright"], [104, "landscape", "laptop", "upright"], [104, "landscape-secondary", "laptop", "upright"], [56, "landscape-secondary", "standing", "upright"], [0, "landscape", "closed", "closed"],
  ])("at %d degrees, %s: %s, and %s in the light frame", (fold, orientation, in3d, light) => {
    expect(postureAt(DUO, fold, { orientation })).toBe(in3d);
    expect(postureAt(DUO, fold, { orientation, weight: "light" })).toBe(light);
    if (orientation === "portrait") expect(postureAt(DUO, fold)).toBe(in3d);
  });

  it("finds every posture of a foldable again by its own fold", () => {
    for (const { id, fold, orientation } of posturesFor(DUO, "3d").slice(1)) expect(postureAt(DUO, fold, { orientation })).toBe(id);
  });

  it("knows a slab by how it lies", () => {
    expect([postureAt(SLAB, 180), postureAt(SLAB, 0, { orientation: "landscape" }), postureAt(SLAB, 180, { weight: "light" })]).toEqual(["angle", "landscape", "front"]);
  });
});

describe("the small foldable", () => {
  it("bends as the 3D body does", async () => {
    const { bend } = await import("../src/controls/picker.js");
    for (const [orientation, quarter] of [["portrait", 0], ["landscape", -1], ["landscape-secondary", 1]] as const) {
      for (const fold of [0, 30, 56, 89, 104, 122, 146, 180]) {
        const [left, right, shift] = bend(fold, orientation);
        const real = hinge(fold, biasOf(fold, quarter), 1);
        expect(shift, `${orientation} ${fold}`).toBeCloseTo(real.shift[0], 6);
        expect(left - right).toBeCloseTo(180 - fold, 6);
        // The first column of a turn about y is (cos, 0, -sin).
        for (const [i, angle] of [left, right].entries()) expect(real.turns[i][0]).toBeCloseTo(Math.cos((angle * Math.PI) / 180), 6);
      }
    }
  });
});

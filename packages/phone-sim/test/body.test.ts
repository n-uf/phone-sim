// The body, the glass and the fold: finishes, the frame's box and corners with one, the insets a covering page gets, a
// foldable's three states, and the checks of a preset's new parts.
import { describe, expect, it } from "vitest";
import {
  DEVICE_PRESET_IDS,
  DEVICE_PRESETS,
  PHONE_FINISHES,
  PHONE_STYLE_VAR_NAMES,
  defineDevicePreset,
  resolvePhoneBody,
  resolvePhoneFinish,
  resolvePhoneGeometry,
  toPhoneStyleVars,
  type DevicePresetInput,
  type PhoneBody,
  type PhoneGeometryOptions,
} from "../src/index.js";

const ORIENTATIONS = ["portrait", "landscape", "landscape-secondary"] as const;
const STATES: PhoneGeometryOptions[] = ORIENTATIONS.flatMap((orientation) =>
  (["contain", "cover"] as const).flatMap((viewportFit) =>
    ([undefined, "black"] as const).flatMap((finish) => ([true, false, "auto"] as const).flatMap((statusBar) => [0, 90, 180].map((fold) => ({ orientation, viewportFit, finish, statusBar, fold })))),
  ),
);

describe("finishes", () => {
  it("the catalogue, in order, with all a colour picker needs", () => {
    expect(PHONE_FINISHES.map((f) => f.id)).toEqual(["burgundy", "glacier", "silver", "black", "orange", "navy", "sage", "lavender"]);
    for (const f of PHONE_FINISHES) {
      expect(f.label).toMatch(/^[A-Z][a-z]+$/);
      expect([f.metal, f.back].every((colour) => /^#[\da-f]{6}$/.test(colour))).toBe(true);
    }
  });

  it("an id, a finish of your own, or none", () => {
    expect(resolvePhoneFinish("navy")).toBe(PHONE_FINISHES[5]);
    const own = { id: "mint", label: "Mint", metal: "#abc", back: "#AABBCC" };
    expect(resolvePhoneFinish(own)).toBe(own);
    for (const none of [undefined, null, "", "gold"]) expect(resolvePhoneFinish(none)).toBeNull();
    // Nothing but a colour gets into the page's style.
    expect(resolvePhoneFinish({ ...own, metal: "red;background:url(x)" })).toBeNull();
    // Nor what only reads like one, as a list from a page's JSON does.
    for (const part of ["metal", "back"] as const) {
      for (const odd of [["#fff"], { toString: () => "#fff" }, 123, null]) expect(resolvePhoneFinish({ ...own, [part]: odd as unknown as string })).toBeNull();
    }
  });
});

describe("the body", () => {
  it("lies outside the screen, whose corners are concentric to its own", () => {
    for (const id of DEVICE_PRESET_IDS) {
      const preset = DEVICE_PRESETS[id];
      const body = resolvePhoneBody(preset);
      const g = resolvePhoneGeometry(id, { finish: "silver" });
      expect([id, g.screen]).toEqual([id, { width: preset.width, height: preset.height }]);
      expect([id, g.width, g.height]).toEqual([id, body.width, body.height]);
      expect(g.cornerRadius - g.bezelWidth, id).toBeCloseTo(preset.cornerRadius, 5);
      expect((g.band?.metal ?? 0) + (g.band?.rim ?? 0)).toBe(g.bezelWidth);
    }
    // As wide as the metal of the 3D body: 5 px on a slab, 4 on the thin halves of a foldable, open and closed.
    const metal = (id: "iphone-18-pro" | "iphone-duo", fold = 180) => resolvePhoneGeometry(id, { finish: "silver", fold }).band?.metal;
    expect([metal("iphone-18-pro"), metal("iphone-duo"), metal("iphone-duo", 0)]).toEqual([5, 4, 4]);
  });

  it("without a finish every preset keeps its size and thin border", () => {
    for (const id of DEVICE_PRESET_IDS) {
      const g = resolvePhoneGeometry(id);
      expect([g.width, g.height, g.bezelWidth, g.band]).toEqual([DEVICE_PRESETS[id].width, DEVICE_PRESETS[id].height, 1, null]);
    }
  });

  it("turns the buttons with the phone", () => {
    const places = (fold = 180, id: "iphone-18-pro" | "iphone-duo" = "iphone-18-pro") =>
      resolvePhoneGeometry(id, { finish: "black", fold }).band?.buttons.map((b) => `${b.id} ${b.edge} ${Math.round(b.start * 100)}-${Math.round(b.end * 100)}`);
    expect(places()).toEqual(["action left 20-25", "volume-up left 28-36", "volume-down left 38-45", "side right 31-43"]);
    expect(places(180, "iphone-duo")).toEqual(["volume-up top 73-80", "volume-down top 81-88", "side right 28-44"]);
    // Closed, the right half's top edge is the whole width.
    expect(places(0, "iphone-duo")).toEqual(["volume-up top 45-59", "volume-down top 61-75", "side right 28-44"]);
  });
});

describe("the body's picture", () => {
  const picture = (id: (typeof DEVICE_PRESET_IDS)[number], options: PhoneGeometryOptions = {}) => {
    const g = resolvePhoneGeometry(id, { finish: "black", ...options });
    const v = toPhoneStyleVars(g) as Record<string, string>;
    const image = v["--phone-sim-body"] ?? "";
    const svg = decodeURIComponent(image.slice(image.indexOf("<"), -2));
    return { g, v, image, svg, size: Math.max(g.width, g.height), slice: Number(v["--phone-sim-slice"]) };
  };
  /** The buttons, each as [side, from, to] of the picture's own px: the first path that is drawn outside the body. */
  const buttons = (id: (typeof DEVICE_PRESET_IDS)[number], options: PhoneGeometryOptions) => {
    const { svg, size } = picture(id, options);
    const d = /stroke="#000" stroke-width="2.8"/.test(svg) ? (/<path d="([^"]*)" stroke="#000" stroke-width="2.8"/.exec(svg)?.[1] ?? "") : "";
    return [...d.matchAll(/M(\S+) (\S+)L(\S+) (\S+?)(?=M|$)/g)].map((m) => {
      const [x, y, x2, y2] = m.slice(1).map(Number) as [number, number, number, number];
      const side = x === x2 ? (x < 0 ? "left" : "right") : y < 0 ? "top" : "bottom";
      if (side === "right") expect(x).toBeCloseTo(size + 1.4, 5);
      return [side, ...(x === x2 ? [y, y2] : [x, x2]).sort((a, b) => a - b)] as [string, number, number];
    });
  };

  it("can stand in a style: well formed, without a `;`, its quotes and `#` escaped", () => {
    for (const id of DEVICE_PRESET_IDS) {
      for (const orientation of ORIENTATIONS) {
        const { image, svg, size } = picture(id, { orientation, fold: 0 });
        expect(image).toMatch(/^url\('data:image\/svg\+xml, <svg [^;'"#]*<\/svg>'\)$/);
        expect(svg).toContain(`viewBox="-3 -3 ${size + 6} ${size + 6}"`);
        expect(svg).not.toMatch(/NaN|undefined|Infinity/);
        expect((svg.match(/<\w/g) ?? []).length).toBe((svg.match(/\/>|<\//g) ?? []).length);
      }
    }
  });

  it("keeps the corners whole in its slices, with the lines beside them", () => {
    for (const id of DEVICE_PRESET_IDS) {
      const { g, svg, slice } = picture(id);
      const marks = Number(/d="M(\S+) 0v/.exec(svg)?.[1]);
      expect([id, marks]).toEqual([id, g.cornerRadius + 6]);
      expect(slice - 3, id).toBeGreaterThanOrEqual(marks + 2.5);
      expect(2 * slice, id).toBeLessThan(Math.min(g.width, g.height));
    }
  });

  it("turns the buttons with the phone", () => {
    const sides = (id: "iphone-18-pro" | "iphone-duo") => ORIENTATIONS.map((orientation) => buttons(id, { orientation }).map(([side]) => side).join(" "));
    expect(sides("iphone-18-pro")).toEqual(["left left left right", "bottom bottom bottom top", "top top top bottom"]);
    expect(sides("iphone-duo")).toEqual(["top top right", "left left top", "right right bottom"]);

    // The long side is as long as the picture: 1 px of black at both ends. Turned to the left, the phone's top is at the left.
    const long = (orientation: (typeof ORIENTATIONS)[number]) => buttons("iphone-18-pro", { orientation }).map(([, from, to]) => [from, to]);
    const { g, size } = picture("iphone-18-pro");
    const upright = long("portrait");
    g.band?.buttons.forEach(({ start, end }, i) => {
      expect(upright[i]?.[0]).toBeCloseTo(start * size - 1, 1);
      expect(upright[i]?.[1]).toBeCloseTo(end * size + 1, 1);
    });
    expect(long("landscape")).toEqual(upright);
    long("landscape-secondary").forEach(([from, to], i) => {
      expect(from).toBeCloseTo(size - (upright[i]?.[1] ?? 0), 1);
      expect(to).toBeCloseTo(size - (upright[i]?.[0] ?? 0), 1);
    });
  });

  it("corners that take up a whole side, or ask for more: half the shorter side at most, and slices that never overlap", () => {
    const pill = (cornerRadius: number, orientation: (typeof ORIENTATIONS)[number] = "portrait", width = 300) => {
      const g = resolvePhoneGeometry(defineDevicePreset({ id: "pill", width, height: 600, cornerRadius }), { finish: "silver", orientation });
      const v = toPhoneStyleVars(g) as Record<string, string>;
      return { g, v, svg: decodeURIComponent(v["--phone-sim-body"] ?? ""), slice: Number(v["--phone-sim-slice"]) };
    };
    for (const radius of [120, 146, 150, 151, 350]) {
      for (const orientation of ORIENTATIONS) {
        for (const width of [300, 301]) {
          const { g, slice, svg } = pill(radius, orientation, width);
          const short = Math.min(g.width, g.height);
          expect(Math.max(...g.corners), `${radius}`).toBeLessThanOrEqual(short / 2);
          expect(2 * slice, `${radius}`).toBeLessThanOrEqual(short + 6);
          expect(slice, `${radius}: the whole corner`).toBeGreaterThanOrEqual(Math.floor(Math.max(...g.corners) + 3));
          expect(svg).not.toMatch(/NaN|undefined|Infinity/);
        }
      }
    }
    // More than a half is a half, for the picture as for the circle in its place, and for what the page keeps clear of.
    expect(pill(350).v).toEqual(pill(150).v);
    // Antenna lines: two on each side, but none on one without a straight part.
    const lines = (radius: number, orientation?: (typeof ORIENTATIONS)[number]) => {
      const d = /d="([^"]*)" stroke="#777"/.exec(pill(radius, orientation).svg)?.[1] ?? "";
      return [d.match(/v/g)?.length ?? 0, d.match(/h/g)?.length ?? 0];
    };
    expect([lines(40), lines(150), lines(150, "landscape"), lines(350)]).toEqual([[4, 4], [0, 4], [4, 0], [0, 4]]);
  });

  it("a small phone's metal is about as bright as a large one's, wherever its pixels fall", () => {
    // As a browser smooths: every line darkens a pixel by as much of it as it covers.
    const { g, svg, size } = picture("iphone-18-pro", { finish: "burgundy" });
    const metal = g.band?.metal ?? 0;
    for (const side of [0, 1, 2, 3]) {
      const lines = [...svg.matchAll(new RegExp(`<path d="([^"]*)" stroke="url\\(#s${side}\\)" stroke-width="(\\S+)" stroke-opacity="(\\S+)"`, "g"))].map((m) => {
        const at = (m[1]?.match(/[\d.]+/g) ?? []).map(Number);
        const middle = side < 2 ? Math.min(...at) : size - Math.max(...at);
        return { from: middle - Number(m[2]) / 2, to: middle + Number(m[2]) / 2, dark: Number(m[3]) };
      });
      expect(lines.length, `${side}`).toBeGreaterThan(0);
      /** The light of the whole band, with `scale` pixels per px, the first one beginning `shift` pixels outside it. */
      const light = (scale: number, shift: number): number => {
        let sum = 0;
        for (let x = -shift; x < metal * scale; x++) {
          const covered = (from: number, to: number) => Math.max(0, Math.min(x + 1, to * scale) - Math.max(x, from * scale));
          sum += lines.reduce((left, { from, to, dark }) => left * (1 - dark * covered(from, to)), covered(0, metal));
        }
        return sum / scale;
      };
      const real = light(200, 0);
      for (const scale of [0.5, 0.62, 0.8, 1, 1.24]) {
        for (let shift = 0; shift < 1; shift += 0.1) {
          expect(light(scale, shift) / real, `side ${side}, ${scale} pixels per px, ${shift.toFixed(1)} off`).toBeGreaterThan(0.9);
          expect(light(scale, shift) / real, `side ${side}, ${scale} pixels per px, ${shift.toFixed(1)} off`).toBeLessThan(1.55);
        }
      }
    }
  });

  it("has nothing outside the body without buttons", () => {
    const { body, ...preset } = DEVICE_PRESETS["iphone-se"];
    const own = defineDevicePreset({ ...preset, id: "plain", body: { width: (body?.width ?? 0), height: (body?.height ?? 0), cornerRadius: body?.cornerRadius ?? 0 } });
    const image = (toPhoneStyleVars(resolvePhoneGeometry(own, { finish: "black" })) as Record<string, string>)["--phone-sim-body"] ?? "";
    expect(image).toContain("<svg");
    expect(image).not.toContain("stroke-width=%222.8%22");
  });

  it("the metal in the light: brighter, in its own hue, and never washed out", () => {
    const shine = (metal: string) => picture("iphone", { finish: { id: "own", label: "Own", metal, back: "#000000" } }).v["--phone-sim-shine"];
    expect([shine("#7c3b49"), shine("#222"), shine("#d9d9d8"), shine("#000000"), shine("#ffffff")]).toEqual(["#d3647c", "#3a3a3a", "#fafaf9", "#000000", "#fafafa"]);
  });

  it("a circle in place of its curve stays within the frame's radius, and concentric to the glass's", () => {
    const { g, v } = picture("iphone-duo", { fold: 0 });
    const radii = (v["--phone-sim-curve"] ?? "").split(" ").map(Number.parseFloat);
    expect(radii).toHaveLength(4);
    radii.forEach((r, i) => expect(r - g.bezelWidth).toBeCloseTo(0.84 * ((g.corners[i] ?? 0) - g.bezelWidth), 2));
  });
});

describe("contain and cover", () => {
  it("contained, the frame pads the page and gives it no insets", () => {
    const v = toPhoneStyleVars(resolvePhoneGeometry("iphone-18-pro")) as Record<string, string>;
    expect(["top", "right", "bottom", "left"].map((side) => v[`--phone-sim-pad-${side}`])).toEqual(["62px", "0px", "34px", "0px"]);
    expect(["top", "right", "bottom", "left"].map((side) => v[`--phone-sim-safe-${side}`])).toEqual(["0px", "0px", "0px", "0px"]);
  });

  it("the older phones tell a covering page of 34 px at the home bar, and move no contained one", () => {
    for (const id of ["iphone-max", "iphone-notch"] as const) {
      const bottoms = (viewportFit: "contain" | "cover", options: PhoneGeometryOptions = {}) => {
        const v = toPhoneStyleVars(resolvePhoneGeometry(id, { viewportFit, ...options })) as Record<string, string>;
        return [v["--phone-sim-pad-bottom"], v["--phone-sim-safe-bottom"]];
      };
      expect([id, bottoms("contain"), bottoms("cover")]).toEqual([id, ["21px", "0px"], ["0px", "34px"]]);
      expect(bottoms("cover", { orientation: "landscape" })).toEqual(["0px", "21px"]);
      expect(resolvePhoneGeometry(id, { viewportFit: "cover", homeIndicator: false }).insets.bottom).toBeLessThan(21);
    }
  });

  it("a shown status bar counts in what a covering page keeps clear of, in every orientation", () => {
    const top = (id: "iphone" | "iphone-se" | "android" | "iphone-18-pro", options: PhoneGeometryOptions) => resolvePhoneGeometry(id, { viewportFit: "cover", ...options }).insets.top;
    expect([top("iphone-se", {}), top("iphone-se", { statusBar: false })]).toEqual([28, 9]);
    expect([top("iphone", {}), top("iphone", { statusBar: false, finish: "black" })]).toEqual([60, 58]);
    for (const orientation of ["landscape", "landscape-secondary"] as const) {
      expect([top("iphone-18-pro", { orientation }), top("iphone-18-pro", { orientation, statusBar: true }), top("android", { orientation })]).toEqual([0, 32, 32]);
    }
  });

  it("covering, the page gets the insets and no padding", () => {
    for (const statusBar of [false, "auto"] as const) {
      const v = (orientation: (typeof ORIENTATIONS)[number]) => toPhoneStyleVars(resolvePhoneGeometry("iphone-18-pro", { orientation, statusBar, viewportFit: "cover", finish: "black" })) as Record<string, string>;
      expect(["top", "right", "bottom", "left"].map((side) => v("portrait")[`--phone-sim-safe-${side}`])).toEqual(["62px", "0px", "34px", "0px"]);
      expect(["top", "right", "bottom", "left"].map((side) => v("landscape")[`--phone-sim-safe-${side}`])).toEqual(["0px", "62px", "21px", "62px"]);
      expect(["top", "right", "bottom", "left"].map((side) => v("portrait")[`--phone-sim-pad-${side}`])).toEqual(["0px", "0px", "0px", "0px"]);
    }
    // No cutout, no bars: the corners alone.
    expect(resolvePhoneGeometry("iphone-se", { statusBar: false }).insets).toEqual({ top: 9, right: 0, bottom: 9, left: 0 });
  });
});

describe("the fold", () => {
  const at = (fold: number, options: PhoneGeometryOptions = {}) => resolvePhoneGeometry("iphone-duo", { fold, finish: "black", ...options });
  /** The page's own size: the glass less what lies beside it. */
  const page = (g: ReturnType<typeof at>) => [g.screen.width - g.beside.left - g.beside.right, g.screen.height - g.beside.top - g.beside.bottom];

  it("the page's size depends on the angle alone", () => {
    expect([0, 45, 89.9].map((fold) => page(at(fold)))).toEqual([[466, 678], [466, 678], [466, 678]]);
    expect([90, 135, 179].map((fold) => page(at(fold)))).toEqual([[475, 669], [475, 669], [475, 669]]);
    expect(page(at(180))).toEqual([951, 669]);
    expect(page(at(120, { orientation: "landscape" }))).toEqual([669, 475]);
    for (const [fold, seen] of [[-5, 0], [400, 180], [Number.NaN, 180]] as const) expect(at(fold).fold).toBe(seen);
  });

  it("each half is whole px, and the hinge has the odd one", () => {
    const beside = (orientation: (typeof ORIENTATIONS)[number], fold = 120) => {
      const g = at(fold, { orientation });
      return [g.beside, (toPhoneStyleVars(g) as Record<string, string>)["--phone-sim-glass"]];
    };
    const none = { top: 0, right: 0, bottom: 0, left: 0 };
    // What is dark beside the page begins where the page ends.
    expect(beside("portrait")).toEqual([{ ...none, right: 476 }, "0 0 0 calc(50% - 0.5px)"]);
    expect(beside("landscape")).toEqual([{ ...none, top: 476 }, "0 0 calc(50% - 0.5px) 0"]);
    expect(beside("landscape-secondary")).toEqual([{ ...none, bottom: 476 }, "calc(50% - 0.5px) 0 0 0"]);
    expect(beside("portrait", 0)).toEqual([none, "0 0 0 50%"]);
  });

  it("the open and the closed phone have the same edge, in points of the same size", () => {
    const [open, closed] = [at(180), at(0)];
    expect([open.width, open.height, closed.width, closed.height]).toEqual([993, 711, 508, 720]);
    expect([open.bezelWidth, closed.bezelWidth]).toEqual([21, 21]);
  });

  it("the cover has its camera at the top right and small corners at the hinge", () => {
    expect(at(0).cutout).toEqual({ kind: "punch-hole", edge: "top", width: 36, height: 36, top: 30, left: 400, radius: 18 });
    const inner = (g: ReturnType<typeof at>) => g.corners.map((corner) => corner - g.bezelWidth);
    expect(inner(at(0))).toEqual([9, 56, 56, 9]);
    // Turned to the left, the hinge is at the bottom; the other way, at the top.
    expect(inner(at(0, { orientation: "landscape" }))).toEqual([56, 56, 9, 9]);
    expect(inner(at(0, { orientation: "landscape-secondary" }))).toEqual([9, 9, 56, 56]);
  });

  it("a phone that doesn't fold ignores it", () => {
    expect(resolvePhoneGeometry("iphone", { fold: 0 })).toEqual(resolvePhoneGeometry("iphone"));
    expect(resolvePhoneGeometry("iphone").fold).toBeNull();
  });
});

describe("custom properties", () => {
  it("every one that can be emitted is in the list a renderer clears by", () => {
    const seen = new Set<string>();
    for (const id of DEVICE_PRESET_IDS) for (const state of STATES) for (const name of Object.keys(toPhoneStyleVars(resolvePhoneGeometry(id, state)))) seen.add(name);
    expect([...seen].sort()).toEqual([...PHONE_STYLE_VAR_NAMES].sort());
  });
});

describe("defineDevicePreset: the new parts", () => {
  it("gives every built-in preset back unchanged, and each has a body", () => {
    for (const id of DEVICE_PRESET_IDS) {
      expect(DEVICE_PRESETS[id].body).toBeDefined();
      expect(defineDevicePreset(DEVICE_PRESETS[id])).toEqual(DEVICE_PRESETS[id]);
      expect(Object.isFrozen(DEVICE_PRESETS[id].cutout) && Object.isFrozen(DEVICE_PRESETS[id].body?.buttons?.[0])).toBe(true);
    }
  });

  it("passes body3d on as it is", () => {
    const body3d = { depth: 50, ports: [1, 2] };
    expect(defineDevicePreset({ id: "x", width: 300, height: 600, body3d }).body3d).toBe(body3d);
  });

  it("rejects what cannot be drawn", () => {
    const base = { id: "x", width: 300, height: 600 };
    const body: PhoneBody = { width: 330, height: 630, cornerRadius: 40 };
    const bad: Array<Partial<DevicePresetInput>> = [
      { body: { ...body, width: 300 } },
      { body: { ...body, height: Number.NaN } },
      { body: { ...body, buttons: [{ id: "a", edge: "left", offset: 600, length: 40 }] } },
      { body: { ...body, buttons: [{ id: "a", edge: "left", offset: 10, length: 40 }, { id: "b", edge: "top", offset: 10, length: 40 }] } },
      { body: { ...body, cover: { width: 200, height: 0, cutout: { kind: "none" } } } },
      { body: { ...body, cover: { width: 200, height: 300, cutout: { kind: "punch-hole", width: 30, height: 30, offset: 5, radius: 15, right: 190 } } } },
      { body3d: { depth: -1 } },
      { landscape: { statusBar: true, insets: "none" as "both" } },
      { rail: { width: 40, top: 40 } },
      { rail: { width: 150, top: 40 } },
      { rail: { width: 80, top: 560 } },
      { body: { ...body, cover: { width: 200, height: 300, rail: { width: 80, top: Number.NaN }, cutout: { kind: "none" } } } },
      { homeIndicator: { width: 100, height: 5, offset: 8, space: -1 } },
    ];
    for (const part of bad) expect(() => defineDevicePreset({ ...base, ...part }), JSON.stringify(part)).toThrow(RangeError);
    expect(() => defineDevicePreset({ ...base, body })).not.toThrow();
  });
});

// @vitest-environment happy-dom
// The mouse swipe on a surface: which presses stay native (keep attributes, selectors, scrollers, scrollbars, keys,
// buttons, double clicks), the sink's calls for real swipes under any scale, the ways a swipe goes back, the bounded
// click swallow, and the no-sink rule. Each class runs on 30 or more generated cases; red controls must fail.
import * as fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { attachMouseSwipe, composeSinks, DEFAULT_EXCLUDE_SELECTOR, DEFAULT_KEEP_ATTRIBUTES, lockOverscroll, type AttachMouseSwipeOptions, type MouseSwipeCancelReason } from "../src/dom.js";
import type { SwipeAxis } from "../src/index.js";
import { createFrameController } from "../src/internal/frame.js";
import { blurWindow, click, key, mouseDown, plainEvent, pointer, recordingSink, spyListeners, type SinkCall, type Win } from "./helpers/pointer.js";

const RUNS = 30;
const win = document.defaultView as unknown as Win;
const html = (): HTMLElement => document.documentElement;
const axisArb = fc.constantFrom<SwipeAxis>("x", "y");
const other = (axis: SwipeAxis): SwipeAxis => (axis === "x" ? "y" : "x");
const at = (axis: SwipeAxis, along: number, across: number): { x: number; y: number } => (axis === "x" ? { x: along, y: across } : { x: across, y: along });

afterEach(() => {
  document.body.innerHTML = "";
  html().removeAttribute("data-phone-sim-swiping");
  html().removeAttribute("data-phone-sim-overscroll");
});

interface Scene {
  readonly surface: HTMLElement;
  readonly target: HTMLElement;
  readonly calls: SinkCall[];
  readonly detach: () => void;
  frame: number;
}

function scene(inner: string, axis: SwipeAxis, options: Partial<AttachMouseSwipeOptions> = {}): Scene {
  document.body.innerHTML = `<div id="surface">${inner}</div>`;
  const surface = document.getElementById("surface") as HTMLElement;
  const target = (document.getElementById("t") ?? surface) as HTMLElement;
  const s: Scene = { surface, target, calls: [], detach: () => {}, frame: 0 };
  const rec = recordingSink(() => s.frame);
  (s as { calls: SinkCall[] }).calls = rec.calls;
  (s as { detach: () => void }).detach = attachMouseSwipe(surface, { axis, sink: rec.sink, ...options });
  return s;
}

interface DragResult {
  readonly swipingSeen: boolean;
  readonly clickSwallowed: boolean;
  readonly upAt: number;
}

/** Press at `start`, move along the axis in `steps` ([along, across] deltas), release, then click 10 ms later. */
function drag(s: Scene, axis: SwipeAxis, start: { x: number; y: number }, steps: ReadonlyArray<readonly [number, number]>, init: Partial<Parameters<typeof pointer>[2]> = {}): DragResult {
  let t = 1000;
  pointer(s.target, "pointerdown", { ...start, t, ...init });
  let swipingSeen = html().hasAttribute("data-phone-sim-swiping");
  let along = 0;
  let across = 0;
  for (const [a, c] of steps) {
    along += a;
    across += c;
    t += 16;
    s.frame += 1;
    const d = at(axis, along, across);
    pointer(s.target, "pointermove", { x: start.x + d.x, y: start.y + d.y, t, ...init });
    swipingSeen ||= html().hasAttribute("data-phone-sim-swiping");
  }
  t += 16;
  const d = at(axis, along, across);
  pointer(s.target, "pointerup", { x: start.x + d.x, y: start.y + d.y, t, ...init, buttons: 0 });
  let received = false;
  const listener = (): void => {
    received = true;
  };
  s.target.addEventListener("click", listener);
  click(s.target, 1, t + 10);
  s.target.removeEventListener("click", listener);
  return { swipingSeen, clickSwallowed: !received, upAt: t };
}

const startArb = fc.record({ x: fc.integer({ min: 300, max: 600 }), y: fc.integer({ min: 250, max: 450 }) });
/** Steps that decide a swipe on their first move and travel at least 30 px along the axis. */
const swipeStepsArb = fc
  .tuple(fc.constantFrom(-1, 1), fc.array(fc.tuple(fc.integer({ min: 10, max: 40 }), fc.integer({ min: -3, max: 3 })), { minLength: 1, maxLength: 6 }))
  .map(([sign, steps]) => steps.map(([a, c]) => [sign * a, c] as const));

/** Runs a full swipe on a press that must stay native, and reports what leaked. */
function leaks(s: Scene, axis: SwipeAxis, start: { x: number; y: number }, init: Partial<Parameters<typeof pointer>[2]> = {}, before?: () => void): string[] {
  const steps: Array<readonly [number, number]> = [[40, 0], [40, 0]];
  let t = 1000;
  pointer(s.target, "pointerdown", { ...start, t, ...init });
  before?.();
  let swiping = false;
  let along = 0;
  for (const [a] of steps) {
    along += a;
    t += 16;
    const d = at(axis, along, 0);
    pointer(s.target, "pointermove", { x: start.x + d.x, y: start.y + d.y, t, ...init });
    swiping ||= html().hasAttribute("data-phone-sim-swiping");
  }
  const d = at(axis, along, 0);
  pointer(s.target, "pointerup", { x: start.x + d.x, y: start.y + d.y, t: t + 16, ...init, buttons: 0 });
  let received = false;
  s.target.addEventListener("click", () => (received = true), { once: true });
  click(s.target, 1, t + 20);
  const out: string[] = [];
  if (s.calls.length > 0) out.push(`sink calls: ${s.calls.map((c) => c.kind).join(",")}`);
  if (swiping) out.push("swiping marker set");
  if (!received) out.push("click swallowed");
  s.detach();
  return out;
}

describe("exclusions: presses that stay native", () => {
  const keepValue = (axis: SwipeAxis) => fc.constantFrom("", "both", axis, "x y", ` ${axis} `);

  it("keep attributes keeping the axis", async () => {
    await fc.assert(
      fc.property(axisArb.chain((axis) => fc.tuple(fc.constant(axis), keepValue(axis))), fc.constantFrom(...DEFAULT_KEEP_ATTRIBUTES), startArb, ([axis, value], name, start) => {
        const s = scene(`<div ${name}="${value}"><p><span id="t">content</span></p></div>`, axis);
        return leaks(s, axis, start).length === 0;
      }),
      { numRuns: RUNS },
    );
  });

  it("keep attributes for the other axis still swipe", async () => {
    await fc.assert(
      fc.property(axisArb, fc.constantFrom(...DEFAULT_KEEP_ATTRIBUTES), startArb, (axis, name, start) => {
        const s = scene(`<div ${name}="${other(axis)}"><span id="t">content</span></div>`, axis);
        return leaks(s, axis, start).length > 0;
      }),
      { numRuns: RUNS },
    );
  });

  it("editable text, but not contenteditable=false", async () => {
    await fc.assert(
      fc.property(axisArb, fc.constantFrom("", "true", "plaintext-only", "false"), startArb, (axis, value, start) => {
        const s = scene(`<div contenteditable="${value}"><span id="t">text</span></div>`, axis);
        const leaked = leaks(s, axis, start);
        return value === "false" ? leaked.length > 0 : leaked.length === 0;
      }),
      { numRuns: RUNS },
    );
  });

  it("the default selector: fields, code, dividers, tab lists, sliders, scrollbars", async () => {
    const markup = [
      `<input id="t">`,
      `<textarea id="t"></textarea>`,
      `<select id="t"><option>a</option></select>`,
      `<pre><code><span id="t">x</span></code></pre>`,
      `<div role="separator"><span id="t">|</span></div>`,
      `<div role="tablist"><span id="t">tab</span></div>`,
      `<div role="slider"><span id="t">o</span></div>`,
      `<div role="scrollbar"><span id="t">o</span></div>`,
    ];
    await fc.assert(
      fc.property(axisArb, fc.constantFrom(...markup), startArb, (axis, inner, start) => leaks(scene(inner, axis), axis, start).length === 0),
      { numRuns: RUNS },
    );
    expect(DEFAULT_EXCLUDE_SELECTOR).not.toContain("cursor-grab");
  });

  it("a caller's selector, merged with the defaults (or alone)", async () => {
    await fc.assert(
      fc.property(axisArb, fc.boolean(), startArb, (axis, includeDefaults, start) => {
        const inside = leaks(scene(`<div class="cursor-grab"><span id="t">bar</span></div>`, axis, { exclusions: { selector: ".cursor-grab", includeDefaults } }), axis, start);
        const without = leaks(scene(`<div class="cursor-grab"><span id="t">bar</span></div>`, axis), axis, start);
        const pre = leaks(scene(`<pre><span id="t">x</span></pre>`, axis, { exclusions: { selector: ".cursor-grab", includeDefaults } }), axis, start);
        return inside.length === 0 && without.length > 0 && (includeDefaults ? pre.length === 0 : pre.length > 0);
      }),
      { numRuns: RUNS },
    );
  });

  it("a caller's predicate", async () => {
    await fc.assert(
      fc.property(axisArb, startArb, (axis, start) => {
        const s = scene(`<div id="w"><span id="t">x</span></div>`, axis, { exclusions: { shouldExclude: (element) => element.id === "w" } });
        return leaks(s, axis, start).length === 0;
      }),
      { numRuns: RUNS },
    );
  });

  it("scrollers along the axis, but not across it", async () => {
    await fc.assert(
      fc.property(axisArb, fc.boolean(), fc.constantFrom("auto", "scroll", "overlay"), startArb, (axis, sameAxis, overflow, start) => {
        const scrollAxis = sameAxis ? axis : other(axis);
        const s = scene(`<div id="w" style="overflow-${scrollAxis}: ${overflow}"><span id="t">wide</span></div>`, axis);
        const w = document.getElementById("w") as HTMLElement;
        for (const [name, value] of Object.entries({ scrollWidth: 900, clientWidth: 200, scrollHeight: 900, clientHeight: 200 })) Object.defineProperty(w, name, { value, configurable: true });
        const leaked = leaks(s, axis, start);
        return sameAxis ? leaked.length === 0 : leaked.length > 0;
      }),
      { numRuns: RUNS },
    );
  });

  it("native scrollbar gutters, at any scale", async () => {
    await fc.assert(
      fc.property(axisArb, fc.double({ min: 0.5, max: 1, noNaN: true }), fc.boolean(), fc.double({ min: 0.05, max: 0.95, noNaN: true }), (axis, scale, vertical, f) => {
        const s = scene(`<div id="t" style="overflow: scroll">list</div>`, axis);
        const w = s.target;
        // 200 × 300 layout px with a 15 px scrollbar on the right and at the bottom, drawn at `scale`.
        const left = 300;
        const top = 200;
        const rect = { left, top, right: left + 200 * scale, bottom: top + 300 * scale, width: 200 * scale, height: 300 * scale, x: left, y: top };
        w.getBoundingClientRect = () => ({ ...rect, toJSON: () => rect }) as DOMRect;
        for (const [name, value] of Object.entries({ offsetWidth: 200, offsetHeight: 300, clientWidth: 185, clientHeight: 285, scrollWidth: 185, scrollHeight: 285 })) Object.defineProperty(w, name, { value, configurable: true });
        const start = vertical ? { x: rect.right - 15 * scale * (1 - f), y: top + 100 * scale } : { x: left + 100 * scale, y: rect.bottom - 15 * scale * (1 - f) };
        const onBar = leaks(s, axis, start, {});
        const s2 = scene(`<div id="t" style="overflow: scroll">list</div>`, axis);
        s2.target.getBoundingClientRect = w.getBoundingClientRect;
        for (const [name, value] of Object.entries({ offsetWidth: 200, offsetHeight: 300, clientWidth: 185, clientHeight: 285, scrollWidth: 185, scrollHeight: 285 })) Object.defineProperty(s2.target, name, { value, configurable: true });
        const inside = leaks(s2, axis, { x: left + 50 * scale, y: top + 50 * scale });
        return onBar.length === 0 && inside.length > 0;
      }),
      { numRuns: RUNS },
    );
  });

  it("modifier keys, other buttons, pens and fingers", async () => {
    const variants: Array<Partial<Parameters<typeof pointer>[2]>> = [
      { shiftKey: true },
      { ctrlKey: true },
      { altKey: true },
      { metaKey: true },
      { button: 2, buttons: 2 },
      { button: 1, buttons: 4 },
      { pointerType: "pen" },
      { pointerType: "touch" },
    ];
    await fc.assert(
      fc.property(axisArb, fc.constantFrom(...variants), startArb, (axis, init, start) => leaks(scene(`<span id="t">x</span>`, axis), axis, start, init).length === 0),
      { numRuns: RUNS },
    );
  });

  it("the second press of a double click", async () => {
    await fc.assert(
      fc.property(axisArb, startArb, (axis, start) => {
        const s = scene(`<span id="t">word</span>`, axis);
        return leaks(s, axis, start, {}, () => mouseDown(s.target, 2, 1001)).length === 0;
      }),
      { numRuns: RUNS },
    );
  });
});

/** Laws of one swipe's sink calls: onStart and the first onMove in one frame, coordinates scaled, a clean end. */
export function traceBroken(calls: readonly SinkCall[], o: { readonly scale: number; readonly start: { x: number; y: number }; readonly moves: ReadonlyArray<{ x: number; y: number }>; readonly committed: boolean }): string[] {
  const out: string[] = [];
  const [first, second] = calls;
  if (first?.kind !== "start") return ["no onStart"];
  if (second?.kind !== "move" || second.frame !== first.frame) out.push("onStart without onMove in the same frame");
  if (Math.abs(first.x - o.start.x / o.scale) > 1e-6 || Math.abs(first.y - o.start.y / o.scale) > 1e-6) out.push("onStart not in unscaled px");
  const moves = calls.filter((c): c is Extract<SinkCall, { kind: "move" }> => c.kind === "move");
  moves.forEach((m, i) => {
    const client = o.moves[o.moves.length - moves.length + i];
    if (client === undefined) return;
    if (Math.abs((m.x - first.x) * o.scale - (client.x - o.start.x)) > 1e-6 || Math.abs((m.y - first.y) * o.scale - (client.y - o.start.y)) > 1e-6) out.push("move not scale-invariant");
    if (Math.abs(m.dx * o.scale - (client.x - o.start.x)) > 1e-6) out.push("dx not scale-invariant");
  });
  const last = calls[calls.length - 1];
  if (o.committed ? last?.kind !== "end" : !(last?.kind === "cancel" && last.reason === "short-drag")) out.push("wrong ending");
  return out;
}

describe("swipes", () => {
  const scaleArb = fc.double({ min: 0.5, max: 1, noNaN: true });

  it("onStart and onMove in the crossing frame, scale-invariant, committed or short", async () => {
    await fc.assert(
      fc.property(axisArb, scaleArb, startArb, swipeStepsArb, fc.boolean(), (axis, scale, start, steps, short) => {
        const s = scene(`<div><span id="t">pane</span></div>`, axis, { getScale: () => scale });
        // A short swipe: decided (12 px) then let go under 24 px from the press.
        const path = short ? [[12, 0] as const, [-2, 0] as const] : steps;
        const moves: Array<{ x: number; y: number }> = [];
        let a = 0;
        let c = 0;
        for (const [da, dc] of path) {
          a += da;
          c += dc;
          const d = at(axis, a, c);
          moves.push({ x: start.x + d.x, y: start.y + d.y });
        }
        const result = drag(s, axis, start, path);
        const committed = Math.abs(a) >= 24;
        const broken = traceBroken(s.calls, { scale, start, moves, committed });
        s.detach();
        return broken.length === 0 && result.swipingSeen && result.clickSwallowed && !html().hasAttribute("data-phone-sim-swiping");
      }),
      { numRuns: 60 },
    );
  });

  it("the end event's direction and target", () => {
    const s = scene(`<div><span id="t">pane</span></div>`, "x");
    drag(s, "x", { x: 500, y: 300 }, [[-30, 0], [-30, 0]]);
    const end = s.calls.find((c) => c.kind === "end");
    expect(end).toMatchObject({ kind: "end", direction: -1, dx: -60 });
    const startCall = s.calls[0];
    expect(startCall?.kind === "start" && startCall.target).toBe(s.target);
  });

  it("a target that leaves the page mid-swipe hands off to its nearest ancestor still in it", () => {
    const s = scene(`<div id="pane"><span id="t">row</span></div>`, "x");
    pointer(s.target, "pointerdown", { x: 400, y: 300, t: 0 });
    pointer(s.target, "pointermove", { x: 430, y: 300, t: 16 });
    s.target.remove();
    pointer(document.body, "pointermove", { x: 460, y: 300, t: 32 });
    const moves = s.calls.filter((c) => c.kind === "move");
    expect(moves.at(-1)?.kind === "move" && (moves.at(-1) as { target: Element }).target.id).toBe("pane");
    document.getElementById("pane")?.remove();
    pointer(document.body, "pointermove", { x: 480, y: 300, t: 48 });
    expect((s.calls.at(-1) as { target: Element }).target).toBe(s.surface);
    s.detach();
  });

  it("composeSinks calls each sink in turn", () => {
    const one = recordingSink(() => 0);
    const two = recordingSink(() => 0);
    document.body.innerHTML = `<div id="surface"><span id="t">x</span></div>`;
    const surface = document.getElementById("surface") as HTMLElement;
    const detach = attachMouseSwipe(surface, { sink: composeSinks(one.sink, null, two.sink, undefined) });
    pointer(surface, "pointerdown", { x: 400, y: 300, t: 0 });
    pointer(surface, "pointermove", { x: 450, y: 300, t: 16 });
    pointer(surface, "pointerup", { x: 450, y: 300, t: 32, buttons: 0 });
    detach();
    expect(one.calls.map((c) => c.kind)).toEqual(["start", "move", "end"]);
    expect(two.calls.map((c) => c.kind)).toEqual(["start", "move", "end"]);
  });
});

describe("Escape before a press has decided", () => {
  it("drops the press and leaves the key to the page; the next press swipes", async () => {
    await fc.assert(
      fc.property(axisArb, startArb, fc.integer({ min: 0, max: 7 }), fc.constantFrom(-1, 1), (axis, start, wander, sign) => {
        const spy = spyListeners(win);
        const s = scene(`<div><span id="t">pane</span></div>`, axis);
        const to = (along: number): { x: number; y: number } => {
          const d = at(axis, sign * along, 0);
          return { x: start.x + d.x, y: start.y + d.y };
        };
        pointer(s.target, "pointerdown", { ...start, t: 1000 });
        if (wander > 0) pointer(s.target, "pointermove", { ...to(wander), t: 1016 });
        let reached = false;
        s.target.addEventListener("keydown", () => (reached = true), { once: true });
        const free = !key(s.target, "Escape", 1020).defaultPrevented && reached;
        const listeners = spy.active().length;
        pointer(s.target, "pointermove", { ...to(60), t: 1032 });
        pointer(s.target, "pointerup", { ...to(60), t: 1048, buttons: 0 });
        const quiet = s.calls.length === 0 && !html().hasAttribute("data-phone-sim-swiping") && !click(s.target, 1, 1050).defaultPrevented;
        const next = drag(s, axis, start, [[60, 0]]);
        s.detach();
        spy.restore();
        return free && listeners === 0 && quiet && next.swipingSeen && s.calls.map((c) => c.kind).join() === "start,move,end";
      }),
      { numRuns: RUNS },
    );
  });
});

describe("cancels", () => {
  const reasons: Array<[MouseSwipeCancelReason, (s: Scene, axis: SwipeAxis, p: { x: number; y: number }) => void]> = [
    ["escape", (s) => {
      let reached = false;
      const listener = () => (reached = true);
      s.target.addEventListener("keydown", listener);
      const event = key(s.target, "Escape", 2000);
      s.target.removeEventListener("keydown", listener);
      if (!event.defaultPrevented || reached) throw new Error("Escape not captured");
    }],
    ["blur", () => blurWindow(win, 2000)],
    ["leave-viewport", (s, axis, p) => pointer(s.target, "pointermove", { ...(axis === "x" ? { x: -1, y: p.y } : { x: p.x, y: -1 }), t: 2000 })],
    ["buttons-lost", (s, _, p) => pointer(s.target, "pointermove", { ...p, t: 2000, buttons: 0 })],
    ["pointercancel", (s, _, p) => pointer(s.target, "pointercancel", { ...p, t: 2000 })],
    ["teardown", (s) => s.detach()],
  ];

  for (const [reason, trigger] of reasons) {
    it(`${reason} cancels the swipe`, async () => {
      await fc.assert(
        fc.property(axisArb, startArb, fc.integer({ min: 9, max: 80 }), fc.constantFrom(-1, 1), (axis, start, travel, sign) => {
          const s = scene(`<div><span id="t">pane</span></div>`, axis);
          pointer(s.target, "pointerdown", { ...start, t: 1000 });
          const d = at(axis, sign * travel, 0);
          const p = { x: start.x + d.x, y: start.y + d.y };
          pointer(s.target, "pointermove", { ...p, t: 1016 });
          trigger(s, axis, p);
          // Moves after the cancel send nothing; the release commits nothing.
          pointer(s.target, "pointermove", { x: p.x + 50, y: p.y + 50, t: 2016 });
          pointer(s.target, "pointerup", { x: p.x + 50, y: p.y + 50, t: 2032, buttons: 0 });
          s.detach();
          const kinds = s.calls.map((c) => (c.kind === "cancel" ? `cancel:${c.reason}` : c.kind));
          return kinds.join(",") === `start,move,cancel:${reason}` && !html().hasAttribute("data-phone-sim-swiping");
        }),
        { numRuns: RUNS },
      );
    });
  }
});

/** Law of the click swallow: only a counted click within 100 ms of the release is swallowed, and only the first. */
export function swallowBroken(observations: ReadonlyArray<{ readonly dt: number; readonly detail: number; readonly swallowed: boolean }>): string[] {
  const first = observations[0];
  if (first === undefined) return [];
  const expected = first.detail !== 0 && first.dt <= 100;
  const out: string[] = [];
  if (first.swallowed !== expected) out.push(`click dt=${first.dt} detail=${first.detail}`);
  if (observations.slice(1).some((o) => o.swallowed)) out.push("a second click swallowed");
  return out;
}

describe("click swallow", () => {
  it("swallows only the release's own click: counted and within 100 ms; then no window listeners stay", async () => {
    const spy = spyListeners(win);
    try {
      await fc.assert(
        fc.property(axisArb, fc.integer({ min: 0, max: 300 }), fc.constantFrom(0, 1, 2), (axis, dt, detail) => {
          const s = scene(`<span id="t">x</span>`, axis);
          const result = drag(s, axis, { x: 400, y: 300 }, [[40, 0]]);
          // drag() already sent one click 10 ms after the release: it is swallowed. Now a fresh swipe and the probe.
          if (!result.clickSwallowed) return false;
          const again = drag(s, axis, { x: 400, y: 300 }, [[40, 0]]);
          void again;
          const observations: Array<{ dt: number; detail: number; swallowed: boolean }> = [];
          // A new swipe whose click comes `dt` ms after the release with `detail`.
          pointer(s.target, "pointerdown", { x: 400, y: 300, t: 5000 });
          const d = at(axis, 40, 0);
          pointer(s.target, "pointermove", { x: 400 + d.x, y: 300 + d.y, t: 5016 });
          pointer(s.target, "pointerup", { x: 400 + d.x, y: 300 + d.y, t: 5032, buttons: 0 });
          for (const extra of [0, 1]) {
            let received = false;
            const listener = (): void => {
              received = true;
            };
            s.target.addEventListener("click", listener);
            click(s.target, detail, 5032 + dt + extra);
            s.target.removeEventListener("click", listener);
            observations.push({ dt: dt + extra, detail, swallowed: !received });
          }
          s.detach();
          return swallowBroken(observations).length === 0 && spy.active().length === 0;
        }),
        { numRuns: 60 },
      );
    } finally {
      spy.restore();
    }
  });

  it("a new press clears a pending swallow", () => {
    const s = scene(`<span id="t">x</span>`, "x");
    pointer(s.target, "pointerdown", { x: 400, y: 300, t: 0 });
    pointer(s.target, "pointermove", { x: 450, y: 300, t: 16 });
    pointer(s.target, "pointerup", { x: 450, y: 300, t: 32, buttons: 0 });
    pointer(s.target, "pointerdown", { x: 450, y: 300, t: 40 });
    pointer(s.target, "pointerup", { x: 450, y: 300, t: 50, buttons: 0 });
    let received = false;
    s.target.addEventListener("click", () => (received = true));
    click(s.target, 1, 55);
    expect(received).toBe(true);
    s.detach();
  });
});

describe("no sink", () => {
  it("attaches nothing: no listeners, no grab cursor, native events untouched", () => {
    const spy = spyListeners(win);
    document.body.innerHTML = `<div id="surface"><span id="t">x</span></div>`;
    const surface = document.getElementById("surface") as HTMLElement;
    const added: string[] = [];
    const add = surface.addEventListener.bind(surface);
    surface.addEventListener = ((type: string, ...rest: unknown[]) => {
      added.push(type);
      return (add as (...args: unknown[]) => void)(type, ...rest);
    }) as typeof surface.addEventListener;
    const detach = attachMouseSwipe(surface, { sink: undefined as unknown as AttachMouseSwipeOptions["sink"] });
    expect(added).toEqual([]);
    expect(surface.hasAttribute("data-phone-sim-swipe")).toBe(false);
    detach();
    spy.restore();
    expect(spy.active()).toEqual([]);
  });

  it("the frame without a sink: overscroll locked, no swipe, no interception (any axis and lock)", async () => {
    await fc.assert(
      fc.property(axisArb, fc.constantFrom<"x" | "y" | "both" | "none" | boolean | undefined>("x", "y", "both", "none", true, false, undefined), (axis, overscroll) => {
        document.body.innerHTML = `<div id="root"><span id="t">x</span></div>`;
        const root = document.getElementById("root") as HTMLElement;
        const target = document.getElementById("t") as HTMLElement;
        const controller = createFrameController(root);
        controller.update({ active: true, axis, overscroll, sink: undefined });
        // Omitted: "x" whatever the axis; `true`: the axis.
        const expected = overscroll === "none" || overscroll === false ? null : overscroll === "x" || overscroll === "y" || overscroll === "both" ? overscroll : overscroll === true ? axis : "x";
        const lockOk = html().getAttribute("data-phone-sim-overscroll") === expected;
        const down = pointer(target, "pointerdown", { x: 400, y: 300, t: 0 });
        const d = at(axis, 60, 0);
        pointer(target, "pointermove", { x: 400 + d.x, y: 300 + d.y, t: 16 });
        const select = plainEvent(target, "selectstart", 20);
        pointer(target, "pointerup", { x: 400 + d.x, y: 300 + d.y, t: 32, buttons: 0 });
        const c = click(target, 1, 40);
        const untouched = !down.defaultPrevented && !select.defaultPrevented && !c.defaultPrevented && !root.hasAttribute("data-phone-sim-swipe") && !html().hasAttribute("data-phone-sim-swiping");
        controller.update({ active: false, axis, overscroll });
        const released = !html().hasAttribute("data-phone-sim-overscroll");
        controller.destroy();
        return lockOk && untouched && released;
      }),
      { numRuns: RUNS },
    );
  });

  it("a sink set later attaches, and clearing it detaches", () => {
    document.body.innerHTML = `<div id="root"><span id="t">x</span></div>`;
    const root = document.getElementById("root") as HTMLElement;
    const rec = recordingSink(() => 0);
    const controller = createFrameController(root);
    controller.update({ active: true });
    expect(root.hasAttribute("data-phone-sim-swipe")).toBe(false);
    controller.update({ active: true, sink: rec.sink });
    expect(root.hasAttribute("data-phone-sim-swipe")).toBe(true);
    controller.update({ active: true, sink: rec.sink, interactive: false });
    expect(root.hasAttribute("data-phone-sim-swipe")).toBe(false);
    controller.update({ active: true, sink: null });
    expect(root.hasAttribute("data-phone-sim-swipe")).toBe(false);
    controller.destroy();
  });
});

describe("mouse swipe: red controls", () => {
  it("skipping the keep-attribute check leaks kept presses", () => {
    const s = scene(`<div data-swipe-keep=""><span id="t">map</span></div>`, "x", { exclusions: { keepAttributes: [] } });
    expect(leaks(s, "x", { x: 400, y: 300 }).length).toBeGreaterThan(0);
  });

  const sample = (scale: number) => {
    const s = scene(`<span id="t">x</span>`, "x", { getScale: () => scale });
    drag(s, "x", { x: 400, y: 300 }, [[30, 0], [30, 0]]);
    s.detach();
    return { calls: s.calls, o: { scale, start: { x: 400, y: 300 }, moves: [{ x: 430, y: 300 }, { x: 460, y: 300 }], committed: true } };
  };

  it("the trace law holds for the real calls", () => {
    const { calls, o } = sample(0.75);
    expect(traceBroken(calls, o)).toEqual([]);
  });

  it("omitting onMove on the crossing frame breaks the trace law", () => {
    const { calls, o } = sample(1);
    const mutant = calls.filter((c, i) => !(c.kind === "move" && i === 1));
    expect(traceBroken(mutant, o)).toContain("onStart without onMove in the same frame");
  });

  it("omitting the scale division breaks the trace law", () => {
    const { calls, o } = sample(0.6);
    const mutant = calls.map((c) => (c.kind === "start" || c.kind === "move" ? { ...c, x: c.x * o.scale, y: c.y * o.scale, ...(c.kind === "move" ? { dx: c.dx * o.scale } : {}) } : c)) as SinkCall[];
    expect(traceBroken(mutant, o).length).toBeGreaterThan(0);
  });

  it("omitting the swallow's expiry breaks the swallow law", () => {
    const mutant = [{ dt: 250, detail: 1, swallowed: true }];
    expect(swallowBroken(mutant)).toEqual(["click dt=250 detail=1"]);
  });
});

describe("overscroll lock", () => {
  it('defaults to "x" whatever the axis; `true` locks the axis', () => {
    document.body.innerHTML = `<div id="root"></div>`;
    const root = document.getElementById("root") as HTMLElement;
    const controller = createFrameController(root);
    const lockFor = (options: Parameters<typeof controller.update>[0]): string | null => {
      controller.update(options);
      return html().getAttribute("data-phone-sim-overscroll");
    };
    expect(lockFor({ axis: "y" })).toBe("x");
    expect(lockFor({ axis: "y", overscroll: true })).toBe("y");
    expect(lockFor({ axis: "x" })).toBe("x");
    expect(lockFor({ axis: "x", overscroll: true })).toBe("x");
    expect(lockFor({ axis: "y", overscroll: "both" })).toBe("both");
    expect(lockFor({ axis: "y", overscroll: false })).toBe(null);
    expect(lockFor({ axis: "x", overscroll: "none" })).toBe(null);
    controller.destroy();
    expect(html().hasAttribute("data-phone-sim-overscroll")).toBe(false);
  });

  it("is reference-counted per axis", () => {
    const a = lockOverscroll("x", document);
    const b = lockOverscroll("y", document);
    expect(html().getAttribute("data-phone-sim-overscroll")).toBe("both");
    a();
    a();
    expect(html().getAttribute("data-phone-sim-overscroll")).toBe("y");
    b();
    expect(html().hasAttribute("data-phone-sim-overscroll")).toBe(false);
  });
});

// @vitest-environment happy-dom
// composeSinks keeps every press whole on its own: two bindings on one surface sharing a composed sink each get their
// own start and their own end or cancel; a composed sink given to composeSinks again is spread into its sinks, so the
// same sink twice hears each call twice and never loses one; a start that throws cancels the sinks that heard it, once,
// even through a wrapper that composes on its own; and a sink that tears the swipe down from inside its start or a move
// ends the swipe there, for itself and every sink after it.
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { attachMouseSwipe, composeSinks, type MouseSwipeCancelEvent, type MouseSwipeSink, type MouseSwipeStartEvent } from "../src/dom.js";
import { definePhoneSimElement, type PhoneSimElement } from "../src/element.js";
import { pointer, spyListeners, type Win } from "./helpers/pointer.js";

const win = document.defaultView as unknown as Win;

beforeAll(() => {
  definePhoneSimElement();
});

afterEach(() => {
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("data-phone-sim-swiping");
  document.documentElement.removeAttribute("data-phone-sim-overscroll");
});

/** A sink that records `name:kind` (and the cancel's reason) into `calls`. */
const named = (calls: string[], name: string, extra: Partial<MouseSwipeSink> = {}): MouseSwipeSink => ({
  onStart: (e) => {
    calls.push(`${name}:start`);
    extra.onStart?.(e);
  },
  onMove: (e) => {
    calls.push(`${name}:move`);
    extra.onMove?.(e);
  },
  onEnd: (e) => {
    calls.push(`${name}:end`);
    extra.onEnd?.(e);
  },
  onCancel: (e) => {
    calls.push(`${name}:cancel:${e.reason}`);
    extra.onCancel?.(e);
  },
});

const count = (calls: readonly string[], entry: string): number => calls.filter((c) => c === entry).length;

const scene = (): { surface: HTMLElement; target: HTMLElement } => {
  document.body.innerHTML = `<div id="surface"><span id="t">pane</span></div>`;
  return { surface: document.getElementById("surface") as HTMLElement, target: document.getElementById("t") as HTMLElement };
};

/** A left drag on `target`, `travel` px to the left in four moves, released at the end. */
function drag(target: Element, travel: number, at = 0): void {
  pointer(target, "pointerdown", { x: 400, y: 300, t: at });
  for (let i = 1; i <= 4; i++) pointer(target, "pointermove", { x: 400 - (travel * i) / 4, y: 300, t: at + 16 * i });
  pointer(target, "pointerup", { x: 400 - travel, y: 300, t: at + 80, buttons: 0 });
}

describe("two bindings on one surface sharing a composed sink", () => {
  it("each press gets its own start and its own end or cancel", () => {
    const spy = spyListeners(win);
    try {
      const { surface, target } = scene();
      const calls: string[] = [];
      const shared = composeSinks(named(calls, "a"), named(calls, "b"));
      const near = attachMouseSwipe(surface, { sink: shared, minCommitPx: 20 });
      const far = attachMouseSwipe(surface, { sink: shared, minCommitPx: 200 });
      drag(target, 100);
      for (const name of ["a", "b"]) {
        expect(count(calls, `${name}:start`)).toBe(2);
        expect(count(calls, `${name}:end`)).toBe(1);
        expect(count(calls, `${name}:cancel:short-drag`)).toBe(1);
      }
      near();
      far();
      expect(spy.active().filter((r) => r.type !== "click" && r.type !== "pointerdown")).toEqual([]);
    } finally {
      spy.restore();
    }
  });

  it("the events carry nothing new that a spread, a key list or JSON would see", () => {
    const { surface, target } = scene();
    const seen: MouseSwipeStartEvent[] = [];
    const detach = attachMouseSwipe(surface, { sink: { onStart: (e) => seen.push(e) } });
    drag(target, 100);
    expect(Object.keys(seen[0]!)).toEqual(["target", "surface", "axis", "x", "y", "elapsed"]);
    expect(Object.getOwnPropertySymbols({ ...seen[0]! })).toEqual([]);
    detach();
  });
});

describe("the same sink composed twice", () => {
  it("composeSinks(a, a) whose second start throws cancels a exactly once, and the error goes on", () => {
    const { surface } = scene();
    const calls: string[] = [];
    let starts = 0;
    const a = named(calls, "a", {
      onStart: () => {
        starts += 1;
        if (starts === 2) throw new Error("second start");
      },
    });
    const composed = composeSinks(a, a);
    const start: MouseSwipeStartEvent = { target: surface, surface, axis: "x", x: 0, y: 0, elapsed: 0 };
    expect(() => composed.onStart?.(start)).toThrow("second start");
    expect(calls).toEqual(["a:start", "a:start", "a:cancel:teardown"]);
    // The swipe is over: nothing more reaches a.
    composed.onMove?.({ ...start, dx: -10, dy: 0 });
    composed.onEnd?.({ ...start, dx: -10, dy: 0, direction: -1 });
    expect(calls.length).toBe(3);
  });

  for (const ending of ["end", "cancel"] as const) {
    it(`composeSinks(inner, inner) with inner = composeSinks(a, b): every start has its ${ending}`, () => {
      const { surface, target } = scene();
      const calls: string[] = [];
      const inner = composeSinks(named(calls, "a"), named(calls, "b"));
      const detach = attachMouseSwipe(surface, { sink: composeSinks(inner, inner) });
      drag(target, ending === "end" ? 100 : 12);
      const last = ending === "end" ? "end" : "cancel:short-drag";
      expect(calls.filter((c) => c.endsWith(":start"))).toEqual(["a:start", "b:start", "a:start", "b:start"]);
      expect(calls.filter((c) => c.endsWith(`:${last}`))).toEqual([`a:${last}`, `b:${last}`, `a:${last}`, `b:${last}`]);
      detach();
    });
  }

  it("a start that throws cancels, through a wrapper that composes on its own, the sinks that heard it", () => {
    const { surface } = scene();
    const calls: string[] = [];
    // A wrapper the outer composition cannot see into: it forwards to its own composed sink.
    const own = composeSinks(named(calls, "a"));
    const wrapper: MouseSwipeSink = {
      onStart: (e) => own.onStart?.(e),
      onMove: (e) => own.onMove?.(e),
      onEnd: (e) => own.onEnd?.(e),
      onCancel: (e) => own.onCancel?.(e),
    };
    const thrower: MouseSwipeSink = {
      onStart: () => {
        throw new Error("thrower");
      },
    };
    // The start event comes from a binding, so it carries its press.
    const starts: MouseSwipeStartEvent[] = [];
    const target = surface.querySelector("#t") as HTMLElement;
    const detach = attachMouseSwipe(surface, { sink: { onStart: (e) => void starts.push(e) } });
    drag(target, 100);
    detach();
    const composed = composeSinks(wrapper, thrower);
    expect(() => composed.onStart?.(starts[0]!)).toThrow("thrower");
    expect(calls).toEqual(["a:start", "a:cancel:teardown"]);
  });
});

describe("a sink that tears the swipe down from inside a call", () => {
  it("a's start detaching the binding cancels a once and never starts b", () => {
    const spy = spyListeners(win);
    try {
      const { surface, target } = scene();
      const calls: string[] = [];
      let detach: () => void = () => {};
      detach = attachMouseSwipe(surface, { sink: composeSinks(named(calls, "a", { onStart: () => detach() }), named(calls, "b")) });
      drag(target, 100);
      expect(calls).toEqual(["a:start", "a:cancel:teardown"]);
      expect(spy.active()).toEqual([]);
      expect(document.documentElement.hasAttribute("data-phone-sim-swiping")).toBe(false);
    } finally {
      spy.restore();
    }
  });

  it("a's move removing <phone-sim> cancels a and b, and b hears no move after its cancel", () => {
    document.body.innerHTML = `<phone-sim id="phone"><span id="t">pane</span></phone-sim>`;
    const el = document.getElementById("phone") as PhoneSimElement;
    const calls: string[] = [];
    let moves = 0;
    el.sink = composeSinks(
      named(calls, "a", {
        onMove: () => {
          moves += 1;
          if (moves === 2) el.remove();
        },
      }),
      named(calls, "b"),
    );
    drag(document.getElementById("t") as HTMLElement, 100);
    // The second move removes the frame inside a's move: b never hears that move, before or after its cancel.
    expect(calls).toEqual(["a:start", "b:start", "a:move", "b:move", "a:move", "a:cancel:teardown", "b:cancel:teardown"]);
    expect(document.documentElement.hasAttribute("data-phone-sim-swiping")).toBe(false);
  });

  it("a cancel that comes inside a start reaches that sink once, after its start, with the cancel's event", () => {
    const { surface } = scene();
    const calls: string[] = [];
    let composed: MouseSwipeSink = {};
    const cancel: MouseSwipeCancelEvent = { target: surface, surface, axis: "x", reason: "escape" };
    composed = composeSinks(named(calls, "a"), named(calls, "b", { onStart: () => composed.onCancel?.(cancel) }), named(calls, "c"));
    composed.onStart?.({ target: surface, surface, axis: "x", x: 0, y: 0, elapsed: 0 });
    expect(calls).toEqual(["a:start", "b:start", "a:cancel:escape", "b:cancel:escape"]);
  });
});

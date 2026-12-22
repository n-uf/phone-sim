// @vitest-environment happy-dom
// A sink that changes its binding from inside the teardown cancel that clearing it causes: removing the frame, setting
// a new sink, updating or destroying the binding. The call made inside the cancel has the last word: a removed frame
// keeps no overscroll lock and no listener; a new sink is attached and takes the next press. And composeSinks keeps
// each sink's swipe whole when one of them tears the swipe down: a real @n-uf/motion pagedSwipeOn never stays armed.
import { pagedSwipeOn, type PagedSwipeOn } from "@n-uf/motion/browser";
import { createFakeClock } from "@n-uf/motion/clock";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { useMouseSwipe as useReactMouseSwipe } from "../dist/react.js";
import { composeSinks, type MouseSwipeSink } from "../src/dom.js";
import { definePhoneSimElement, type PhoneSimElement } from "../src/element.js";
import { createFrameController } from "../src/internal/frame.js";
import { createSwipeBinding } from "../src/internal/live.js";
import { motionSwipeSink } from "../src/motion.js";
import { pointer, recordingSink, spyListeners, type SinkCall, type Win } from "./helpers/pointer.js";

const win = document.defaultView as unknown as Win;
const html = (): HTMLElement => document.documentElement;
const kinds = (calls: readonly SinkCall[]): string[] => calls.map((c) => (c.kind === "cancel" ? `cancel:${c.reason}` : c.kind));
const marks = (): { overscroll: string | null; swiping: boolean } => ({ overscroll: html().getAttribute("data-phone-sim-overscroll"), swiping: html().hasAttribute("data-phone-sim-swiping") });

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  definePhoneSimElement();
});

afterEach(() => {
  document.body.innerHTML = "";
  html().removeAttribute("data-phone-sim-swiping");
  html().removeAttribute("data-phone-sim-overscroll");
});

/** A press on `target` that swipes left by 20 px per move. */
function press(target: HTMLElement, start = 0) {
  let t = start;
  let x = 400;
  pointer(target, "pointerdown", { x, y: 300, t });
  return {
    move(times = 1): void {
      for (let i = 0; i < times; i++) {
        t += 16;
        x -= 20;
        pointer(target, "pointermove", { x, y: 300, t });
      }
    },
    up(): void {
      t += 16;
      pointer(target, "pointerup", { x, y: 300, t, buttons: 0 });
    },
  };
}

/** A sink that records, and runs `inCancel` inside its `onCancel`. */
function cancelling(inCancel: () => void): { readonly sink: MouseSwipeSink; readonly calls: SinkCall[] } {
  const rec = recordingSink(() => 0);
  return {
    calls: rec.calls,
    sink: {
      ...rec.sink,
      onCancel: (event) => {
        rec.sink.onCancel?.(event);
        inCancel();
      },
    },
  };
}

/** A binding under test, driven synchronously. */
interface Harness {
  readonly target: HTMLElement;
  /** Whether it locks overscroll on "x" while it lives. */
  readonly locks: boolean;
  setSink(sink: MouseSwipeSink | null): void;
  /** Removes the frame, or destroys the binding. */
  remove(): void;
}

const scene = (): { surface: HTMLElement; target: HTMLElement } => {
  document.body.innerHTML = `<div id="surface"><div id="pager"><span id="t">pane</span></div></div>`;
  return { surface: document.getElementById("surface") as HTMLElement, target: document.getElementById("t") as HTMLElement };
};

const harnesses: Record<string, (sink: MouseSwipeSink) => Harness> = {
  "<phone-sim>": (initial) => {
    document.body.innerHTML = `<phone-sim id="surface"><div id="pager"><span id="t">pane</span></div></phone-sim>`;
    const el = document.getElementById("surface") as PhoneSimElement;
    el.sink = initial;
    return {
      target: document.getElementById("t") as HTMLElement,
      locks: true,
      setSink: (sink) => {
        el.sink = sink;
      },
      remove: () => el.remove(),
    };
  },
  "frame controller": (initial) => {
    const { surface, target } = scene();
    const controller = createFrameController(surface);
    controller.update({ sink: initial });
    return { target, locks: true, setSink: (sink) => controller.update({ sink }), remove: () => controller.destroy() };
  },
  createSwipeBinding: (initial) => {
    const { surface, target } = scene();
    const binding = createSwipeBinding();
    binding.update(surface, { sink: initial });
    return { target, locks: false, setSink: (sink) => binding.update(surface, { sink }), remove: () => binding.destroy() };
  },
};

describe("a sink that changes its binding inside the teardown cancel", () => {
  for (const [name, make] of Object.entries(harnesses)) {
    it(`${name}: cleared mid-swipe and removed inside onCancel: no overscroll lock, no listener`, () => {
      const spy = spyListeners(win);
      try {
        let harness: Harness | null = null;
        const a = cancelling(() => harness?.remove());
        harness = make(a.sink);
        expect(marks().overscroll).toBe(harness.locks ? "x" : null);
        const p = press(harness.target);
        p.move(3);
        harness.setSink(null);
        expect(kinds(a.calls)).toEqual(["start", "move", "move", "move", "cancel:teardown"]);
        expect(marks()).toEqual({ overscroll: null, swiping: false });
        expect(spy.active()).toEqual([]);
        p.move(2);
        p.up();
        expect(a.calls.length).toBe(5);
        expect(marks()).toEqual({ overscroll: null, swiping: false });
        expect(spy.active()).toEqual([]);
      } finally {
        spy.restore();
      }
    });

    it(`${name}: cleared mid-swipe and given a new sink inside onCancel: the new sink is attached and takes the next press`, () => {
      const spy = spyListeners(win);
      try {
        const b = recordingSink(() => 0);
        let harness: Harness | null = null;
        const a = cancelling(() => harness?.setSink(b.sink));
        harness = make(a.sink);
        const p = press(harness.target);
        p.move(3);
        harness.setSink(null);
        expect(kinds(a.calls)).toEqual(["start", "move", "move", "move", "cancel:teardown"]);
        // The rest of the cancelled press reaches no one.
        p.move(2);
        p.up();
        expect(a.calls.length).toBe(5);
        expect(b.calls).toEqual([]);
        expect(marks()).toEqual({ overscroll: harness.locks ? "x" : null, swiping: false });
        const next = press(harness.target, 2000);
        next.move(3);
        next.up();
        expect(kinds(b.calls)).toEqual(["start", "move", "move", "move", "end"]);
        expect(a.calls.length).toBe(5);
        harness.remove();
        expect(marks()).toEqual({ overscroll: null, swiping: false });
        expect(spy.active()).toEqual([]);
      } finally {
        spy.restore();
      }
    });
  }

  it("createSwipeBinding: update to another element inside onCancel attaches there only", () => {
    document.body.innerHTML = `<div id="one"><span id="t1">one</span></div><div id="two"><span id="t2">two</span></div>`;
    const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
    const binding = createSwipeBinding();
    const b = recordingSink(() => 0);
    const a = cancelling(() => binding.update(el("two"), { sink: b.sink }));
    binding.update(el("one"), { sink: a.sink });
    const p = press(el("t1"));
    p.move(2);
    binding.update(el("one"), { sink: null });
    p.up();
    expect(kinds(a.calls)).toEqual(["start", "move", "move", "cancel:teardown"]);
    const onOne = press(el("t1"), 1000);
    onOne.move(3);
    onOne.up();
    expect(b.calls).toEqual([]);
    const onTwo = press(el("t2"), 2000);
    onTwo.move(3);
    onTwo.up();
    expect(kinds(b.calls)).toEqual(["start", "move", "move", "move", "end"]);
    binding.destroy();
  });

  it("createSwipeBinding: destroyed inside onCancel after an update with no sink: nothing attached, no listener", () => {
    const spy = spyListeners(win);
    try {
      const { surface, target } = scene();
      const binding = createSwipeBinding();
      const a = cancelling(() => binding.destroy());
      binding.update(surface, { sink: a.sink });
      const p = press(target);
      p.move(2);
      binding.update(surface, { sink: null });
      expect(kinds(a.calls)).toEqual(["start", "move", "move", "cancel:teardown"]);
      expect(spy.active()).toEqual([]);
      expect(surface.hasAttribute("data-phone-sim-swipe")).toBe(false);
      p.up();
    } finally {
      spy.restore();
    }
  });

  it("React useMouseSwipe: cleared mid-swipe and given a new sink inside onCancel: the new sink takes the next press", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    function Pane({ sink }: { readonly sink: MouseSwipeSink | null }): React.ReactElement {
      const el = React.useRef<HTMLDivElement | null>(null);
      useReactMouseSwipe(el, { sink });
      return (
        <div ref={el} id="surface">
          <span id="t">pane</span>
        </div>
      );
    }
    const b = recordingSink(() => 0);
    const a = cancelling(() => root.render(<Pane sink={b.sink} />));
    await act(async () => root.render(<Pane sink={a.sink} />));
    const target = host.querySelector("#t") as HTMLElement;
    const p = press(target);
    p.move(2);
    await act(async () => root.render(<Pane sink={null} />));
    expect(kinds(a.calls)).toEqual(["start", "move", "move", "cancel:teardown"]);
    p.up();
    const next = press(target, 2000);
    next.move(3);
    next.up();
    expect(kinds(b.calls)).toEqual(["start", "move", "move", "move", "end"]);
    await act(async () => root.unmount());
  });
});

describe("composeSinks with a sink that tears the swipe down, and a real pagedSwipeOn", () => {
  /** The pager under the press, its phases as they change, and a host that finishes every settle. */
  function pagerOn(element: HTMLElement): { readonly pager: PagedSwipeOn; readonly phases: string[] } {
    const clock = createFakeClock();
    const pager = pagedSwipeOn(element, { clock, mouse: true, touch: false });
    const phases: string[] = [];
    pager.swipe.subscribe((next, previous) => {
      if (next.phase !== previous.phase) phases.push(next.phase);
      if (next.phase === "settling" && previous.phase !== "settling") pager.swipe.send({ type: "settled" });
    });
    pager.swipe.send({ type: "context", hasPrev: true, hasNext: true });
    return { pager, phases };
  }

  /** `motionSwipeSink()`, recording the events it hands the pager. */
  function motion(events: string[]): MouseSwipeSink {
    const inner = motionSwipeSink();
    return {
      onStart: (e) => (events.push("mouse-start"), inner.onStart?.(e)),
      onMove: (e) => (events.push("mouse-move"), inner.onMove?.(e)),
      onEnd: (e) => (events.push("mouse-end"), inner.onEnd?.(e)),
      onCancel: (e) => (events.push("cancel"), inner.onCancel?.(e)),
    };
  }

  const cases: ReadonlyArray<[string, (clear: () => void, m: MouseSwipeSink) => MouseSwipeSink, string[]]> = [
    ["composeSinks({ onStart: clear }, motion): the pager hears nothing", (clear, m) => composeSinks({ onStart: clear }, m), []],
    ["composeSinks(motion, { onStart: clear }): the pager hears its start, then its cancel", (clear, m) => composeSinks(m, { onStart: clear }), ["mouse-start", "cancel"]],
    ["composeSinks({ onMove: clear }, motion): the pager hears its start and its cancel, no move", (clear, m) => composeSinks({ onMove: clear }, m), ["mouse-start", "cancel"]],
  ];

  for (const name of ["createSwipeBinding", "<phone-sim>"]) {
    for (const [title, compose, expected] of cases) {
      it(`${name}: ${title}, and it ends idle`, () => {
        const events: string[] = [];
        let harness: Harness | null = null;
        harness = harnesses[name]!(compose(() => harness?.setSink(null), motion(events)));
        const { pager, phases } = pagerOn(document.getElementById("pager") as HTMLElement);
        const p = press(harness.target);
        p.move(3);
        p.up();
        expect(events).toEqual(expected);
        expect(pager.swipe.peek().phase).toBe("idle");
        expect(phases.at(-1) ?? "idle").toBe("idle");
        expect(marks().swiping).toBe(false);
        pager.dispose();
        harness.remove();
      });
    }
  }

  it("a swipe ended and started again on the same surface is composed afresh", () => {
    const events: string[] = [];
    const { surface, target } = scene();
    const binding = createSwipeBinding();
    binding.update(surface, { sink: composeSinks(motion(events)) });
    const { pager } = pagerOn(document.getElementById("pager") as HTMLElement);
    for (const at of [0, 5000]) {
      const p = press(target, at);
      p.move(3);
      p.up();
    }
    expect(events).toEqual(["mouse-start", "mouse-move", "mouse-move", "mouse-move", "mouse-end", "mouse-start", "mouse-move", "mouse-move", "mouse-move", "mouse-end"]);
    expect(pager.swipe.peek().phase).not.toBe("tracking");
    pager.dispose();
    binding.destroy();
  });
});

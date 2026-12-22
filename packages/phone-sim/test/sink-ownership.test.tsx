// @vitest-environment happy-dom
// A press keeps the sink it went down with. Clearing the sink mid-swipe cancels the swipe on that sink ("teardown")
// and nothing stays listening; replacing it sends the rest of the swipe, and its end, to the old sink only, and the
// next press to the new one. Checked on attachMouseSwipe with live options, createSwipeBinding, the frame controller,
// <phone-sim>, React's and Vue's useMouseSwipe, and a real @n-uf/motion pagedSwipeOn that must come back to idle.
import { pagedSwipeOn, type PagedSwipeOn } from "@n-uf/motion/browser";
import { createFakeClock } from "@n-uf/motion/clock";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { createApp, defineComponent, h, nextTick, ref as vueRef, shallowRef } from "vue";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { useMouseSwipe as useReactMouseSwipe } from "../dist/react.js";
import { useMouseSwipe as useVueMouseSwipe } from "../dist/vue.js";
import { attachMouseSwipe, composeSinks, type MouseSwipeSink } from "../src/dom.js";
import { definePhoneSimElement, type PhoneSimElement } from "../src/element.js";
import { createFrameController } from "../src/internal/frame.js";
import { createSwipeBinding, type MouseSwipeBinding } from "../src/internal/live.js";
import { motionSwipeSink } from "../src/motion.js";
import { pointer, recordingSink, spyListeners, type SinkCall, type Win } from "./helpers/pointer.js";

const win = document.defaultView as unknown as Win;
const html = (): HTMLElement => document.documentElement;
const kinds = (calls: readonly SinkCall[]): string[] => calls.map((c) => (c.kind === "cancel" ? `cancel:${c.reason}` : c.kind));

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

/** Something that holds a sink: how each binding under test is driven. */
interface Harness {
  readonly target: HTMLElement;
  /** Bare attachMouseSwipe stays attached when its sink reads null: the press under way just carries on. */
  readonly stays?: boolean;
  setSink(sink: MouseSwipeSink | null): Promise<void> | void;
  dispose(): Promise<void> | void;
}

type Make = (sink: MouseSwipeSink) => Promise<Harness> | Harness;

const scene = (): { surface: HTMLElement; target: HTMLElement } => {
  document.body.innerHTML = `<div id="surface"><div id="pager"><span id="t">pane</span></div></div>`;
  return { surface: document.getElementById("surface") as HTMLElement, target: document.getElementById("t") as HTMLElement };
};

const harnesses: Record<string, Make> = {
  "attachMouseSwipe with live options": (initial) => {
    const { surface, target } = scene();
    let sink: MouseSwipeSink | null = initial;
    const detach = attachMouseSwipe(surface, {
      get sink(): MouseSwipeSink {
        return sink as MouseSwipeSink;
      },
    });
    return {
      target,
      stays: true,
      setSink: (next) => {
        sink = next;
      },
      dispose: detach,
    };
  },
  createSwipeBinding: (initial) => {
    const { surface, target } = scene();
    const binding = createSwipeBinding();
    binding.update(surface, { sink: initial });
    return { target, setSink: (sink) => binding.update(surface, { sink }), dispose: () => binding.destroy() };
  },
  "frame controller": (initial) => {
    const { surface, target } = scene();
    const controller = createFrameController(surface);
    controller.update({ sink: initial, overscroll: "none" });
    return { target, setSink: (sink) => controller.update({ sink, overscroll: "none" }), dispose: () => controller.destroy() };
  },
  "<phone-sim>": (initial) => {
    document.body.innerHTML = `<phone-sim id="surface" overscroll="none"><div id="pager"><span id="t">pane</span></div></phone-sim>`;
    const el = document.getElementById("surface") as PhoneSimElement;
    el.sink = initial;
    return {
      target: document.getElementById("t") as HTMLElement,
      setSink: (sink) => {
        el.sink = sink;
      },
      dispose: () => el.remove(),
    };
  },
  "React useMouseSwipe": async (initial) => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    function Pane({ sink }: { readonly sink: MouseSwipeSink | null }): React.ReactElement {
      const el = React.useRef<HTMLDivElement | null>(null);
      useReactMouseSwipe(el, { sink });
      return (
        <div ref={el} id="surface">
          <div id="pager">
            <span id="t">pane</span>
          </div>
        </div>
      );
    }
    await act(async () => root.render(<Pane sink={initial} />));
    return {
      target: host.querySelector("#t") as HTMLElement,
      setSink: async (sink) => {
        await act(async () => root.render(<Pane sink={sink} />));
      },
      dispose: async () => {
        await act(async () => root.unmount());
      },
    };
  },
  "Vue useMouseSwipe": async (initial) => {
    const host = document.body.appendChild(document.createElement("div"));
    const sink = shallowRef<MouseSwipeSink | null>(initial);
    const Pane = defineComponent({
      setup() {
        const el = vueRef<HTMLElement | null>(null);
        useVueMouseSwipe(el, (): MouseSwipeBinding => ({ sink: sink.value }));
        return () => h("div", { ref: el, id: "surface" }, [h("div", { id: "pager" }, [h("span", { id: "t" }, "pane")])]);
      },
    });
    const app = createApp(Pane);
    app.mount(host);
    await nextTick();
    return {
      target: host.querySelector("#t") as HTMLElement,
      setSink: async (next) => {
        sink.value = next;
        await nextTick();
      },
      dispose: () => app.unmount(),
    };
  },
};

describe("a press keeps the sink it went down with", () => {
  for (const [name, make] of Object.entries(harnesses)) {
    it(`${name}: clearing the sink mid-swipe cancels it on that sink; nothing keeps listening`, async () => {
      const spy = spyListeners(win);
      try {
        const a = recordingSink(() => 0);
        const harness = await make(a.sink);
        const p = press(harness.target);
        p.move(3);
        expect(html().hasAttribute("data-phone-sim-swiping")).toBe(true);
        await harness.setSink(null);
        if (harness.stays === true) {
          // Still attached: the press finishes on the sink it went down with.
          p.move(2);
          p.up();
          expect(kinds(a.calls)).toEqual(["start", "move", "move", "move", "move", "move", "end"]);
        } else {
          expect(kinds(a.calls)).toEqual(["start", "move", "move", "move", "cancel:teardown"]);
          expect(spy.active()).toEqual([]);
          p.move(2);
          p.up();
        }
        expect(html().hasAttribute("data-phone-sim-swiping")).toBe(false);
        // The rest of the gesture reached no one else, and a new press with no sink stays native.
        const seen = a.calls.length;
        const q = press(harness.target, 2000);
        q.move(3);
        q.up();
        expect(a.calls.length).toBe(seen);
        expect(html().hasAttribute("data-phone-sim-swiping")).toBe(false);
        await harness.dispose();
        expect(spy.active()).toEqual([]);
      } finally {
        spy.restore();
      }
    });

    it(`${name}: replacing the sink mid-swipe finishes the swipe on the old sink; the next press goes to the new one`, async () => {
      const a = recordingSink(() => 0);
      const b = recordingSink(() => 0);
      const harness = await make(a.sink);
      const p = press(harness.target);
      p.move(2);
      await harness.setSink(b.sink);
      p.move(2);
      p.up();
      expect(kinds(a.calls)).toEqual(["start", "move", "move", "move", "move", "end"]);
      expect(b.calls).toEqual([]);
      // A press that goes down with `b`, then the sink goes back to `a`: the press stays `b`'s, its cancel too.
      const short = press(harness.target, 1000);
      await harness.setSink(a.sink);
      short.move(1);
      short.up();
      expect(kinds(b.calls)).toEqual(["start", "move", "cancel:short-drag"]);
      expect(kinds(a.calls)).toEqual(["start", "move", "move", "move", "move", "end"]);
      const next = press(harness.target, 2000);
      next.move(2);
      next.up();
      expect(kinds(a.calls).slice(6)).toEqual(["start", "move", "move", "end"]);
      expect(kinds(b.calls)).toEqual(["start", "move", "cancel:short-drag"]);
      await harness.dispose();
    });
  }
});

describe("with a real @n-uf/motion pagedSwipeOn", () => {
  /** The pager under the press, with a host that finishes every settle as the page would. */
  function pagerOn(element: HTMLElement): { readonly pager: PagedSwipeOn; readonly outcomes: string[] } {
    const clock = createFakeClock();
    const pager = pagedSwipeOn(element, { clock, mouse: true, touch: false });
    const outcomes: string[] = [];
    pager.swipe.subscribe((next, previous) => {
      if (next.phase === "settling" && previous.phase !== "settling") {
        outcomes.push(next.outcome);
        pager.swipe.send({ type: "settled" });
      }
    });
    pager.swipe.send({ type: "context", hasPrev: true, hasNext: true });
    return { pager, outcomes };
  }

  for (const name of ["frame controller", "createSwipeBinding", "<phone-sim>", "Vue useMouseSwipe", "React useMouseSwipe"]) {
    it(`${name}: a sink cleared mid-swipe sends the pager its cancel, and it comes back to idle`, async () => {
      const rec = recordingSink(() => 0);
      const harness = await harnesses[name]!(composeSinks(motionSwipeSink(), rec.sink));
      const { pager, outcomes } = pagerOn(document.getElementById("pager") as HTMLElement);
      const p = press(harness.target);
      p.move(3);
      expect(pager.swipe.peek().phase).toBe("tracking");
      await harness.setSink(null);
      expect(kinds(rec.calls).at(-1)).toBe("cancel:teardown");
      expect(outcomes).toEqual(["cancel"]);
      expect(pager.swipe.peek().phase).toBe("idle");
      p.up();
      expect(pager.swipe.peek().phase).toBe("idle");
      pager.dispose();
      await harness.dispose();
    });

    it(`${name}: a sink replaced mid-swipe lets the old one finish the pager's swipe; the next press goes to the new one`, async () => {
      const a = recordingSink(() => 0);
      const b = recordingSink(() => 0);
      const harness = await harnesses[name]!(composeSinks(motionSwipeSink(), a.sink));
      const { pager, outcomes } = pagerOn(document.getElementById("pager") as HTMLElement);
      const p = press(harness.target);
      p.move(2);
      await harness.setSink(composeSinks(motionSwipeSink(), b.sink));
      p.move(3);
      expect(pager.swipe.peek().phase).toBe("tracking");
      p.up();
      expect(kinds(a.calls)).toEqual(["start", "move", "move", "move", "move", "move", "end"]);
      expect(b.calls).toEqual([]);
      expect(outcomes.length).toBe(1);
      expect(pager.swipe.peek().phase).not.toBe("tracking");
      const next = press(harness.target, 5000);
      next.move(3);
      next.up();
      expect(kinds(b.calls)).toEqual(["start", "move", "move", "move", "end"]);
      expect(a.calls.length).toBe(7);
      pager.dispose();
      await harness.dispose();
    });
  }
});

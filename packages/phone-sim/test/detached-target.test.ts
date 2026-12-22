// @vitest-environment happy-dom
// Where a swipe's events go when the pressed element leaves the surface, and a frame torn down and set up again from
// inside the teardown cancel. A frame (or a closed shadow host holding the surface) removed mid-swipe cancels on the
// pressed element, so a real @n-uf/motion pagedSwipeOn under it comes back to idle and swipes again once it is back. A
// pressed element moved out of the surface mid-swipe is skipped for the nearest pressed ancestor still in the surface.
// A <phone-sim> put back in the page, or switched on again, from inside its teardown cancel keeps a live controller;
// a teardown called again from inside its own cancel does nothing.
import { pagedSwipeOn, type PagedSwipeOn } from "@n-uf/motion/browser";
import { createFakeClock } from "@n-uf/motion/clock";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { attachMouseSwipe, composeSinks, type MouseSwipeSink } from "../src/dom.js";
import { definePhoneSimElement, type PhoneSimElement } from "../src/element.js";
import { motionSwipeSink } from "../src/motion.js";
import { pointer, recordingSink, spyListeners, type SinkCall, type Win } from "./helpers/pointer.js";

const win = document.defaultView as unknown as Win;
const html = (): HTMLElement => document.documentElement;
const kinds = (calls: readonly SinkCall[]): string[] => calls.map((c) => (c.kind === "cancel" ? `cancel:${c.reason}` : c.kind));
const marks = (): { overscroll: string | null; swiping: boolean } => ({ overscroll: html().getAttribute("data-phone-sim-overscroll"), swiping: html().hasAttribute("data-phone-sim-swiping") });

beforeAll(() => {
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

/** A pager whose settles finish at once, the phases it went through, and the swipe-mouse events it heard. */
function pagerOn(element: HTMLElement): { readonly pager: PagedSwipeOn; readonly phases: string[]; readonly heard: string[] } {
  const clock = createFakeClock();
  const pager = pagedSwipeOn(element, { clock, mouse: true, touch: false });
  const phases: string[] = [];
  const heard: string[] = [];
  element.addEventListener("swipe-mouse", (event) => heard.push((event as CustomEvent<{ type: string }>).detail.type));
  pager.swipe.subscribe((next, previous) => {
    if (next.phase !== previous.phase) phases.push(next.phase);
    if (next.phase === "settling" && previous.phase !== "settling") pager.swipe.send({ type: "settled" });
  });
  pager.swipe.send({ type: "context", hasPrev: true, hasNext: true });
  return { pager, phases, heard };
}

describe("a surface removed mid-swipe", () => {
  it("<phone-sim> removed inside a move: the pager under the press hears the cancel and swipes again once the frame is back", () => {
    document.body.innerHTML = `<main id="stage"><phone-sim id="phone"><div id="pager"><span id="t">pane</span></div></phone-sim></main>`;
    const el = document.getElementById("phone") as PhoneSimElement;
    const { pager, heard } = pagerOn(document.getElementById("pager") as HTMLElement);
    let armed = true;
    el.sink = composeSinks(motionSwipeSink(), {
      onMove: () => {
        if (!armed) return;
        armed = false;
        el.remove();
      },
    });
    const target = document.getElementById("t") as HTMLElement;
    const p = press(target);
    p.move(3);
    p.up();
    expect(heard).toEqual(["mouse-start", "mouse-move", "cancel"]);
    expect(pager.swipe.peek().phase).toBe("idle");
    expect(marks().swiping).toBe(false);

    (document.getElementById("stage") as HTMLElement).append(el);
    const again = press(target, 1000);
    again.move(3);
    expect(pager.swipe.peek().phase).toBe("tracking");
    again.up();
    expect(heard.slice(3).at(-1)).toBe("mouse-end");
    expect(pager.swipe.peek().phase).toBe("idle");
    pager.dispose();
  });

  // happy-dom routes no event through a slot; the browser spec removes a host whose pager is slotted.
  it("a closed shadow host removed mid-swipe: the pager in its root hears the cancel", () => {
    document.body.innerHTML = `<div id="host"></div>`;
    const host = document.getElementById("host") as HTMLElement;
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = `<div id="surface"><div id="pager"><span id="t">pane</span></div></div>`;
    const { pager, heard } = pagerOn(root.getElementById("pager") as HTMLElement);
    let detach: () => void = () => {};
    let armed = true;
    detach = attachMouseSwipe(root.getElementById("surface") as HTMLElement, {
      sink: composeSinks(motionSwipeSink(), {
        onMove: () => {
          if (!armed) return;
          armed = false;
          // The component that owns the host takes it out and lets go of its swipe.
          host.remove();
          detach();
        },
      }),
    });
    const p = press(root.getElementById("t") as HTMLElement);
    p.move(3);
    p.up();
    expect(heard).toEqual(["mouse-start", "mouse-move", "cancel"]);
    expect(pager.swipe.peek().phase).toBe("idle");
    pager.dispose();
  });

  it("the pressed element moved out of the surface mid-swipe is skipped for the pager still in it", () => {
    document.body.innerHTML = `<div id="surface"><div id="pager"><div id="card"><span id="t">pane</span></div></div></div>`;
    const surface = document.getElementById("surface") as HTMLElement;
    const pagerEl = document.getElementById("pager") as HTMLElement;
    const { pager } = pagerOn(pagerEl);
    const rec = recordingSink(() => 0);
    const targets: Element[] = [];
    const detach = attachMouseSwipe(surface, { sink: composeSinks(motionSwipeSink(), rec.sink, { onEnd: (e) => void targets.push(e.target) }) });
    const p = press(document.getElementById("t") as HTMLElement);
    p.move(3);
    document.body.append(document.getElementById("card") as HTMLElement);
    p.move(1);
    p.up();
    expect(kinds(rec.calls)).toEqual(["start", "move", "move", "move", "move", "end"]);
    expect(rec.calls[4]).toMatchObject({ kind: "move", target: pagerEl });
    expect(targets).toEqual([pagerEl]);
    expect(pager.swipe.peek().phase).toBe("idle");
    pager.dispose();
    detach();
  });
});

describe("a frame set up again from inside its teardown cancel", () => {
  /** A sink that records, and runs `inTeardown` once inside its first teardown cancel. */
  function onTeardown(inTeardown: () => void): { readonly sink: MouseSwipeSink; readonly calls: SinkCall[] } {
    const rec = recordingSink(() => 0);
    let done = false;
    return {
      calls: rec.calls,
      sink: {
        ...rec.sink,
        onCancel: (event) => {
          rec.sink.onCancel?.(event);
          if (event.reason !== "teardown" || done) return;
          done = true;
          inTeardown();
        },
      },
    };
  }

  /** Checks a frame with a live controller: marks, and a full swipe that holds and lets go of the swiping mark. */
  function expectLive(el: PhoneSimElement, calls: SinkCall[], at: number): void {
    expect(el.isConnected).toBe(true);
    expect(el.hasAttribute("data-phone-sim-swipe")).toBe(true);
    expect(marks()).toEqual({ overscroll: "x", swiping: false });
    const before = calls.length;
    const p = press(document.getElementById("t") as HTMLElement, at);
    p.move(3);
    expect(marks().swiping).toBe(true);
    p.up();
    expect(marks().swiping).toBe(false);
    expect(kinds(calls.slice(before))).toEqual(["start", "move", "move", "move", "end"]);
  }

  it("<phone-sim> put back in the page inside the cancel its removal caused keeps a live controller", () => {
    document.body.innerHTML = `<main id="stage"><phone-sim id="phone"><span id="t">pane</span></phone-sim></main>`;
    const el = document.getElementById("phone") as PhoneSimElement;
    const stage = document.getElementById("stage") as HTMLElement;
    const a = onTeardown(() => stage.append(el));
    el.sink = a.sink;
    const p = press(document.getElementById("t") as HTMLElement);
    p.move(3);
    el.remove();
    expect(kinds(a.calls)).toEqual(["start", "move", "move", "move", "cancel:teardown"]);
    p.up();
    expectLive(el, a.calls, 1000);
    el.remove();
    expect(marks()).toEqual({ overscroll: null, swiping: false });
  });

  it("<phone-sim> switched on again inside the cancel its switching off caused keeps a live controller", () => {
    document.body.innerHTML = `<main id="stage"><phone-sim id="phone"><span id="t">pane</span></phone-sim></main>`;
    const el = document.getElementById("phone") as PhoneSimElement;
    const a = onTeardown(() => {
      el.active = true;
    });
    el.sink = a.sink;
    const p = press(document.getElementById("t") as HTMLElement);
    p.move(3);
    el.active = false;
    expect(kinds(a.calls)).toEqual(["start", "move", "move", "move", "cancel:teardown"]);
    p.up();
    expect(el.getAttribute("data-phone-sim")).toBe("active");
    expectLive(el, a.calls, 1000);
    el.remove();
    expect(marks()).toEqual({ overscroll: null, swiping: false });
  });

  it("a teardown called again inside its own cancel does nothing more", () => {
    const spy = spyListeners(win);
    try {
      document.body.innerHTML = `<div id="surface"><span id="t">pane</span></div>`;
      const surface = document.getElementById("surface") as HTMLElement;
      let detach: () => void = () => {};
      const a = onTeardown(() => detach());
      detach = attachMouseSwipe(surface, { sink: a.sink });
      const p = press(document.getElementById("t") as HTMLElement);
      p.move(3);
      detach();
      p.move(1);
      p.up();
      expect(kinds(a.calls)).toEqual(["start", "move", "move", "move", "cancel:teardown"]);
      expect(surface.hasAttribute("data-phone-sim-swipe")).toBe(false);
      expect(marks().swiping).toBe(false);
      expect(spy.active()).toEqual([]);
    } finally {
      spy.restore();
    }
  });
});

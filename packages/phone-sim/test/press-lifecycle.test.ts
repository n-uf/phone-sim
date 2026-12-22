// @vitest-environment happy-dom
// The edges of a press's life: pens, fingers and other buttons pressed mid-swipe; a window blur ending the press at
// once; a sink that detaches inside its last call; the click guard keeping its place through `element.click()`,
// leaving other surfaces' clicks alone and taking its listeners off the window when no click comes; and scrollbar
// gutters on any edge.
import { afterEach, describe, expect, it } from "vitest";
import { attachMouseSwipe, type AttachMouseSwipeOptions, type MouseSwipeSink } from "../src/dom.js";
import { blurWindow, click, key, plainEvent, pointer, recordingSink, spyListeners, type SinkCall, type Win } from "./helpers/pointer.js";

const win = document.defaultView as unknown as Win;
const html = (): HTMLElement => document.documentElement;
const kinds = (calls: readonly SinkCall[]): string[] => calls.map((c) => (c.kind === "cancel" ? `cancel:${c.reason}` : c.kind));

afterEach(() => {
  document.body.innerHTML = "";
  html().removeAttribute("data-phone-sim-swiping");
});

function scene(options: Partial<AttachMouseSwipeOptions> = {}): { surface: HTMLElement; target: HTMLElement; calls: SinkCall[]; detach: () => void } {
  document.body.innerHTML = `<div id="surface"><span id="t">pane</span></div>`;
  const surface = document.getElementById("surface") as HTMLElement;
  const rec = recordingSink(() => 0);
  const detach = attachMouseSwipe(surface, { sink: rec.sink, ...options });
  return { surface, target: document.getElementById("t") as HTMLElement, calls: rec.calls, detach };
}

/** Did a counted (or `detail`) click at `t` reach `target`? */
function clickReaches(target: HTMLElement, t: number, detail = 1): boolean {
  let reached = false;
  const listener = (): void => {
    reached = true;
  };
  target.addEventListener("click", listener);
  click(target, detail, t);
  target.removeEventListener("click", listener);
  return reached;
}

describe("other pointers mid-swipe", () => {
  const others: ReadonlyArray<[string, Partial<Parameters<typeof pointer>[2]>]> = [
    ["a finger", { pointerType: "touch", pointerId: 7 }],
    ["a pen", { pointerType: "pen", pointerId: 8 }],
    ["the right mouse button", { pointerType: "mouse", pointerId: 1, button: 2, buttons: 3 }],
    ["the middle mouse button", { pointerType: "mouse", pointerId: 1, button: 1, buttons: 5 }],
    ["a mouse left press that is not the primary pointer", { pointerType: "mouse", pointerId: 2, isPrimary: false }],
  ];
  for (const [name, init] of others) {
    it(`${name} pressed mid-swipe neither cancels it nor disarms its click guard`, () => {
      const s = scene();
      pointer(s.target, "pointerdown", { x: 400, y: 300, t: 0 });
      pointer(s.target, "pointermove", { x: 370, y: 300, t: 16 });
      pointer(s.target, "pointerdown", { x: 200, y: 200, t: 24, ...init });
      expect(html().hasAttribute("data-phone-sim-swiping")).toBe(true);
      pointer(s.target, "pointermove", { x: 340, y: 300, t: 32 });
      pointer(s.target, "pointerup", { x: 340, y: 300, t: 48, buttons: 0 });
      expect(kinds(s.calls)).toEqual(["start", "move", "move", "end"]);
      // And after the release: the guard stays armed for the swipe's own click.
      pointer(s.target, "pointerdown", { x: 200, y: 200, t: 52, ...init });
      expect(clickReaches(s.target, 58)).toBe(false);
      s.detach();
    });
  }
});

describe("window blur", () => {
  it("ends a swipe at once: cancelled, no window listeners left, the swiping mark released", () => {
    const spy = spyListeners(win);
    try {
      const s = scene();
      pointer(s.target, "pointerdown", { x: 400, y: 300, t: 0 });
      pointer(s.target, "pointermove", { x: 360, y: 300, t: 16 });
      expect(spy.active().length).toBeGreaterThan(0);
      expect(html().hasAttribute("data-phone-sim-swiping")).toBe(true);
      blurWindow(win, 20);
      expect(kinds(s.calls)).toEqual(["start", "move", "cancel:blur"]);
      expect(spy.active()).toEqual([]);
      expect(html().hasAttribute("data-phone-sim-swiping")).toBe(false);
      // The release never came; the next press starts afresh.
      pointer(s.target, "pointerdown", { x: 400, y: 300, t: 1000 });
      pointer(s.target, "pointermove", { x: 360, y: 300, t: 1016 });
      pointer(s.target, "pointerup", { x: 360, y: 300, t: 1032, buttons: 0 });
      expect(kinds(s.calls)).toEqual(["start", "move", "cancel:blur", "start", "move", "end"]);
      s.detach();
      expect(spy.active()).toEqual([]);
    } finally {
      spy.restore();
    }
  });

  it("drops an undecided press with no listeners left", () => {
    const spy = spyListeners(win);
    try {
      const s = scene();
      pointer(s.target, "pointerdown", { x: 400, y: 300, t: 0 });
      expect(spy.active().length).toBeGreaterThan(0);
      blurWindow(win, 20);
      expect(spy.active()).toEqual([]);
      expect(s.calls).toEqual([]);
      s.detach();
    } finally {
      spy.restore();
    }
  });
});

describe("a sink that detaches in its own call", () => {
  /** A sink that records, and calls `detach` inside `on`. */
  const detaching = (on: keyof MouseSwipeSink): { sink: MouseSwipeSink; calls: string[]; bind(detach: () => void): void } => {
    const calls: string[] = [];
    let detach: () => void = () => {};
    const record = (kind: string) => (event: object) => {
      const reason = (event as { reason?: string }).reason;
      calls.push(reason === undefined ? kind : `${kind}:${reason}`);
      if (`on${kind[0]!.toUpperCase()}${kind.slice(1)}` === on) detach();
    };
    return {
      calls,
      sink: { onStart: record("start"), onMove: record("move"), onEnd: record("end"), onCancel: record("cancel") },
      bind: (d) => {
        detach = d;
      },
    };
  };

  const run = (on: keyof MouseSwipeSink, ending: (target: HTMLElement) => void): { calls: string[]; listeners: number; swiping: boolean } => {
    const spy = spyListeners(win);
    try {
      document.body.innerHTML = `<div id="surface"><span id="t">pane</span></div>`;
      const surface = document.getElementById("surface") as HTMLElement;
      const target = document.getElementById("t") as HTMLElement;
      const d = detaching(on);
      d.bind(attachMouseSwipe(surface, { sink: d.sink }));
      pointer(target, "pointerdown", { x: 400, y: 300, t: 0 });
      pointer(target, "pointermove", { x: 360, y: 300, t: 16 });
      ending(target);
      return { calls: d.calls, listeners: spy.active().length, swiping: html().hasAttribute("data-phone-sim-swiping") };
    } finally {
      spy.restore();
    }
  };

  it("in onEnd: only onEnd, never a teardown cancel", () => {
    const r = run("onEnd", (t) => pointer(t, "pointerup", { x: 360, y: 300, t: 32, buttons: 0 }));
    expect(r).toEqual({ calls: ["start", "move", "end"], listeners: 0, swiping: false });
  });

  it("in onCancel after a short drag, a blur, a lost button or a pointercancel: one cancel", () => {
    const endings: Array<[string, (t: HTMLElement) => void]> = [
      ["short-drag", (t) => pointer(t, "pointerup", { x: 390, y: 300, t: 32, buttons: 0 })],
      ["blur", () => blurWindow(win, 32)],
      ["buttons-lost", (t) => pointer(t, "pointermove", { x: 350, y: 300, t: 32, buttons: 0 })],
      ["pointercancel", (t) => pointer(t, "pointercancel", { x: 350, y: 300, t: 32 })],
    ];
    for (const [reason, ending] of endings) {
      const r = run("onCancel", (t) => {
        // The short drag: back near the start before letting go.
        if (reason === "short-drag") pointer(t, "pointermove", { x: 390, y: 300, t: 24 });
        ending(t);
      });
      const expected = reason === "short-drag" ? ["start", "move", "move", `cancel:${reason}`] : ["start", "move", `cancel:${reason}`];
      expect({ reason, ...r }).toEqual({ reason, calls: expected, listeners: 0, swiping: false });
    }
  });

  it("in onCancel after Escape: one cancel, and the press it spent goes quietly", () => {
    const r = run("onCancel", (t) => {
      key(t, "Escape", 24);
      pointer(t, "pointermove", { x: 300, y: 300, t: 32 });
      pointer(t, "pointerup", { x: 300, y: 300, t: 48, buttons: 0 });
    });
    expect(r).toEqual({ calls: ["start", "move", "cancel:escape"], listeners: 0, swiping: false });
  });

  it("in onStart: a single teardown cancel", () => {
    const r = run("onStart", (t) => pointer(t, "pointerup", { x: 360, y: 300, t: 32, buttons: 0 }));
    expect(r).toEqual({ calls: ["start", "cancel:teardown"], listeners: 0, swiping: false });
  });
});

describe("the click guard", () => {
  it("lets element.click() made during the release through, and still swallows the release's own click", () => {
    for (const during of ["pointerup", "mouseup"] as const) {
      document.body.innerHTML = `<div id="surface"><span id="t">pane</span><button id="other">other</button></div>`;
      const surface = document.getElementById("surface") as HTMLElement;
      const target = document.getElementById("t") as HTMLElement;
      const other = document.getElementById("other") as HTMLElement;
      const rec = recordingSink(() => 0);
      const detach = attachMouseSwipe(surface, { sink: rec.sink });
      let programmatic = 0;
      other.addEventListener("click", () => programmatic++);
      // A page whose release handler clicks something from script: a click with no count, at once.
      target.addEventListener(during, (event) => void click(other, 0, event.timeStamp), { once: true });
      pointer(target, "pointerdown", { x: 400, y: 300, t: 0 });
      pointer(target, "pointermove", { x: 360, y: 300, t: 16 });
      pointer(target, "pointerup", { x: 360, y: 300, t: 32, buttons: 0 });
      if (during === "mouseup") plainEvent(target, "mouseup", 33);
      expect({ during, programmatic }).toEqual({ during, programmatic: 1 });
      expect({ during, swallowed: !clickReaches(target, 40) }).toEqual({ during, swallowed: true });
      expect({ during, next: clickReaches(target, 60) }).toEqual({ during, next: true });
      detach();
    }
  });

  it("takes its listeners off the window soon after its window passes, if no click comes", async () => {
    const spy = spyListeners(win);
    try {
      const s = scene();
      pointer(s.target, "pointerdown", { x: 400, y: 300, t: 0 });
      pointer(s.target, "pointermove", { x: 360, y: 300, t: 16 });
      pointer(s.target, "pointerup", { x: 360, y: 300, t: 32, buttons: 0 });
      expect(spy.active().map((r) => r.type).sort()).toEqual(["click", "pointerdown"]);
      await new Promise((resolve) => setTimeout(resolve, 125));
      expect(spy.active()).toEqual([]);
      s.detach();
    } finally {
      spy.restore();
    }
  });

  it("swallows only a click on the swiped surface or an element holding it, not one on another surface", () => {
    const setup = () => {
      document.body.innerHTML = `<main id="common"><div id="a"><span id="ta">a</span></div><div id="b"><button id="tb">b</button></div></main>`;
      const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
      const recA = recordingSink(() => 0);
      const recB = recordingSink(() => 0);
      const detachA = attachMouseSwipe(el("a"), { sink: recA.sink });
      const detachB = attachMouseSwipe(el("b"), { sink: recB.sink });
      pointer(el("ta"), "pointerdown", { x: 400, y: 300, t: 0 });
      pointer(el("ta"), "pointermove", { x: 360, y: 300, t: 16 });
      pointer(el("ta"), "pointerup", { x: 360, y: 300, t: 32, buttons: 0 });
      expect(kinds(recA.calls)).toEqual(["start", "move", "end"]);
      return { el, done: () => (detachA(), detachB()) };
    };
    // A counted click on B passes, and A's own click is still swallowed after it.
    {
      const { el, done } = setup();
      expect(clickReaches(el("tb"), 36)).toBe(true);
      expect(clickReaches(el("ta"), 40)).toBe(false);
      done();
    }
    // Released outside A: the browser clicks the element holding both, which is swallowed.
    {
      const { el, done } = setup();
      expect(clickReaches(el("common"), 40)).toBe(false);
      expect(clickReaches(el("common"), 50)).toBe(true);
      done();
    }
  });
});

describe("scrollbar gutters on every edge", () => {
  /** A 200 × 300 box drawn at `scale`, with the given client box (layout px from its border box's top left). */
  function box(scale: number, client: { left: number; top: number; width: number; height: number }, border = 0): HTMLElement {
    document.body.innerHTML = `<div id="surface"><div id="t" style="overflow: scroll; border: ${border}px solid">list</div></div>`;
    const t = document.getElementById("t") as HTMLElement;
    const rect = { left: 300, top: 200, right: 300 + 200 * scale, bottom: 200 + 300 * scale, width: 200 * scale, height: 300 * scale, x: 300, y: 200 };
    t.getBoundingClientRect = () => ({ ...rect, toJSON: () => rect }) as DOMRect;
    const props = { offsetWidth: 200, offsetHeight: 300, clientLeft: client.left, clientTop: client.top, clientWidth: client.width, clientHeight: client.height, scrollWidth: client.width, scrollHeight: client.height };
    for (const [name, value] of Object.entries(props)) Object.defineProperty(t, name, { value, configurable: true });
    return t;
  }

  /** Whether a 40 px swipe pressed at layout point (`lx`, `ly`) of the box reaches the sink. */
  function swipes(scale: number, client: Parameters<typeof box>[1], lx: number, ly: number, border = 0): boolean {
    const t = box(scale, client, border);
    const surface = document.getElementById("surface") as HTMLElement;
    const rec = recordingSink(() => 0);
    const detach = attachMouseSwipe(surface, { axis: "y", sink: rec.sink, exclusions: { excludeAxisScrollers: false } });
    const x = 300 + lx * scale;
    const y = 200 + ly * scale;
    pointer(t, "pointerdown", { x, y, t: 0 });
    pointer(t, "pointermove", { x, y: y + 40, t: 16 });
    pointer(t, "pointerup", { x, y: y + 40, t: 32, buttons: 0 });
    detach();
    return rec.calls.length > 0;
  }

  it("both vertical edges (`scrollbar-gutter: stable both-edges`, or a scrollbar on the left), with borders, at any scale", () => {
    for (const scale of [1, 0.75, 0.5]) {
      // 3 px borders, 15 px gutters on the left and the right: the client box runs from 18 to 182.
      const client = { left: 18, top: 3, width: 164, height: 294 };
      expect([scale, swipes(scale, client, 10, 100, 3)]).toEqual([scale, false]);
      expect([scale, swipes(scale, client, 190, 100, 3)]).toEqual([scale, false]);
      expect([scale, swipes(scale, client, 100, 100, 3)]).toEqual([scale, true]);
      expect([scale, swipes(scale, client, 19, 100, 3)]).toEqual([scale, true]);
      expect([scale, swipes(scale, client, 181, 100, 3)]).toEqual([scale, true]);
      // The border itself is not a gutter.
      expect([scale, swipes(scale, client, 1, 100, 3)]).toEqual([scale, true]);
    }
  });

  it("both horizontal edges", () => {
    const client = { left: 0, top: 15, width: 200, height: 270 };
    expect(swipes(1, client, 100, 5)).toBe(false);
    expect(swipes(1, client, 100, 295)).toBe(false);
    expect(swipes(1, client, 100, 150)).toBe(true);
  });
});

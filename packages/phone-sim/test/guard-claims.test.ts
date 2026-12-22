// @vitest-environment happy-dom
// The click guard holds a claim per binding: a binding that lets go of its own claim (it detaches inside its `onEnd`)
// leaves the claims of the others armed, nested or on the same element, so the release's counted click on the dragged
// button is still swallowed. A claim past its limit is spent; the last claim let go of takes the listeners off the
// window. In shadow roots, open or closed, the click on the dragged button is swallowed and one on an unrelated
// element passes.
import { afterEach, describe, expect, it } from "vitest";
import { attachMouseSwipe, type MouseSwipeSink } from "../src/dom.js";
import { armClickSwallow, clearClickSwallow, pendingSwallow } from "../src/dom/swallow.js";
import { click, pointer, recordingSink, spyListeners, type Win } from "./helpers/pointer.js";

const win = document.defaultView as unknown as Win;

afterEach(() => {
  clearClickSwallow(win);
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("data-phone-sim-swiping");
});

/** Did a counted (or `detail`) click at `t` reach `target`? */
function clickReaches(target: Element, t: number, detail = 1): boolean {
  let reached = false;
  const listener = (): void => {
    reached = true;
  };
  target.addEventListener("click", listener);
  click(target, detail, t);
  target.removeEventListener("click", listener);
  return reached;
}

/** A left drag on `target` from (400, 300), 40 px to the left, released at t = 48. */
function drag(target: Element): void {
  pointer(target, "pointerdown", { x: 400, y: 300, t: 0 });
  pointer(target, "pointermove", { x: 370, y: 300, t: 16 });
  pointer(target, "pointermove", { x: 360, y: 300, t: 32 });
  pointer(target, "pointerup", { x: 360, y: 300, t: 48, buttons: 0 });
}

/** A sink that records into `calls` and runs `inEnd` inside its `onEnd`. */
const endingSink = (calls: string[], name: string, inEnd: () => void): MouseSwipeSink => ({
  onStart: () => calls.push(`${name}:start`),
  onEnd: () => {
    calls.push(`${name}:end`);
    inEnd();
  },
  onCancel: (e) => calls.push(`${name}:cancel:${e.reason}`),
});

describe("one claim per binding", () => {
  const layouts: ReadonlyArray<[string, string, string]> = [
    ["nested surfaces", `<div id="outer"><div id="inner"><button id="b">b</button></div></div>`, "inner"],
    ["two bindings on the same element", `<div id="outer"><button id="b">b</button></div>`, "outer"],
  ];
  for (const [name, markup, innerId] of layouts) {
    for (const which of ["inner", "outer"] as const) {
      it(`${name}: the ${which} binding detaching inside its onEnd leaves the other's claim armed; the click on the dragged button is swallowed`, () => {
        const spy = spyListeners(win);
        try {
          document.body.innerHTML = markup;
          const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
          const calls: string[] = [];
          let detachOuter: () => void = () => {};
          let detachInner: () => void = () => {};
          detachOuter = attachMouseSwipe(el("outer"), { sink: endingSink(calls, "outer", () => which === "outer" && detachOuter()) });
          detachInner = attachMouseSwipe(el(innerId), { sink: endingSink(calls, "inner", () => which === "inner" && detachInner()) });
          drag(el("b"));
          expect(calls).toEqual(["outer:start", "inner:start", "outer:end", "inner:end"]);
          expect(pendingSwallow(win)).toBeDefined();
          // A click from script passes and keeps the guard armed; the release's counted click is swallowed.
          expect(clickReaches(el("b"), 52, 0)).toBe(true);
          expect(clickReaches(el("b"), 58)).toBe(false);
          expect(clickReaches(el("b"), 70)).toBe(true);
          expect(pendingSwallow(win)).toBeUndefined();
          detachOuter();
          detachInner();
          expect(spy.active()).toEqual([]);
        } finally {
          spy.restore();
        }
      });
    }
  }

  it("both bindings detaching inside their onEnd let go of the guard and its listeners", () => {
    const spy = spyListeners(win);
    try {
      document.body.innerHTML = `<div id="outer"><div id="inner"><button id="b">b</button></div></div>`;
      const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
      const calls: string[] = [];
      let detachOuter: () => void = () => {};
      let detachInner: () => void = () => {};
      detachOuter = attachMouseSwipe(el("outer"), { sink: endingSink(calls, "outer", () => detachOuter()) });
      detachInner = attachMouseSwipe(el("inner"), { sink: endingSink(calls, "inner", () => detachInner()) });
      drag(el("b"));
      expect(pendingSwallow(win)).toBeUndefined();
      expect(spy.active()).toEqual([]);
    } finally {
      spy.restore();
    }
  });
});

describe("clearClickSwallow", () => {
  it("with a claim lets go of that claim only; the last one takes the listeners off", () => {
    const spy = spyListeners(win);
    try {
      document.body.innerHTML = `<div id="a"></div><div id="b"></div>`;
      const a = document.getElementById("a") as HTMLElement;
      const b = document.getElementById("b") as HTMLElement;
      const claimA = armClickSwallow(win, 100, a);
      const claimB = armClickSwallow(win, 100, b);
      const guard = pendingSwallow(win);
      clearClickSwallow(win, claimA);
      expect(pendingSwallow(win)).toBe(guard);
      // A's claim is gone: a click on A passes; B's is kept.
      expect(clickReaches(a, 50)).toBe(true);
      clearClickSwallow(win, claimA);
      expect(pendingSwallow(win)).toBe(guard);
      expect(spy.active().map((r) => r.type).sort()).toEqual(["click", "pointerdown"]);
      clearClickSwallow(win, claimB);
      expect(pendingSwallow(win)).toBeUndefined();
      expect(spy.active()).toEqual([]);
    } finally {
      spy.restore();
    }
  });

  it("the guard's limit follows the claims left", () => {
    document.body.innerHTML = `<div id="a"></div><div id="b"></div>`;
    const a = document.getElementById("a") as HTMLElement;
    const b = document.getElementById("b") as HTMLElement;
    const late = armClickSwallow(win, 200, a);
    armClickSwallow(win, 50, b);
    clearClickSwallow(win, late);
    // B's claim ended at 50: a click on B at 100 is the user's own, and the guard goes.
    expect(clickReaches(b, 100)).toBe(true);
    expect(pendingSwallow(win)).toBeUndefined();
  });

  it("a spent claim is pruned at a click while a live one still swallows", () => {
    document.body.innerHTML = `<div id="a"></div><div id="b"></div>`;
    const a = document.getElementById("a") as HTMLElement;
    const b = document.getElementById("b") as HTMLElement;
    armClickSwallow(win, 50, a);
    armClickSwallow(win, 200, b);
    expect(clickReaches(a, 100)).toBe(true);
    expect(pendingSwallow(win)).toBeDefined();
    expect(clickReaches(b, 120)).toBe(false);
    expect(pendingSwallow(win)).toBeUndefined();
  });

  it("without a claim clears the whole guard", () => {
    document.body.innerHTML = `<div id="a"></div>`;
    const a = document.getElementById("a") as HTMLElement;
    armClickSwallow(win, 100, a);
    armClickSwallow(win, 100, a);
    clearClickSwallow(win);
    expect(pendingSwallow(win)).toBeUndefined();
    expect(clickReaches(a, 50)).toBe(true);
  });

  it("a non-primary left mouse press leaves the guard armed; a primary one clears it", () => {
    document.body.innerHTML = `<div id="a"></div>`;
    const a = document.getElementById("a") as HTMLElement;
    armClickSwallow(win, 100, a);
    pointer(a, "pointerdown", { x: 1, y: 1, t: 10, pointerId: 2, isPrimary: false });
    expect(pendingSwallow(win)).toBeDefined();
    pointer(a, "pointerdown", { x: 1, y: 1, t: 20 });
    expect(pendingSwallow(win)).toBeUndefined();
  });
});

describe("surfaces in shadow roots", () => {
  for (const mode of ["open", "closed"] as const) {
    it(`${mode} root: the click on the dragged button is swallowed; one on an unrelated element passes`, () => {
      document.body.innerHTML = `<div id="host"></div><button id="outside">outside</button>`;
      const host = document.getElementById("host") as HTMLElement;
      const shadow = host.attachShadow({ mode });
      shadow.innerHTML = `<div id="surface"><button id="b">b</button></div><button id="sibling">sibling</button>`;
      const surface = shadow.getElementById("surface") as HTMLElement;
      const button = shadow.getElementById("b") as HTMLElement;
      const rec = recordingSink(() => 0);
      const detach = attachMouseSwipe(surface, { sink: rec.sink });
      drag(button);
      expect(rec.calls.map((c) => c.kind)).toEqual(["start", "move", "move", "end"]);
      // Unrelated counted clicks pass and keep the guard armed.
      expect(clickReaches(document.getElementById("outside") as HTMLElement, 50)).toBe(true);
      if (mode === "open") expect(clickReaches(shadow.getElementById("sibling") as HTMLElement, 52)).toBe(true);
      expect(clickReaches(button, 56)).toBe(false);
      expect(clickReaches(button, 70)).toBe(true);
      detach();
    });
  }

  it("released outside the host: the click on an element holding the host is swallowed", () => {
    document.body.innerHTML = `<main id="common"><div id="host"></div></main>`;
    const host = document.getElementById("host") as HTMLElement;
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<div id="surface"><button id="b">b</button></div>`;
    const rec = recordingSink(() => 0);
    const detach = attachMouseSwipe(shadow.getElementById("surface") as HTMLElement, { sink: rec.sink });
    drag(shadow.getElementById("b") as HTMLElement);
    expect(clickReaches(document.getElementById("common") as HTMLElement, 56)).toBe(false);
    detach();
  });
});

// @vitest-environment happy-dom
// The host a swipe's click lands on is settled from the swipe's own release, and the guard is armed after the sink
// hears the swipe end: a counted click elsewhere made inside `onEnd` or a short drag's `onCancel`, or while a page
// listener stops the release, passes and keeps the guard armed for the dragged submit button's own click, so the form
// is not submitted. A click made by script never takes a real release's click, whichever binding makes it; a pressed
// element holding the pointer gets the click whatever is under the release. The release's place is hit-tested
// whatever box the outer host draws. Another pointer's release while the swipe's is stopped changes nothing: the
// click on the host is still swallowed. A sink whose last call throws still leaves the guard armed (unless it
// detached first: then nothing is left behind); the page laid out again inside that call does not move the host the
// click lands on; a click made by script after the swipe's window never spends a real release's claim; a shadow host,
// or an element around it, holding the pointer gets the click; a new press made by script inside `onEnd` or `onCancel`
// does not keep a real release from guarding its own click (while a synthetic release still yields to it); a script
// click or script press never clears a real release's claim even when mixed with a script-made claim; a first
// binding laying the page out again and detaching inside `onEnd` leaves a surviving binding's release snapshot intact,
// also when one release event made by script is dispatched again; a press made by script never interrupts a real one;
// a browser click leaves a script drag's claim for that drag's own click, also when the script's claim waits at the
// window and the browser's in a shadow root; pointer events made by script never move, end or drop a real press whose
// pointer id they share, nor count as captured; form controls named like the form's own members, or a release that
// cannot be read for one binding, stop no binding from attaching, ending or detaching; a release that cannot be read is
// not read again after a sink laid the page out; and a form's blur, scrolling and scrollbar gutters are told whatever its
// controls are named.
import { afterEach, describe, expect, it } from "vitest";
import { attachMouseSwipe, type MouseSwipeSink } from "../src/dom.js";
import { isPressExcluded } from "../src/dom/exclusions.js";
import { clearClickSwallow, pendingSwallow, prepareSwallow } from "../src/dom/swallow.js";
import { blurWindow, click, mouseDown, pointer, retargetedClick, spyListeners, type Win } from "./helpers/pointer.js";

const win = document.defaultView as unknown as Win;

/** Undone after each test, whether it passed or not. */
const cleanups: Array<() => void> = [];

afterEach(() => {
  for (const undo of cleanups.splice(0).reverse()) undo();
  clearClickSwallow(win);
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("data-phone-sim-swiping");
});

/** Attaches a swipe to `surface` until the test ends. */
function swipeOn(surface: HTMLElement, sink: MouseSwipeSink): void {
  cleanups.push(attachMouseSwipe(surface, { sink }));
}

/** Stops every `pointerup` at `target` (capturing, or not) until the test ends. */
function stopReleasesAt(target: EventTarget, capture: boolean): void {
  const stop = (event: Event): void => event.stopPropagation();
  target.addEventListener("pointerup", stop, { capture });
  cleanups.push(() => target.removeEventListener("pointerup", stop, { capture }));
}

/** Did a counted click at `t` (made by script, or `trusted`: from the browser) reach `target`? */
function clickReaches(target: Element, t: number, trusted = false): boolean {
  let reached = false;
  const listener = (): void => {
    reached = true;
  };
  target.addEventListener("click", listener);
  click(target, 1, t, trusted);
  target.removeEventListener("click", listener);
  return reached;
}

interface Scene {
  readonly host: HTMLElement;
  readonly outerRoot: ShadowRoot;
  readonly innerRoot: ShadowRoot;
  readonly innerHost: HTMLElement;
  readonly surface: HTMLElement;
  readonly submit: HTMLButtonElement;
  readonly outerSibling: HTMLElement;
  readonly innerSibling: HTMLElement;
  readonly submits: () => number;
}

/** document > host (closed root) > [inner host (open root) > [surface > form > submit button, sibling], sibling]. */
function scene(): Scene {
  document.body.innerHTML = `<div id="host"></div>`;
  const host = document.getElementById("host") as HTMLElement;
  const outerRoot = host.attachShadow({ mode: "closed" });
  outerRoot.innerHTML = `<div id="inner-host"></div><button id="outer-sibling" type="button">outer sibling</button>`;
  const innerHost = outerRoot.getElementById("inner-host") as HTMLElement;
  const innerRoot = innerHost.attachShadow({ mode: "open" });
  innerRoot.innerHTML = `<div id="surface"><form id="form"><button id="submit" type="submit">submit</button></form></div><button id="inner-sibling" type="button">inner sibling</button>`;
  let submits = 0;
  (innerRoot.getElementById("form") as HTMLFormElement).addEventListener("submit", (event) => {
    event.preventDefault();
    submits += 1;
  });
  return {
    host,
    outerRoot,
    innerRoot,
    innerHost,
    surface: innerRoot.getElementById("surface") as HTMLElement,
    submit: innerRoot.getElementById("submit") as HTMLButtonElement,
    outerSibling: outerRoot.getElementById("outer-sibling") as HTMLElement,
    innerSibling: innerRoot.getElementById("inner-sibling") as HTMLElement,
    submits: () => submits,
  };
}

/** A left drag from the submit button, `dx` px to the left, released on `upOn` at t = 48 (`trusted`: by the browser). */
function drag(s: Scene, dx: number, upOn: Element = s.submit, trusted = false): void {
  pointer(s.submit, "pointerdown", { x: 400, y: 300, t: 0, trusted });
  pointer(s.submit, "pointermove", { x: 400 - dx / 2, y: 300, t: 16, trusted });
  pointer(s.submit, "pointermove", { x: 400 - dx, y: 300, t: 32, trusted });
  pointer(upOn, "pointerup", { x: 400 - dx, y: 300, t: 48, buttons: 0, trusted });
}

/** A whole left drag made by script, sharing the real mouse's pointer id: 60 px left from `on`, released on `upOn` at t = 56. */
function scriptDrag(on: Element, upOn: Element): void {
  pointer(on, "pointerdown", { x: 300, y: 300, t: 50 });
  pointer(on, "pointermove", { x: 270, y: 300, t: 52 });
  pointer(on, "pointermove", { x: 240, y: 300, t: 54 });
  pointer(upOn, "pointerup", { x: 240, y: 300, t: 56, buttons: 0 });
}

/** `run`, the first time only: a script drag made inside `onEnd` ends there too. */
const once = (run: () => void): (() => void) => {
  let ran = false;
  return () => {
    if (ran) return;
    ran = true;
    run();
  };
};

type Rect = { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
/** The outer host's box, holding every release of {@link drag}. */
const FULL_BOX: Rect = { left: 0, top: 0, right: 800, bottom: 600 };
/** No box: the outer host is drawn as `display: contents`. */
const NO_BOX: Rect = { left: 0, top: 0, right: 0, bottom: 0 };
/** A box smaller than what the outer host holds, which overflows it: no release of {@link drag} is inside it. */
const SMALL_BOX: Rect = { left: 0, top: 0, right: 120, bottom: 24 };

/** Lays the outer host out at `box` and hit-tests both roots with `hits`, as a browser's page would. */
function laidOut(s: Scene, hits: { outer: Element | null; inner: Element | null }, box: Rect = FULL_BOX): void {
  const rect = { ...box, width: box.right - box.left, height: box.bottom - box.top, x: box.left, y: box.top };
  s.host.getBoundingClientRect = () => ({ ...rect, toJSON: () => rect }) as DOMRect;
  Object.defineProperty(s.outerRoot, "elementFromPoint", { value: () => hits.outer });
  Object.defineProperty(s.innerRoot, "elementFromPoint", { value: () => hits.inner });
}

/** The release's own click on the submit button: swallowed, the form not submitted; the next click submits. */
function expectSubmitSwallowed(s: Scene): void {
  expect(pendingSwallow(win)).toBeDefined();
  expect(clickReaches(s.submit, 56)).toBe(false);
  expect(s.submits()).toBe(0);
  expect(pendingSwallow(win)).toBeUndefined();
  expect(clickReaches(s.submit, 70)).toBe(true);
  expect(s.submits()).toBe(1);
}

// happy-dom does not retarget an event's target across shadow roots, so a click on a sibling in the closed root is
// also made on the outer host itself: what the page sees of it in a browser.
type Clicked = "outer sibling" | "inner sibling" | "outer host";
const CLICKED: readonly Clicked[] = ["outer sibling", "inner sibling", "outer host"];
const clicked = (s: Scene, which: Clicked): HTMLElement => (which === "outer sibling" ? s.outerSibling : which === "inner sibling" ? s.innerSibling : s.host);

describe("a counted click elsewhere made while the sink hears the swipe end", () => {
  for (const which of CLICKED) {
    it(`inside onEnd, on the ${which}: it passes; the submit button's click is swallowed`, () => {
      const s = scene();
      const reached: boolean[] = [];
      swipeOn(s.surface, { onEnd: () => reached.push(clickReaches(clicked(s, which), 50)) });
      drag(s, 40);
      expect(reached).toEqual([true]);
      expectSubmitSwallowed(s);
    });

    it(`inside a short drag's onCancel, on the ${which}: it passes; the submit button's click is swallowed`, () => {
      const s = scene();
      const reached: boolean[] = [];
      swipeOn(s.surface, {
        onCancel: (event) => {
          if (event.reason === "short-drag") reached.push(clickReaches(clicked(s, which), 50));
        },
      });
      drag(s, 10);
      expect(reached).toEqual([true]);
      expectSubmitSwallowed(s);
    });
  }
});

describe("a release stopped by a page listener", () => {
  for (const [name, at] of [
    ["the document, capturing", (s: Scene): EventTarget => s.host.ownerDocument],
    ["the outer host, capturing", (s: Scene): EventTarget => s.host],
  ] as const) {
    it(`stopped at ${name}: counted clicks on either sibling or the outer host after it pass; the submit button's click is swallowed`, () => {
      const s = scene();
      stopReleasesAt(at(s), true);
      swipeOn(s.surface, {});
      drag(s, 40);
      expect(CLICKED.map((which, i) => clickReaches(clicked(s, which), 50 + i))).toEqual([true, true, true]);
      expectSubmitSwallowed(s);
    });
  }
});

describe("another pointer's release while the swipe's is stopped", () => {
  for (const [name, init] of [
    ["a pen", { pointerType: "pen", pointerId: 2 }],
    ["a finger", { pointerType: "touch", pointerId: 3 }],
    ["a second mouse", { pointerType: "mouse", pointerId: 4, isPrimary: false }],
  ] as const) {
    it(`released on the outer sibling, which stops it; ${name} let go on the surface: the click on the host is swallowed`, () => {
      const s = scene();
      stopReleasesAt(s.outerSibling, false);
      swipeOn(s.surface, {});
      drag(s, 40, s.outerSibling);
      pointer(s.submit, "pointerup", { x: 10, y: 10, t: 50, buttons: 0, ...init });
      expect(clickReaches(s.host, 56)).toBe(false);
      expect(pendingSwallow(win)).toBeUndefined();
    });
  }
});

describe("the release's place, where the page can be hit-tested", () => {
  it("on the outer sibling, the release stopped before any root, a pen let go on the surface: the click on the host is swallowed", () => {
    const s = scene();
    laidOut(s, { outer: s.outerSibling, inner: null });
    stopReleasesAt(document, true);
    swipeOn(s.surface, {});
    drag(s, 40, s.outerSibling);
    pointer(s.submit, "pointerup", { x: 10, y: 10, t: 50, buttons: 0, pointerType: "pen", pointerId: 2 });
    expect(clickReaches(s.host, 56)).toBe(false);
  });

  it("on the inner sibling, the release stopped before any root: the click on the inner host is swallowed", () => {
    const s = scene();
    laidOut(s, { outer: s.innerHost, inner: s.innerSibling });
    stopReleasesAt(document, true);
    swipeOn(s.surface, {});
    drag(s, 40, s.innerSibling);
    // The browser's click lands on the inner host: the outer host at the window, the inner host in the outer root.
    expect(clickReaches(s.innerHost, 56)).toBe(false);
  });

  it("on the surface, a click on the outer host made inside onEnd: it passes; the submit button's click is swallowed", () => {
    const s = scene();
    laidOut(s, { outer: s.innerHost, inner: s.submit });
    const reached: boolean[] = [];
    swipeOn(s.surface, { onEnd: () => reached.push(clickReaches(s.host, 50)) });
    drag(s, 40);
    expect(reached).toEqual([true]);
    expectSubmitSwallowed(s);
  });

  it("on the host's own box, outside both roots' elements: the click on the host is swallowed", () => {
    const s = scene();
    laidOut(s, { outer: null, inner: null });
    stopReleasesAt(document, true);
    swipeOn(s.surface, {});
    drag(s, 40, s.host);
    expect(clickReaches(s.host, 56)).toBe(false);
  });

  it("the hit test finds nothing of the outer host there, and it draws no box: no host is guessed, the click on the host passes", () => {
    for (const outer of [null, document.body]) {
      const s = scene();
      laidOut(s, { outer, inner: null }, NO_BOX);
      stopReleasesAt(document, true);
      swipeOn(s.surface, {});
      drag(s, 40, s.host);
      expect(clickReaches(s.host, 56)).toBe(true);
      for (const undo of cleanups.splice(0).reverse()) undo();
      clearClickSwallow(win);
    }
  });
});

// happy-dom does not retarget an event's target across shadow roots: a click on the outer host stands for what the
// window sees of a click anywhere in the closed root, and one on the inner host for what the closed root sees of a
// click in the open one.
describe("a counted click made by script while a release from the browser ends a swipe", () => {
  it("dragged onto the outer sibling, a click on the outer host made inside onEnd: it passes; the browser's click on the host is swallowed", () => {
    const s = scene();
    laidOut(s, { outer: s.outerSibling, inner: null });
    const reached: boolean[] = [];
    swipeOn(s.surface, { onEnd: () => reached.push(clickReaches(s.host, 50)) });
    drag(s, 40, s.outerSibling, true);
    expect(reached).toEqual([true]);
    expect(pendingSwallow(win)).toBeDefined();
    expect(clickReaches(s.host, 56, true)).toBe(false);
    expect(pendingSwallow(win)).toBeUndefined();
  });

  it("dragged onto the outer sibling, a click on the outer host made at the mouseup: it passes and keeps the guard for the browser's click", () => {
    const s = scene();
    laidOut(s, { outer: s.outerSibling, inner: null });
    swipeOn(s.surface, {});
    drag(s, 40, s.outerSibling, true);
    expect(clickReaches(s.host, 50)).toBe(true);
    expect(pendingSwallow(win)).toBeDefined();
    expect(clickReaches(s.host, 56, true)).toBe(false);
    expect(pendingSwallow(win)).toBeUndefined();
  });

  it("after a release made by script, the same click on the outer host is taken for the swipe's own", () => {
    const s = scene();
    laidOut(s, { outer: s.outerSibling, inner: null });
    swipeOn(s.surface, {});
    drag(s, 40, s.outerSibling);
    expect(clickReaches(s.host, 50)).toBe(false);
    expect(pendingSwallow(win)).toBeUndefined();
  });

  for (const [name, on] of [
    ["the surface itself", (s: Scene): HTMLElement => s.surface],
    ["the form under the surface", (s: Scene): HTMLElement => s.innerRoot.getElementById("form") as HTMLElement],
  ] as const) {
    it(`a second binding on ${name} makes it inside its onEnd: it passes; the browser's click on the host is swallowed`, () => {
      const s = scene();
      laidOut(s, { outer: s.outerSibling, inner: null });
      const reached: boolean[] = [];
      swipeOn(s.surface, {});
      swipeOn(on(s), { onEnd: () => reached.push(clickReaches(s.host, 50)) });
      drag(s, 40, s.outerSibling, true);
      expect(reached).toEqual([true]);
      expect(pendingSwallow(win)).toBeDefined();
      expect(clickReaches(s.host, 56, true)).toBe(false);
      expect(pendingSwallow(win)).toBeUndefined();
    });
  }
});

describe("the submit button holding the pointer by capture, released over the outer sibling", () => {
  /** The browser sends the release to the button holding the pointer, whatever is under it. */
  function captured(s: Scene): void {
    laidOut(s, { outer: s.outerSibling, inner: null });
    Object.defineProperty(s.submit, "hasPointerCapture", { value: (id: number) => id === 1 });
  }

  it("a click on the outer host inside onEnd and at the mouseup passes; the button's own click is swallowed, the form not submitted", () => {
    const s = scene();
    captured(s);
    const reached: boolean[] = [];
    swipeOn(s.surface, { onEnd: () => reached.push(clickReaches(s.host, 50)) });
    drag(s, 40, s.submit, true);
    expect(reached).toEqual([true]);
    expect(clickReaches(s.host, 52)).toBe(true);
    expect(pendingSwallow(win)).toBeDefined();
    expect(clickReaches(s.submit, 56, true)).toBe(false);
    expect(s.submits()).toBe(0);
    expect(pendingSwallow(win)).toBeUndefined();
  });
});

// A browser captures its own pointer events only: one made by script goes where it is sent, while the real pointer whose
// id it shares may still be held.
describe("a release made by script sharing the id of a pointer held by capture", () => {
  const HOLDERS = [
    ["the submit button", (s: Scene): HTMLElement => s.submit],
    ["the outer host", (s: Scene): HTMLElement => s.host],
  ] as const;
  const hold = (element: HTMLElement): void => void Object.defineProperty(element, "hasPointerCapture", { value: (id: number) => id === 1 });

  for (const [name, holder] of HOLDERS) {
    it(`${name} holding it, released on the outer sibling: not taken for a captured one, its click on the outer host is swallowed; the browser's own release is captured`, () => {
      const s = scene();
      laidOut(s, { outer: s.outerSibling, inner: null });
      hold(holder(s));
      const plans: Array<{ readonly onHost: boolean; readonly captured: boolean }> = [];
      const read = (event: PointerEvent): void => {
        const plan = prepareSwallow(s.surface, [s.submit, s.surface], event);
        plans.push({ onHost: plan.known === s.host, captured: plan.captured });
      };
      win.addEventListener("pointerup", read, { capture: true });
      cleanups.push(() => win.removeEventListener("pointerup", read, { capture: true }));
      swipeOn(s.surface, {});
      drag(s, 40, s.outerSibling);
      expect(clickReaches(s.host, 56)).toBe(false);
      expect(pendingSwallow(win)).toBeUndefined();
      pointer(holder(s), "pointerup", { x: 360, y: 300, t: 60, buttons: 0, trusted: true });
      expect(plans).toEqual([
        { onHost: true, captured: false },
        { onHost: holder(s) === s.host, captured: true },
      ]);
    });
  }

  it("the outer host holding it, released on the submit button: a click on the outer host passes, the button's click is swallowed", () => {
    const s = scene();
    laidOut(s, { outer: s.innerHost, inner: s.submit });
    hold(s.host);
    swipeOn(s.surface, {});
    drag(s, 40);
    expect(clickReaches(s.host, 52)).toBe(true);
    expectSubmitSwallowed(s);
  });

  it("the submit button holding it, a script drag onto the outer sibling inside onEnd: the script's click on the outer host and the browser's on the button are swallowed", () => {
    const s = scene();
    hold(s.submit);
    laidOut(s, { outer: s.outerSibling, inner: null });
    const reached: boolean[] = [];
    swipeOn(s.surface, {
      onEnd: once(() => {
        scriptDrag(s.submit, s.outerSibling);
        reached.push(clickReaches(s.host, 57));
      }),
    });
    drag(s, 100, s.submit, true);
    expect(reached).toEqual([false]);
    expect(pendingSwallow(win)).toBeDefined();
    expect(clickReaches(s.submit, 60, true)).toBe(false);
    expect(s.submits()).toBe(0);
    expect(pendingSwallow(win)).toBeUndefined();
  });
});

describe("an outer host that draws no box, or a box its content overflows", () => {
  for (const [name, box] of [
    ["drawn as display: contents", NO_BOX],
    ["overflowed by its content", SMALL_BOX],
  ] as const) {
    it(`${name}, dragged on the submit button, the inner host stopping the release: a click on the inner host at the mouseup passes; the button's click is swallowed, twice over`, () => {
      const s = scene();
      laidOut(s, { outer: s.innerHost, inner: s.submit }, box);
      stopReleasesAt(s.innerHost, true);
      swipeOn(s.surface, {});
      for (let round = 0; round < 2; round += 1) {
        const t = round * 1000;
        pointer(s.submit, "pointerdown", { x: 400, y: 300, t });
        pointer(s.submit, "pointermove", { x: 380, y: 300, t: t + 16 });
        pointer(s.submit, "pointermove", { x: 360, y: 300, t: t + 32 });
        pointer(s.submit, "pointerup", { x: 360, y: 300, t: t + 48, buttons: 0 });
        expect(clickReaches(s.innerHost, t + 50)).toBe(true);
        expect(pendingSwallow(win)).toBeDefined();
        expect(clickReaches(s.submit, t + 56)).toBe(false);
        expect(s.submits()).toBe(0);
        expect(pendingSwallow(win)).toBeUndefined();
      }
    });

    it(`${name}, dragged onto the outer sibling, the document stopping the release: the click on the host is swallowed`, () => {
      const s = scene();
      laidOut(s, { outer: s.outerSibling, inner: null }, box);
      stopReleasesAt(document, true);
      swipeOn(s.surface, {});
      drag(s, 40, s.outerSibling);
      expect(clickReaches(s.host, 56)).toBe(false);
    });
  }
});

// happy-dom passes an error thrown in a listener on to `dispatchEvent`'s caller; a browser reports it instead.
describe("a sink whose last call throws", () => {
  /** A sink that runs `last` (and throws `error`) in `onEnd`, or in a short drag's `onCancel`. */
  const throwingIn = (which: "end" | "cancel", error: Error, last: () => void = () => {}): MouseSwipeSink =>
    which === "end"
      ? {
          onEnd: () => {
            last();
            throw error;
          },
        }
      : {
          onCancel: (e) => {
            if (e.reason !== "short-drag") return;
            last();
            throw error;
          },
        };

  for (const [name, which, dx] of [
    ["onEnd", "end", 40],
    ["a short drag's onCancel", "cancel", 10],
  ] as const) {
    it(`in ${name}: the error goes on and the submit button's click is still swallowed`, () => {
      const s = scene();
      const error = new Error("the sink's own error");
      swipeOn(s.surface, throwingIn(which, error));
      expect(() => drag(s, dx, s.submit, true)).toThrow(error);
      expect(pendingSwallow(win)).toBeDefined();
      expect(clickReaches(s.submit, 56, true)).toBe(false);
      expect(s.submits()).toBe(0);
      expect(pendingSwallow(win)).toBeUndefined();
    });

    it(`in ${name}, after detaching: the error goes on and nothing is left behind`, () => {
      const s = scene();
      const spy = spyListeners(win);
      cleanups.push(() => spy.restore());
      const error = new Error("the sink's own error");
      const detach: () => void = attachMouseSwipe(s.surface, { sink: throwingIn(which, error, () => detach()) });
      expect(() => drag(s, dx, s.submit, true)).toThrow(error);
      expect(pendingSwallow(win)).toBeUndefined();
      expect(spy.active()).toEqual([]);
      expect(clickReaches(s.submit, 56, true)).toBe(true);
    });
  }
});

describe("the page laid out again inside onEnd, the release stopped before any root", () => {
  it("dragged onto the outer sibling, the inner host then moved under the release: the click on the host is swallowed", () => {
    const s = scene();
    const hits: { outer: Element | null; inner: Element | null } = { outer: s.outerSibling, inner: null };
    laidOut(s, hits);
    stopReleasesAt(document, true);
    swipeOn(s.surface, {
      onEnd: () => {
        // What the page's hit test finds there once the inner host is moved over the release.
        hits.outer = s.innerHost;
        hits.inner = s.submit;
      },
    });
    drag(s, 40, s.outerSibling, true);
    expect(clickReaches(s.host, 56, true)).toBe(false);
    expect(pendingSwallow(win)).toBeUndefined();
  });

  it("the same in a short drag's onCancel: the click on the host is swallowed", () => {
    const s = scene();
    const hits: { outer: Element | null; inner: Element | null } = { outer: s.outerSibling, inner: null };
    laidOut(s, hits);
    stopReleasesAt(document, true);
    swipeOn(s.surface, {
      onCancel: () => {
        hits.outer = s.innerHost;
        hits.inner = s.submit;
      },
    });
    drag(s, 10, s.outerSibling, true);
    expect(clickReaches(s.host, 56, true)).toBe(false);
  });
});

describe("a click made by script after the swipe's window, while a second binding hears the end", () => {
  /** Busy past the first binding's window, then a click made by script on the inner sibling, then detaching. */
  for (const [where, on] of [
    ["on the form under the surface", (s: Scene): HTMLElement => s.innerRoot.getElementById("form") as HTMLElement],
    ["on the surface itself", (s: Scene): HTMLElement => s.surface],
  ] as const) {
    for (const [name, dx] of [
      ["its onEnd", 40],
      ["its onCancel after a short drag", 10],
    ] as const) {
      for (const detail of [1, 0]) {
        it(`${where}, in ${name}, ${detail === 1 ? "a counted" : "an uncounted"} click: the first binding's claim stays; the browser's click is swallowed`, () => {
          const s = scene();
          const reached: boolean[] = [];
          swipeOn(s.surface, {});
          let detachSecond = (): void => {};
          const late = (): void => {
            const listener = (): void => {
              reached.push(true);
            };
            s.innerSibling.addEventListener("click", listener);
            click(s.innerSibling, detail, 200);
            s.innerSibling.removeEventListener("click", listener);
            detachSecond();
          };
          detachSecond = attachMouseSwipe(on(s), { sink: { onEnd: late, onCancel: (e) => (e.reason === "short-drag" ? late() : undefined) } });
          cleanups.push(() => detachSecond());
          drag(s, dx, s.submit, true);
          expect(reached).toEqual([true]);
          expect(pendingSwallow(win)).toBeDefined();
          expect(clickReaches(s.submit, 56, true)).toBe(false);
          expect(s.submits()).toBe(0);
          expect(pendingSwallow(win)).toBeUndefined();
        });
      }
    }
  }

  it("a click made by script after the window, on a claim from a release made by script: it spends the claim", () => {
    const s = scene();
    swipeOn(s.surface, {});
    drag(s, 40);
    expect(clickReaches(s.innerSibling, 200)).toBe(true);
    expect(pendingSwallow(win)).toBeUndefined();
  });
});

describe("a shadow host or an element around it holding the pointer by capture, released over the submit button", () => {
  /** The browser sends the release, and the click, to the element holding the pointer. */
  for (const [name, holder] of [
    ["the inner host", (s: Scene): HTMLElement => s.innerHost],
    ["the outer host", (s: Scene): HTMLElement => s.host],
    ["a wrapper around the outer host", (s: Scene): HTMLElement => {
      const wrapper = document.createElement("div");
      s.host.before(wrapper);
      wrapper.append(s.host);
      return wrapper;
    }],
  ] as const) {
    it(`${name}: the click on it is swallowed, the form not submitted`, () => {
      const s = scene();
      const held = holder(s);
      laidOut(s, { outer: s.innerHost, inner: s.submit });
      Object.defineProperty(held, "hasPointerCapture", { value: (id: number) => id === 1 });
      swipeOn(s.surface, {});
      drag(s, 40, held, true);
      expect(pendingSwallow(win)).toBeDefined();
      expect(clickReaches(held, 56, true)).toBe(false);
      expect(s.submits()).toBe(0);
      expect(pendingSwallow(win)).toBeUndefined();
    });
  }
});

describe("a new press made by script inside onEnd or onCancel", () => {
  it("after a release made by script: the guard from the swipe before it is never armed over it, and the new press's own click counts", () => {
    const s = scene();
    swipeOn(s.surface, { onEnd: () => void pointer(s.submit, "pointerdown", { x: 360, y: 300, t: 50 }) });
    drag(s, 40);
    expect(pendingSwallow(win)).toBeUndefined();
    pointer(s.submit, "pointerup", { x: 360, y: 300, t: 60, buttons: 0 });
    expect(clickReaches(s.submit, 62)).toBe(true);
    expect(s.submits()).toBe(1);
  });

  for (const [name, dx, makeSink] of [
    ["onEnd (100 px drag)", 100, (s: Scene): MouseSwipeSink => ({ onEnd: () => void pointer(s.submit, "pointerdown", { x: 300, y: 300, t: 50 }) })],
    [
      "a short drag's onCancel (14 px)",
      14,
      (s: Scene): MouseSwipeSink => ({
        onCancel: (e) => {
          if (e.reason === "short-drag") pointer(s.submit, "pointerdown", { x: 300, y: 300, t: 50 });
        },
      }),
    ],
  ] as const) {
    it(`after a real release in ${name}, leaving the new press open: the real release's click is swallowed, and the new press's own click still counts`, () => {
      const s = scene();
      swipeOn(s.surface, makeSink(s));
      drag(s, dx, s.submit, true);
      expect(pendingSwallow(win)).toBeDefined();
      expect(clickReaches(s.submit, 56, true)).toBe(false);
      expect(s.submits()).toBe(0);
      expect(pendingSwallow(win)).toBeUndefined();
      pointer(s.submit, "pointerup", { x: 300, y: 300, t: 60, buttons: 0 });
      expect(clickReaches(s.submit, 62)).toBe(true);
      expect(s.submits()).toBe(1);
    });
  }

  it("after a real release whose onEnd runs a complete script drag: both clicks are swallowed cleanly", () => {
    const s = scene();
    let ran = false;
    swipeOn(s.surface, {
      onEnd: () => {
        if (ran) return;
        ran = true;
        pointer(s.submit, "pointerdown", { x: 300, y: 300, t: 50 });
        pointer(s.submit, "pointermove", { x: 270, y: 300, t: 52 });
        pointer(s.submit, "pointermove", { x: 240, y: 300, t: 54 });
        pointer(s.submit, "pointerup", { x: 240, y: 300, t: 56, buttons: 0 });
      },
    });
    drag(s, 100, s.submit, true);
    expect(pendingSwallow(win)).toBeDefined();
    expect(clickReaches(s.submit, 60)).toBe(false);
    expect(pendingSwallow(win)).toBeDefined();
    expect(clickReaches(s.submit, 62, true)).toBe(false);
    expect(s.submits()).toBe(0);
    expect(pendingSwallow(win)).toBeUndefined();
  });

  it("detach releases every claim held by the binding (trusted and script-made) and leaves no window listeners", () => {
    for (const finishScriptPress of [false, true]) {
      const s = scene();
      const spy = spyListeners(win);
      cleanups.push(() => spy.restore());
      let ran = false;
      const detach = attachMouseSwipe(s.surface, {
        sink: {
          onEnd: () => {
            if (ran) return;
            ran = true;
            pointer(s.submit, "pointerdown", { x: 300, y: 300, t: 50 });
            if (finishScriptPress) {
              pointer(s.submit, "pointermove", { x: 270, y: 300, t: 52 });
              pointer(s.submit, "pointermove", { x: 240, y: 300, t: 54 });
              pointer(s.submit, "pointerup", { x: 240, y: 300, t: 56, buttons: 0 });
            }
          },
        },
      });
      cleanups.push(() => detach());
      drag(s, 100, s.submit, true);
      expect(pendingSwallow(win)).toBeDefined();
      detach();
      expect(pendingSwallow(win)).toBeUndefined();
      expect(spy.active()).toEqual([]);
      for (const undo of cleanups.splice(0).reverse()) undo();
      clearClickSwallow(win);
    }
  });
});

describe("mixed claims from a real release and a script-made release on the same guard", () => {
  for (const detaches of [false, true]) {
    it(`two bindings on the same surface with pointer capture, the first making a late script release with the same pointer id${detaches ? " and detaching" : ""}: the second ends on the browser's release and swallows the browser's click`, () => {
      const s = scene();
      Object.defineProperty(s.submit, "hasPointerCapture", { value: (id: number) => id === 1 });
      const ends: number[] = [];
      let detachFirst = (): void => {};
      detachFirst = attachMouseSwipe(s.surface, {
        sink: {
          onEnd: () => {
            // Past the release's 100 ms window.
            pointer(s.submit, "pointerup", { x: 250, y: 300, t: 180, buttons: 0 });
            if (detaches) detachFirst();
          },
        },
      });
      cleanups.push(() => detachFirst());
      swipeOn(s.surface, { onEnd: (e) => ends.push(e.dx) });
      drag(s, 100, s.submit, true);
      expect(ends).toEqual([-100]);
      expect(pendingSwallow(win)).toBeDefined();
      // No script claim is armed, so a click made by script passes and leaves the browser's claims.
      expect(clickReaches(s.surface, 182)).toBe(true);
      expect(pendingSwallow(win)).toBeDefined();
      expect(clickReaches(s.submit, 56, true)).toBe(false);
      expect(s.submits()).toBe(0);
      expect(pendingSwallow(win)).toBeUndefined();
    });
  }

  it("two bindings on the same surface, the first running a whole script drag inside onEnd: a script click at the mouseup spends only the script claim, and the browser's click after it is swallowed", () => {
    const s = scene();
    const ends: string[] = [];
    swipeOn(s.surface, {
      onStart: () => ends.push("first:start"),
      onEnd: (e) => {
        ends.push(`first:${e.dx}`);
        if (ends.filter((call) => call.startsWith("first:-")).length === 1) scriptDrag(s.submit, s.submit);
      },
    });
    swipeOn(s.surface, { onEnd: (e) => ends.push(`second:${e.dx}`) });
    drag(s, 100, s.submit, true);
    expect(ends).toEqual(["first:start", "first:-100", "first:start", "first:-60", "second:-100"]);
    expect(clickReaches(s.submit, 58)).toBe(false);
    expect(pendingSwallow(win)).toBeDefined();
    expect(clickReaches(s.submit, 60, true)).toBe(false);
    expect(s.submits()).toBe(0);
    expect(pendingSwallow(win)).toBeUndefined();
  });

  it("a script pointerdown from a second binding's onEnd never disposes the first binding's real claim", () => {
    const s = scene();
    swipeOn(s.surface, {});
    swipeOn(s.surface, {
      onEnd: () => {
        pointer(s.submit, "pointerdown", { x: 300, y: 300, t: 50 });
      },
    });
    drag(s, 100, s.submit, true);
    expect(pendingSwallow(win)).toBeDefined();
    expect(clickReaches(s.submit, 56, true)).toBe(false);
    expect(s.submits()).toBe(0);
    expect(pendingSwallow(win)).toBeUndefined();
  });
});

describe("a first binding laying the page out again and detaching inside onEnd, with a surviving second binding", () => {
  for (const [where, on] of [
    ["on the surface itself", (s: Scene): HTMLElement => s.surface],
    ["on the form under the surface", (s: Scene): HTMLElement => s.innerRoot.getElementById("form") as HTMLElement],
  ] as const) {
    it(`nested shadow roots, second binding ${where}: released on the outer sibling with pointerup stopped at document capture, the outer-host click is still swallowed`, () => {
      const s = scene();
      const hits: { outer: Element | null; inner: Element | null } = { outer: s.outerSibling, inner: null };
      laidOut(s, hits);
      stopReleasesAt(document, true);
      let detachFirst = (): void => {};
      detachFirst = attachMouseSwipe(s.surface, {
        sink: {
          onEnd: () => {
            hits.outer = s.innerHost;
            hits.inner = s.submit;
            detachFirst();
          },
        },
      });
      cleanups.push(() => detachFirst());
      swipeOn(on(s), {});
      drag(s, 100, s.outerSibling, true);
      expect(pendingSwallow(win)).toBeDefined();
      expect(clickReaches(s.host, 56, true)).toBe(false);
      expect(s.submits()).toBe(0);
      expect(pendingSwallow(win)).toBeUndefined();
    });
  }
});

/** A sink that names its calls (moves left out) in `calls`; `last` runs inside `onEnd` and a short drag's `onCancel`. */
const named = (calls: string[], last: () => void = () => {}): MouseSwipeSink => ({
  onStart: () => calls.push("start"),
  onEnd: () => {
    calls.push("end");
    last();
  },
  onCancel: (e) => {
    calls.push(`cancel:${e.reason}`);
    if (e.reason === "short-drag") last();
  },
});

describe("a press made by script while a real one is down", () => {
  for (const [where, on] of [
    ["on the surface itself", (s: Scene): HTMLElement => s.surface],
    ["on the form under the surface", (s: Scene): HTMLElement => s.innerRoot.getElementById("form") as HTMLElement],
  ] as const) {
    for (const [name, dx, ending] of [
      ["onEnd (100 px drag)", 100, "end"],
      ["a short drag's onCancel (14 px)", 14, "cancel:short-drag"],
    ] as const) {
      for (const detachFirst of [false, true]) {
        it(`made in a first binding's ${name}, which detaches ${detachFirst ? "before" : "after"} it: a second binding ${where} ends as usual and swallows the browser's click`, () => {
          const s = scene();
          const spy = spyListeners(win);
          cleanups.push(() => spy.restore());
          const first: string[] = [];
          const second: string[] = [];
          const press = (): void => void pointer(s.submit, "pointerdown", { x: 400 - dx, y: 300, t: 50 });
          const detach: () => void = attachMouseSwipe(s.surface, {
            sink: named(first, () => {
              if (detachFirst) detach();
              press();
              if (!detachFirst) detach();
            }),
          });
          cleanups.push(() => detach());
          swipeOn(on(s), named(second));
          drag(s, dx, s.submit, true);
          expect(first).toEqual(["start", ending]);
          expect(second).toEqual(["start", ending]);
          expect(pendingSwallow(win)).toBeDefined();
          expect(clickReaches(s.submit, 56, true)).toBe(false);
          expect(s.submits()).toBe(0);
          expect(pendingSwallow(win)).toBeUndefined();
          expect(spy.active()).toEqual([]);
        });
      }
    }
  }

  it("made mid-swipe, on the surface or outside it: the swipe goes on; a new press from the browser still ends it", () => {
    const s = scene();
    const calls: string[] = [];
    swipeOn(s.surface, named(calls));
    pointer(s.submit, "pointerdown", { x: 400, y: 300, t: 0, trusted: true });
    pointer(s.submit, "pointermove", { x: 360, y: 300, t: 16, trusted: true });
    pointer(s.submit, "pointerdown", { x: 360, y: 300, t: 20 });
    pointer(document.body, "pointerdown", { x: 10, y: 10, t: 24 });
    expect(calls).toEqual(["start"]);
    pointer(document.body, "pointerdown", { x: 10, y: 10, t: 28, trusted: true });
    expect(calls).toEqual(["start", "cancel:buttons-lost"]);
  });
});

describe("pointer events made by script sharing a real press's pointer id", () => {
  const SCRIPTS = [
    ["a pointermove without buttons", (s: Scene): void => void pointer(s.submit, "pointermove", { x: 290, y: 300, t: 50, buttons: 0 })],
    ["a pointercancel", (s: Scene): void => void pointer(s.submit, "pointercancel", { x: 290, y: 300, t: 50 })],
    ["a whole drag", (s: Scene): void => scriptDrag(s.submit, s.submit)],
  ] as const;

  for (const [where, on] of [
    ["on the surface itself", (s: Scene): HTMLElement => s.surface],
    ["on the form under the surface", (s: Scene): HTMLElement => s.innerRoot.getElementById("form") as HTMLElement],
  ] as const) {
    for (const [what, script] of SCRIPTS) {
      for (const relayout of [false, true]) {
        it(`${what} made inside a first binding's onEnd, which ${relayout ? "lays the page out again and " : ""}detaches: a second binding ${where} ends on the browser's release and swallows its click`, () => {
          const s = scene();
          const spy = spyListeners(win);
          cleanups.push(() => spy.restore());
          const hits: { outer: Element | null; inner: Element | null } = relayout ? { outer: s.outerSibling, inner: null } : { outer: s.innerHost, inner: s.submit };
          laidOut(s, hits);
          if (relayout) stopReleasesAt(document, true);
          const second: string[] = [];
          const detach: () => void = attachMouseSwipe(s.surface, {
            sink: {
              onEnd: once(() => {
                hits.outer = s.innerHost;
                hits.inner = s.submit;
                script(s);
                detach();
              }),
            },
          });
          cleanups.push(() => detach());
          swipeOn(on(s), {
            onStart: () => second.push("start"),
            onMove: (e) => second.push(`move:${e.dx}`),
            onEnd: (e) => second.push(`end:${e.dx}`),
            onCancel: (e) => second.push(`cancel:${e.reason}`),
          });
          drag(s, 100, relayout ? s.outerSibling : s.submit, true);
          expect(second).toEqual(["start", "move:-50", "move:-100", "end:-100"]);
          expect(pendingSwallow(win)).toBeDefined();
          expect(clickReaches(relayout ? s.host : s.submit, 60, true)).toBe(false);
          expect(s.submits()).toBe(0);
          expect(pendingSwallow(win)).toBeUndefined();
          expect(spy.active()).toEqual([]);
        });
      }
    }
  }

  const undecided = (s: Scene, calls: string[]): void => {
    swipeOn(s.surface, named(calls));
    pointer(s.submit, "pointerdown", { x: 400, y: 300, t: 0, trusted: true });
  };

  it("made before the press decides, or mid-swipe: they neither move, end nor drop it", () => {
    const s = scene();
    const calls: string[] = [];
    undecided(s, calls);
    const all = (t: number): void => {
      mouseDown(s.submit, 2, t);
      pointer(s.submit, "pointermove", { x: 200, y: 300, t: t + 1 });
      pointer(s.submit, "pointermove", { x: 200, y: 300, t: t + 2, buttons: 0 });
      pointer(s.submit, "pointercancel", { x: 200, y: 300, t: t + 3 });
      pointer(s.submit, "pointerup", { x: 200, y: 300, t: t + 4, buttons: 0 });
    };
    all(2);
    expect(calls).toEqual([]);
    pointer(s.submit, "pointermove", { x: 350, y: 300, t: 16, trusted: true });
    all(20);
    expect(calls).toEqual(["start"]);
    pointer(s.submit, "pointerup", { x: 300, y: 300, t: 48, buttons: 0, trusted: true });
    expect(calls).toEqual(["start", "end"]);
    expect(clickReaches(s.submit, 56, true)).toBe(false);
    expect(s.submits()).toBe(0);
  });

  it("the browser's own still count: a double click's second press drops an undecided press, a lost button or a pointercancel cancels a swipe", () => {
    const dropped = scene();
    const calls: string[] = [];
    undecided(dropped, calls);
    mouseDown(dropped.submit, 2, 1, true);
    pointer(dropped.submit, "pointermove", { x: 350, y: 300, t: 16, trusted: true });
    expect(calls).toEqual([]);
    for (const [type, reason] of [
      ["pointermove", "buttons-lost"],
      ["pointercancel", "pointercancel"],
    ] as const) {
      const s = scene();
      const heard: string[] = [];
      undecided(s, heard);
      pointer(s.submit, "pointermove", { x: 350, y: 300, t: 16, trusted: true });
      pointer(s.submit, type, { x: 340, y: 300, t: 20, buttons: 0, trusted: true });
      expect(heard).toEqual(["start", `cancel:${reason}`]);
    }
  });
});

describe("a form whose controls are named like the form's own members", () => {
  // A browser's form hands out its control under these names; happy-dom's does not, so the control is put there.
  function shadow(form: HTMLFormElement, names: readonly string[]): void {
    for (const name of names) {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      form.append(input);
      Object.defineProperty(form, name, { value: input, configurable: true });
    }
  }

  // `parentNode` is on its own below: happy-dom's own event paths go through it. The browser spec shadows all of them.
  const TREE_MEMBERS = ["getRootNode", "contains", "parentElement", "assignedSlot", "hasPointerCapture", "getBoundingClientRect", "querySelectorAll", "ownerDocument", "isConnected"];
  for (const names of [["getRootNode"], ["contains"], ["ownerDocument"], ["matches"], TREE_MEMBERS, ["parentElement"]]) {
    it(`${names.join(", ")}: the bindings on the surface and on the form both end, nothing is left behind, the browser's click is swallowed`, () => {
      document.body.innerHTML = `<div id="surface"><form id="form"><button id="submit" type="submit">submit</button></form></div>`;
      const form = document.getElementById("form") as HTMLFormElement;
      const submit = document.getElementById("submit") as HTMLElement;
      let submits = 0;
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        submits += 1;
      });
      shadow(form, names);
      const spy = spyListeners(win);
      cleanups.push(() => spy.restore());
      const onSurface: string[] = [];
      const onForm: string[] = [];
      // happy-dom's own `getComputedStyle` reads the form's shadowed members, so the scroller check is left out.
      const exclusions = { excludeAxisScrollers: false };
      for (const [on, calls] of [
        [document.getElementById("surface") as HTMLElement, onSurface],
        [form, onForm],
      ] as const) cleanups.push(attachMouseSwipe(on, { sink: named(calls), exclusions }));
      pointer(submit, "pointerdown", { x: 400, y: 300, t: 0, trusted: true });
      pointer(submit, "pointermove", { x: 350, y: 300, t: 16, trusted: true });
      expect(document.documentElement.hasAttribute("data-phone-sim-swiping")).toBe(true);
      pointer(submit, "pointerup", { x: 300, y: 300, t: 48, buttons: 0, trusted: true });
      expect([onSurface, onForm]).toEqual([
        ["start", "end"],
        ["start", "end"],
      ]);
      expect(document.documentElement.hasAttribute("data-phone-sim-swiping")).toBe(false);
      expect(clickReaches(submit, 56, true)).toBe(false);
      expect(submits).toBe(0);
      expect(pendingSwallow(win)).toBeUndefined();
      expect(spy.active()).toEqual([]);
    });
  }

  const ATTACH_MEMBERS = ["addEventListener", "setAttribute", "removeEventListener", "removeAttribute"];
  for (const names of [...ATTACH_MEMBERS.map((name) => [name]), ATTACH_MEMBERS]) {
    it(`${names.join(", ")}: a binding on the form attaches, swipes, swallows the browser's click and detaches, leaving nothing behind`, () => {
      document.body.innerHTML = `<form id="form"><button id="submit" type="submit">submit</button></form>`;
      const form = document.getElementById("form") as HTMLFormElement;
      const submit = document.getElementById("submit") as HTMLElement;
      const marked = (): boolean => form.hasAttribute("data-phone-sim-swipe");
      let submits = 0;
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        submits += 1;
      });
      shadow(form, names);
      const spy = spyListeners(win);
      cleanups.push(() => spy.restore());
      const calls: string[] = [];
      const realDrag = (t: number): void => {
        pointer(submit, "pointerdown", { x: 400, y: 300, t, trusted: true });
        pointer(submit, "pointermove", { x: 350, y: 300, t: t + 16, trusted: true });
        pointer(submit, "pointerup", { x: 300, y: 300, t: t + 48, buttons: 0, trusted: true });
      };
      const detach = attachMouseSwipe(form, { sink: named(calls) });
      cleanups.push(() => detach());
      expect(marked()).toBe(true);
      realDrag(0);
      expect(calls).toEqual(["start", "end"]);
      expect(clickReaches(submit, 56, true)).toBe(false);
      expect(submits).toBe(0);
      detach();
      expect(marked()).toBe(false);
      realDrag(1000);
      expect(calls).toEqual(["start", "end"]);
      expect(pendingSwallow(win)).toBeUndefined();
      expect(spy.active()).toEqual([]);
    });
  }

  for (const [name, light] of [
    ["assignedSlot",`<form id="form"><button id="submit" type="submit">submit</button></form>`],
    ["parentNode", `<div><form id="form"><button id="submit" type="submit">submit</button></form></div>`],
  ] as const) {
    it(`${name}, the form slotted into the surface: the swipe's events still go to the pressed button`, () => {
      document.body.innerHTML = `<div id="host">${light}</div>`;
      const host = document.getElementById("host") as HTMLElement;
      const root = host.attachShadow({ mode: "closed" });
      root.innerHTML = `<div id="surface"><slot></slot></div>`;
      const surface = root.getElementById("surface") as HTMLElement;
      const submit = document.getElementById("submit") as HTMLElement;
      const form = document.getElementById("form") as HTMLFormElement;
      shadow(form, [name]);
      const targets: Element[] = [];
      swipeOn(surface, { onStart: (e) => targets.push(e.target) });
      // happy-dom routes no event through a slot, so the press is given the path a browser gives it.
      const down = new win.PointerEvent("pointerdown", { bubbles: true, composed: true, clientX: 400, clientY: 300, pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, buttons: 1 });
      const slot = root.querySelector("slot") as HTMLSlotElement;
      const path = [submit, form, slot, surface, root, host, document.body, document.documentElement, document, win];
      Object.defineProperty(down, "composedPath", { value: () => path });
      Object.defineProperty(down, "timeStamp", { value: 0 });
      surface.dispatchEvent(down);
      pointer(document, "pointermove", { x: 360, y: 300, t: 16 });
      expect(targets).toEqual([submit]);
    });
  }

  for (const [name, dx, ending] of [
    ["100 px drag", 100, "end"],
    ["14 px drag", 14, "cancel:short-drag"],
  ] as const) {
    it(`nodeType, the form focused when a ${name} starts on its button: the form's blur is not the window's, both bindings end as usual, the browser's click is swallowed`, () => {
      document.body.innerHTML = `<div id="surface"><form id="form" tabindex="-1"><button id="submit" type="submit">submit</button></form></div>`;
      const form = document.getElementById("form") as HTMLFormElement;
      const submit = document.getElementById("submit") as HTMLElement;
      let submits = 0;
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        submits += 1;
      });
      shadow(form, ["nodeType"]);
      const blurs: Array<EventTarget | null> = [];
      const onBlur = (event: Event): void => void blurs.push(event.target);
      win.addEventListener("blur", onBlur, { capture: true });
      cleanups.push(() => win.removeEventListener("blur", onBlur, { capture: true }));
      const onSurface: string[] = [];
      const onForm: string[] = [];
      swipeOn(document.getElementById("surface") as HTMLElement, named(onSurface));
      swipeOn(form, named(onForm));
      form.focus();
      pointer(submit, "pointerdown", { x: 400, y: 300, t: 0, trusted: true });
      // The press moves the focus to the button; a second blur comes mid-swipe.
      submit.focus();
      pointer(submit, "pointermove", { x: 400 - dx, y: 300, t: 16, trusted: true });
      form.dispatchEvent(new win.FocusEvent("blur"));
      pointer(submit, "pointerup", { x: 400 - dx, y: 300, t: 48, buttons: 0, trusted: true });
      expect(blurs.map((target) => target === form)).toEqual([true, true]);
      expect([onSurface, onForm]).toEqual([
        ["start", ending],
        ["start", ending],
      ]);
      expect(clickReaches(submit, 56, true)).toBe(false);
      expect(submits).toBe(0);
      expect(pendingSwallow(win)).toBeUndefined();
      // The window's own blur still cancels a swipe on that form.
      pointer(submit, "pointerdown", { x: 400, y: 300, t: 1000, trusted: true });
      pointer(submit, "pointermove", { x: 350, y: 300, t: 1016, trusted: true });
      blurWindow(win, 1020);
      expect([onSurface.slice(2), onForm.slice(2)]).toEqual([
        ["start", "cancel:blur"],
        ["start", "cancel:blur"],
      ]);
    });
  }

  /** Until the test ends, the getter `name` on `proto` reads `value` of a form, as a browser's layout would. */
  function laidOutAs(proto: object, name: string, value: number): void {
    const before = Object.getOwnPropertyDescriptor(proto, name);
    Object.defineProperty(proto, name, {
      configurable: true,
      get(this: unknown) {
        return this instanceof HTMLFormElement ? value : 0;
      },
    });
    cleanups.push(() => {
      if (before === undefined) delete (proto as Record<string, unknown>)[name];
      else Object.defineProperty(proto, name, before);
    });
  }

  /** A form in a surface, laid out as `layout`, with controls named `names`. */
  function laidOutForm(style: string, layout: Readonly<Record<string, number>>, names: readonly string[]): { readonly excluded: (axis: "x" | "y", x: number, y: number) => boolean } {
    document.body.innerHTML = `<div id="surface"><form id="form" style="${style}"><span id="text">text</span></form></div>`;
    const surface = document.getElementById("surface") as HTMLElement;
    const form = document.getElementById("form") as HTMLFormElement;
    const text = document.getElementById("text") as HTMLElement;
    for (const [name, value] of Object.entries(layout)) {
      // A browser has the offset getters on `HTMLElement` and the others on `Element`; happy-dom has some of those on
      // `HTMLElement` too, where an unshadowed read finds them first.
      if (!name.startsWith("offset")) laidOutAs(Element.prototype, name, value);
      if (Object.hasOwn(HTMLElement.prototype, name)) laidOutAs(HTMLElement.prototype, name, value);
    }
    shadow(form, names);
    form.getBoundingClientRect = () => ({ left: 0, top: 0, right: 200, bottom: 200, width: 200, height: 200, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    return {
      excluded: (axis, x, y) => isPressExcluded([text, form, surface], surface, axis, undefined, new win.PointerEvent("pointerdown", { clientX: x, clientY: y }), win),
    };
  }

  const SCROLLER = { scrollWidth: 400, clientWidth: 200, scrollHeight: 400, clientHeight: 200, offsetWidth: 200, offsetHeight: 200, clientLeft: 0, clientTop: 0 };
  for (const names of [["scrollWidth"], ["clientWidth"], ["scrollHeight"], ["clientHeight"], Object.keys(SCROLLER)]) {
    it(`${names.join(", ")}: a form that scrolls along the axis keeps its presses, one that does not leaves them to the swipe`, () => {
      const scroller = laidOutForm("overflow-x: auto; overflow-y: auto", SCROLLER, names);
      expect([scroller.excluded("x", 100, 100), scroller.excluded("y", 100, 100)]).toEqual([true, true]);
      for (const undo of cleanups.splice(0).reverse()) undo();
      const still = laidOutForm("overflow-x: auto; overflow-y: auto", { ...SCROLLER, scrollWidth: 200, scrollHeight: 200 }, names);
      expect([still.excluded("x", 100, 100), still.excluded("y", 100, 100)]).toEqual([false, false]);
    });
  }

  // Borders of 5 px, a 15 px gutter on the left and one at the bottom.
  const GUTTERS = { clientLeft: 20, clientTop: 5, clientWidth: 175, clientHeight: 175, offsetWidth: 200, offsetHeight: 200 };
  for (const names of [["clientWidth"], ["clientHeight"], ["clientLeft"], Object.keys(GUTTERS)]) {
    it(`${names.join(", ")}: a press on the form's scrollbar gutter stays native, one on its content does not`, () => {
      const form = laidOutForm("border: 5px solid black", GUTTERS, names);
      expect([form.excluded("x", 12, 100), form.excluded("x", 100, 188)]).toEqual([true, true]);
      expect([form.excluded("x", 100, 100), form.excluded("x", 23, 100), form.excluded("x", 100, 8), form.excluded("x", 193, 100)]).toEqual([false, false, false, false]);
    });
  }
});

describe("a release that cannot be read for one binding", () => {
  it("its root's hit test throws: a binding around the host and that one both end, nothing is left behind, the browser's click is swallowed", () => {
    const s = scene();
    const wrapper = document.createElement("div");
    s.host.before(wrapper);
    wrapper.append(s.host);
    Object.defineProperty(s.outerRoot, "elementFromPoint", {
      value: () => {
        throw new Error("no hit test here");
      },
    });
    const spy = spyListeners(win);
    cleanups.push(() => spy.restore());
    const healthy: string[] = [];
    const hostile: string[] = [];
    swipeOn(wrapper, named(healthy));
    swipeOn(s.surface, named(hostile));
    drag(s, 100, s.submit, true);
    expect([healthy, hostile]).toEqual([
      ["start", "end"],
      ["start", "end"],
    ]);
    expect(document.documentElement.hasAttribute("data-phone-sim-swiping")).toBe(false);
    expect(clickReaches(s.submit, 56, true)).toBe(false);
    expect(s.submits()).toBe(0);
    expect(pendingSwallow(win)).toBeUndefined();
    expect(spy.active()).toEqual([]);
  });

  it("the second binding's hit test throws once, the first one lays the page out again in onEnd: the release is not read again, a click on the host passes and the submit button's is swallowed; the same release event ending a next drag is read afresh", () => {
    document.body.innerHTML = `<div id="host"></div>`;
    const host = document.getElementById("host") as HTMLElement;
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = `<div id="surface"><form id="form"><button id="submit" type="submit">submit</button></form></div><button id="sibling" type="button">sibling</button>`;
    const form = root.getElementById("form") as HTMLFormElement;
    const submit = root.getElementById("submit") as HTMLElement;
    const sibling = root.getElementById("sibling") as HTMLElement;
    let submits = 0;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submits += 1;
    });
    let hit: Element = submit;
    let hitTests = 0;
    Object.defineProperty(root, "elementFromPoint", {
      value: () => {
        hitTests += 1;
        if (hitTests === 2) throw new Error("no hit test this once");
        return hit;
      },
    });
    stopReleasesAt(document, true);
    const calls: string[] = [];
    swipeOn(root.getElementById("surface") as HTMLElement, {
      onEnd: () => {
        calls.push("surface:end");
        // What the page's hit test finds there once the sibling is moved over the release.
        hit = sibling;
      },
    });
    swipeOn(form, { onEnd: () => calls.push("form:end") });
    let up: PointerEvent | null = null;
    for (const reads of [2, 4]) {
      hit = submit;
      calls.length = 0;
      pointer(submit, "pointerdown", { x: 400, y: 300, t: 0 });
      pointer(submit, "pointermove", { x: 350, y: 300, t: 16 });
      if (up === null) up = pointer(submit, "pointerup", { x: 300, y: 300, t: 48, buttons: 0 });
      else submit.dispatchEvent(up);
      expect(calls).toEqual(["surface:end", "form:end"]);
      expect(hitTests).toBe(reads);
      expect(clickReaches(host, 50)).toBe(true);
      expect(clickReaches(submit, 56)).toBe(false);
      expect(submits).toBe(0);
      expect(pendingSwallow(win)).toBeUndefined();
    }
    expect(clickReaches(submit, 70)).toBe(true);
    expect(submits).toBe(1);
  });
});

describe("one release event made by script, dispatched again for a second drag", () => {
  for (const [where, on] of [
    ["on the surface itself", (s: Scene): HTMLElement => s.surface],
    ["on the form under the surface", (s: Scene): HTMLElement => s.innerRoot.getElementById("form") as HTMLElement],
  ] as const) {
    it(`a first binding laying the page out again and detaching in each, a second one ${where}: the outer-host click is swallowed both times`, () => {
      const s = scene();
      const hits: { outer: Element | null; inner: Element | null } = { outer: null, inner: null };
      laidOut(s, hits);
      stopReleasesAt(document, true);
      let up: PointerEvent | null = null;
      const reached: boolean[] = [];
      for (let round = 0; round < 2; round += 1) {
        hits.outer = s.outerSibling;
        hits.inner = null;
        const ends: string[] = [];
        const detachFirst: () => void = attachMouseSwipe(s.surface, {
          sink: {
            onEnd: () => {
              ends.push("first");
              hits.outer = s.innerHost;
              hits.inner = s.submit;
              detachFirst();
            },
          },
        });
        const detachSecond = attachMouseSwipe(on(s), { sink: { onEnd: () => ends.push("second") } });
        cleanups.push(detachFirst, detachSecond);
        pointer(s.submit, "pointerdown", { x: 400, y: 300, t: 0 });
        pointer(s.submit, "pointermove", { x: 350, y: 300, t: 16 });
        if (up === null) up = pointer(s.outerSibling, "pointerup", { x: 300, y: 300, t: 48, buttons: 0 });
        else s.outerSibling.dispatchEvent(up);
        expect(ends).toEqual(["first", "second"]);
        reached.push(clickReaches(s.host, 56));
        detachSecond();
      }
      expect(reached).toEqual([false, false]);
      expect(pendingSwallow(win)).toBeUndefined();
    });
  }
});

describe("the browser's click coming before the click of a script drag made inside onEnd", () => {
  it("each click spends its own claim: both are swallowed, the form not submitted, and the next click counts", () => {
    const s = scene();
    let ran = false;
    swipeOn(s.surface, {
      onEnd: () => {
        if (ran) return;
        ran = true;
        pointer(s.submit, "pointerdown", { x: 300, y: 300, t: 50 });
        pointer(s.submit, "pointermove", { x: 270, y: 300, t: 52 });
        pointer(s.submit, "pointermove", { x: 240, y: 300, t: 54 });
        pointer(s.submit, "pointerup", { x: 240, y: 300, t: 56, buttons: 0 });
      },
    });
    drag(s, 100, s.submit, true);
    expect(clickReaches(s.submit, 58, true)).toBe(false);
    expect(pendingSwallow(win)).toBeDefined();
    expect(clickReaches(s.submit, 66)).toBe(false);
    expect(s.submits()).toBe(0);
    expect(pendingSwallow(win)).toBeUndefined();
    expect(clickReaches(s.submit, 70)).toBe(true);
    expect(s.submits()).toBe(1);
  });
});

describe("the browser's click on a surface in a shadow root, while a script drag's claim waits at the window", () => {
  interface OrderScene {
    readonly host: HTMLElement;
    readonly surface: HTMLElement;
    readonly submit: HTMLElement;
    readonly sibling: HTMLElement;
    readonly submits: () => number;
    /** What the page's hit test finds from now on. */
    readonly under: (what: "submit" | "sibling") => void;
  }

  /** The surface in one shadow root of `mode`, with a sibling beside it. */
  function flat(mode: ShadowRootMode): OrderScene {
    document.body.innerHTML = `<div id="host"></div>`;
    const host = document.getElementById("host") as HTMLElement;
    const root = host.attachShadow({ mode });
    root.innerHTML = `<div id="surface"><form id="form"><button id="submit" type="submit">submit</button></form></div><button id="sibling" type="button">sibling</button>`;
    const submit = root.getElementById("submit") as HTMLElement;
    const sibling = root.getElementById("sibling") as HTMLElement;
    let submits = 0;
    (root.getElementById("form") as HTMLFormElement).addEventListener("submit", (event) => {
      event.preventDefault();
      submits += 1;
    });
    let hit: Element = submit;
    Object.defineProperty(root, "elementFromPoint", { value: () => hit });
    return { host, surface: root.getElementById("surface") as HTMLElement, submit, sibling, submits: () => submits, under: (what) => void (hit = what === "submit" ? submit : sibling) };
  }

  /** The surface in an open root inside a closed one, the sibling in the closed one. */
  function nested(): OrderScene {
    const s = scene();
    const hits: { outer: Element | null; inner: Element | null } = { outer: s.innerHost, inner: s.submit };
    laidOut(s, hits);
    return {
      host: s.host,
      surface: s.surface,
      submit: s.submit,
      sibling: s.outerSibling,
      submits: s.submits,
      under: (what) => {
        hits.outer = what === "submit" ? s.innerHost : s.outerSibling;
        hits.inner = what === "submit" ? s.submit : null;
      },
    };
  }

  /** Did a counted click on the submit button, retargeted as a browser does, reach it? */
  function submitReached(s: OrderScene, t: number, trusted: boolean): boolean {
    let reached = false;
    const listener = (): void => {
      reached = true;
    };
    s.submit.addEventListener("click", listener);
    retargetedClick(s.submit, 1, t, trusted);
    s.submit.removeEventListener("click", listener);
    return reached;
  }

  for (const [where, make] of [
    ["an open shadow root", () => flat("open")],
    ["a closed shadow root", () => flat("closed")],
    ["nested shadow roots", nested],
  ] as const) {
    for (const [how, onWrapper] of [
      ["released on the sibling, so its click lands on the host", false],
      ["on a wrapper around the host, with a binding of its own", true],
    ] as const) {
      it(`${where}, the script drag ${how}: the browser's click is swallowed in the root, the script's click after it at the window, and the next click submits`, () => {
        const s = make();
        const wrapper = document.createElement("div");
        s.host.before(wrapper);
        wrapper.append(s.host);
        // The wrapper takes the script's drags only.
        if (onWrapper) cleanups.push(attachMouseSwipe(wrapper, { sink: {}, exclusions: { shouldExclude: (_, event) => event.isTrusted } }));
        swipeOn(s.surface, {
          onEnd: once(() => {
            if (onWrapper) scriptDrag(wrapper, wrapper);
            else {
              s.under("sibling");
              scriptDrag(s.submit, s.sibling);
              s.under("submit");
            }
          }),
        });
        pointer(s.submit, "pointerdown", { x: 400, y: 300, t: 0, trusted: true });
        pointer(s.submit, "pointermove", { x: 350, y: 300, t: 16, trusted: true });
        pointer(s.submit, "pointerup", { x: 300, y: 300, t: 48, buttons: 0, trusted: true });
        expect(submitReached(s, 58, true)).toBe(false);
        expect(pendingSwallow(win)).toBeDefined();
        expect(submitReached(s, 66, false)).toBe(false);
        expect(s.submits()).toBe(0);
        expect(pendingSwallow(win)).toBeUndefined();
        expect(submitReached(s, 70, true)).toBe(true);
        expect(s.submits()).toBe(1);
      });
    }
  }
});

describe("a release going into the inner host, stopped there, where the page cannot be hit-tested", () => {
  it("a click on the inner host passes: going into it does not put the swipe's click on it; the submit button's click is swallowed", () => {
    const s = scene();
    stopReleasesAt(s.innerHost, true);
    swipeOn(s.surface, {});
    drag(s, 40);
    expect(clickReaches(s.innerHost, 50)).toBe(true);
    expectSubmitSwallowed(s);
  });
});

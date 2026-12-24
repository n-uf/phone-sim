// @vitest-environment happy-dom
// The finger's bookkeeping, with events made to look like the browser's own: what the page hears of a tap, whom a press
// belongs to, what is listened on, and letting go. Scrolling, focus and real clicks need a browser:
// `playground/scripts/touch-compare.mjs`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attachMouseSwipe, lockOverscroll } from "../src/dom.js";
import { linkFrame } from "../src/internal/registry.js";
import { attachFinger, type Finger } from "../src/touch.js";
import { blurWindow, click, key, mouseDown, pointer, spyListeners, type PointerInit, type Win } from "./helpers/pointer.js";

const win = window as unknown as Win;
let surface: HTMLElement;
let button: HTMLButtonElement;
let finger: Finger | null = null;
let spy: ReturnType<typeof spyListeners>;
let heard: string[];

const TYPES = ["pointerdown", "pointermove", "pointerup", "pointercancel", "touchstart", "touchmove", "touchend", "touchcancel", "mousedown", "mouseup", "click"];
const real = (type: Parameters<typeof pointer>[1], init: Omit<PointerInit, "trusted">, on: Element = button) => pointer(on, type, { ...init, trusted: true });

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = `<div id="surface"><button type="button">Press</button><input id="field"></div>`;
  surface = document.querySelector("#surface")!;
  button = document.querySelector("button")!;
  heard = [];
  for (const type of TYPES) button.addEventListener(type, (e) => heard.push(`${type}${(e as PointerEvent).pointerType ? ` ${(e as PointerEvent).pointerType}` : ""}`));
  spy = spyListeners(win);
});
afterEach(() => {
  finger?.destroy();
  finger = null;
  spy.restore();
  vi.useRealTimers();
});

describe("attachFinger", () => {
  it("lets the page hear a finger: pointer, touch and mouse events of a tap, in a browser's order", () => {
    finger = attachFinger(surface, { spot: false });
    real("pointerdown", { x: 10, y: 10, t: 0 });
    real("pointerup", { x: 10, y: 10, t: 40 });
    const own = click(button, 1, 41, true);
    expect(own.defaultPrevented).toBe(false);
    expect(heard).toEqual(["pointerdown touch", "touchstart", "pointerup touch", "touchend", "mousedown", "mouseup", "click touch"]);
  });

  it("goes by where the button came up, when no move told of it before", () => {
    finger = attachFinger(surface, { spot: false });
    button.style.setProperty("touch-action", "none");
    const at: string[] = [];
    for (const type of ["touchmove", "touchend"]) button.addEventListener(type, (e) => at.push(`${type} ${(e as TouchEvent).changedTouches[0]!.clientY}`));
    real("pointerdown", { x: 10, y: 10, t: 0 });
    real("pointermove", { x: 10, y: 50, t: 16 });
    real("pointerup", { x: 10, y: 90, t: 32 });
    expect(at).toEqual(["touchmove 50", "touchmove 90", "touchend 90"]);
    vi.advanceTimersByTime(1);
    // A page so busy that it hears of nothing but the press and its end: that is a drag, and no tap.
    at.length = heard.length = 0;
    real("pointerdown", { x: 10, y: 10, t: 100 });
    real("pointerup", { x: 10, y: 90, t: 200 });
    expect(heard).toEqual(["pointerdown touch", "touchstart", "pointermove touch", "touchmove", "pointerup touch", "touchend"]);
    expect(click(button, 1, 201, true).defaultPrevented).toBe(true);
    vi.advanceTimersByTime(1);
    // Where it was already, nothing is added.
    heard.length = 0;
    real("pointerdown", { x: 10, y: 10, t: 300 });
    real("pointerup", { x: 10, y: 10, t: 320 });
    expect(heard).not.toContain("pointermove touch");
  });

  it("holds the press it makes after a tap back from the browser, and the page sees only what it prevents itself", () => {
    finger = attachFinger(surface, { spot: false });
    const seen: boolean[] = [];
    const field = document.querySelector<HTMLInputElement>("#field")!;
    const tap = (): void => {
      field.focus();
      real("pointerdown", { x: 10, y: 10, t: 0 });
      real("pointerup", { x: 10, y: 10, t: 10 });
      vi.advanceTimersByTime(1);
    };
    let refuse = false;
    button.addEventListener("mousedown", (event) => {
      seen.push(event.defaultPrevented);
      if (refuse) event.preventDefault();
      seen.push(event.defaultPrevented);
    });
    let held: boolean | undefined;
    surface.addEventListener("mousedown", (event) => (held = Object.getOwnPropertyDescriptor(Event.prototype, "defaultPrevented")?.get?.call(event) as boolean));
    tap();
    expect([seen, held, document.activeElement === button]).toEqual([[false, false], true, true]);
    refuse = true;
    seen.length = 0;
    tap();
    expect([seen, document.activeElement === field]).toEqual([[false, true], true]);
  });

  describe("a page that changes what lies under the finger during the tap", () => {
    const field = (): HTMLInputElement => document.querySelector("#field")!;
    const lines = (el: Element, id: string, log: string[]): void => {
      for (const type of ["mouseover", "mousedown", "mouseup", "click", "dblclick", "focus"])
        el.addEventListener(type, (e) => e.target === el && log.push(`${id} ${type}${(e as MouseEvent).detail > 1 ? ` ${(e as MouseEvent).detail}` : ""}`));
    };
    /** A tap on the button; at the event `when` the page does `what`, and `fresh` is what comes instead. */
    const tap = (what: "replaced" | "removed" | "covered", when: string, count = 1): { log: string[]; own: MouseEvent; fresh: HTMLButtonElement } => {
      const log: string[] = [];
      const fresh = document.createElement("button");
      let under: Element = button;
      vi.spyOn(document, "elementFromPoint").mockImplementation(() => under);
      lines(button, "old", log);
      lines(fresh, "new", log);
      lines(surface, "surface", log);
      surface.addEventListener(
        when,
        () => {
          under = what === "removed" ? surface : fresh;
          if (what === "replaced") button.replaceWith(fresh);
          else if (what === "removed") button.remove();
          else surface.append(fresh);
        },
        { once: true },
      );
      finger = attachFinger(surface, { spot: false });
      field().focus();
      real("pointerdown", { x: 10, y: 10, t: 0 });
      mouseDown(button, count, 1, true);
      // The pointer events of a real press go on to what is in the page.
      real("pointerup", { x: 10, y: 10, t: 40 }, button.isConnected ? button : surface);
      // Where a browser still finds a place for its own click, that one is not the tap's.
      const own = click(button.isConnected ? button : surface, count, 41, true);
      vi.advanceTimersByTime(1);
      return { log, own, fresh };
    };
    afterEach(() => void vi.restoreAllMocks());

    it.each(["pointerup", "touchend"])("taps what stands there now, when the pressed one is replaced at %s", (when) => {
      const { log, own, fresh } = tap("replaced", when);
      expect(log).toEqual(["new mouseover", "new mousedown", "new focus", "new mouseup", "new click"]);
      expect(own.defaultPrevented).toBe(true);
      expect(document.activeElement === fresh).toBe(true);
    });

    it.each(["pointerup", "touchend"])("taps what was behind it, when the pressed one is removed at %s", (when) => {
      const { log, own } = tap("removed", when);
      expect(log).toEqual(["surface mouseover", "surface mousedown", "surface mouseup", "surface click"]);
      expect(own.defaultPrevented).toBe(true);
      expect(document.activeElement === field()).toBe(false);
    });

    it.each(["pointerup", "touchend"])("taps what covers it, when something comes over the pressed one at %s", (when) => {
      const { log, own } = tap("covered", when);
      expect(log).toEqual(["new mouseover", "new mousedown", "new focus", "new mouseup", "new click"]);
      expect(own.defaultPrevented).toBe(true);
    });

    it("asks once: what comes at the `mousedown` gets nothing of this tap", () => {
      expect(tap("covered", "mousedown").log).toEqual(["old mouseover", "old mousedown", "old focus", "old mouseup", "old click"]);
    });

    it.each(["beside the target", "a page of its own", "nothing", "the target gone"])("taps nothing where none of the target's is there any more: %s", (what) => {
      const log: string[] = [];
      const beside = document.createElement("button");
      // Not a real one: happy-dom would try to load it.
      const page = Object.defineProperty(document.createElement("div"), "localName", { value: "iframe" });
      document.body.append(beside);
      let under: Element | null = button;
      vi.spyOn(document, "elementFromPoint").mockImplementation(() => under);
      for (const [el, id] of [[button, "old"], [surface, "surface"], [beside, "beside"], [page, "page"]] as const) lines(el, id, log);
      surface.addEventListener("touchend", () => {
        if (what === "the target gone") surface.remove();
        else if (what === "a page of its own") surface.append(page);
        under = what === "nothing" ? null : what === "a page of its own" ? page : beside;
      });
      finger = attachFinger(surface, { spot: false });
      field().focus();
      const had = document.activeElement;
      real("pointerdown", { x: 10, y: 10, t: 0 });
      real("pointerup", { x: 10, y: 10, t: 40 });
      if (what !== "the target gone") expect(document.activeElement === had).toBe(true);
      expect(click(document.body, 1, 41, true).defaultPrevented).toBe(true);
      expect(log).toEqual([]);
    });

    it.each(["mouseover", "mousemove", "mousedown", "focus", "mouseup", "click"])("is over at once when the page lets go of the finger at the `%s`", (when) => {
      const all = ["mouseover", "mousemove", "mousedown", "focus", "mouseup", "click", "dblclick"];
      const log: string[] = [];
      const fresh = document.createElement("button");
      let under: Element = button;
      vi.spyOn(document, "elementFromPoint").mockImplementation(() => under);
      for (const type of all) fresh.addEventListener(type, () => log.push(type));
      fresh.addEventListener(when, () => finger?.destroy());
      surface.addEventListener("touchend", () => {
        button.replaceWith(fresh);
        under = fresh;
      });
      finger = attachFinger(surface, { spot: false });
      real("pointerdown", { x: 10, y: 10, t: 0 });
      mouseDown(button, 2, 1, true);
      real("pointerup", { x: 10, y: 10, t: 40 });
      expect(log).toEqual(all.slice(0, all.indexOf(when) + 1));
    });

    it("says nothing more of a lift when the page lets go of the finger at the `pointerup`", () => {
      const log: string[] = [];
      for (const type of ["lostpointercapture", "pointerout", "pointerleave", "touchend", "mousedown"]) button.addEventListener(type, () => log.push(type));
      button.addEventListener("pointerup", (event) => event.isTrusted || finger?.destroy());
      finger = attachFinger(surface, { spot: false });
      real("pointerdown", { x: 10, y: 10, t: 0 });
      real("pointerup", { x: 10, y: 10, t: 40 });
      expect(log).toEqual([]);
    });

    it("tells of a drag that scrolls once that the pointer was taken, though the page stops the finger there", () => {
      const log: string[] = [];
      for (const type of ["pointercancel", "pointerout", "touchcancel"]) button.addEventListener(type, () => log.push(type));
      button.addEventListener("pointercancel", () => finger?.stop());
      finger = attachFinger(surface, { spot: false });
      real("pointerdown", { x: 10, y: 10, t: 0 });
      real("pointermove", { x: 10, y: 60, t: 16 });
      expect([...log].sort()).toEqual(["pointercancel", "pointerout", "touchcancel"]);
    });

    it("sends no pointer event of its own to what is beside the target", () => {
      const beside = document.createElement("div");
      document.body.append(beside);
      const log: string[] = [];
      for (const type of ["pointerover", "pointerenter", "pointermove", "pointerup", "pointerout", "pointerleave"]) for (const el of [beside, document.body]) el.addEventListener(type, (event) => event.isTrusted || event.target !== el || log.push(type));
      finger = attachFinger(surface, { spot: false });
      real("pointerdown", { x: 10, y: 10, t: 0 });
      button.remove();
      real("pointermove", { x: 14, y: 10, t: 16 }, beside);
      real("pointerup", { x: 14, y: 10, t: 32 }, beside);
      expect(log).toEqual([]);
    });

    it("leaves the focus where it is, when the page keeps it at a `mousedown` around the new element", () => {
      surface.addEventListener("mousedown", (event) => event.preventDefault());
      expect(tap("replaced", "pointerup").log).toEqual(["new mouseover", "new mousedown", "new mouseup", "new click"]);
      expect(document.activeElement === field()).toBe(true);
    });

    it("counts on, and ends a second tap with a `dblclick`", () => {
      expect(tap("replaced", "touchend", 2).log).toEqual(["new mouseover", "new mousedown 2", "new focus", "new mouseup 2", "new click 2", "new dblclick 2"]);
    });

    it("keeps the mouse's own events from a pressed element that is gone, as WebKit sends them there", () => {
      const log: string[] = [];
      lines(button, "old", log);
      finger = attachFinger(surface, { spot: false });
      real("pointerdown", { x: 10, y: 10, t: 0 });
      button.remove();
      expect(mouseDown(button, 1, 1, true).defaultPrevented).toBe(true);
      expect(log).toEqual([]);
      // One made by script is the page's.
      mouseDown(button, 1, 2);
      expect(log).toEqual(["old mousedown"]);
    });

    it("sends a disabled one neither mouse button nor click", () => {
      // By the `touchend`, what came at the `pointerup` is disabled.
      surface.addEventListener("touchend", () => surface.lastElementChild!.setAttribute("disabled", ""));
      expect(tap("covered", "pointerup").log).toEqual(["new mouseover"]);
    });

    it("tells what held the removed one that the pointer left", () => {
      const left: string[] = [];
      surface.addEventListener("pointerleave", () => left.push("surface"));
      tap("removed", "pointerup");
      expect(left).toEqual(["surface"]);
    });

    it("goes by the point of the press, when the finger wanders onto the next element before it lifts", () => {
      const log: string[] = [];
      const fresh = document.createElement("button");
      let here: Element = button;
      vi.spyOn(document, "elementFromPoint").mockImplementation((_x, y) => (y < 15 ? here : field()));
      for (const [el, id] of [[button, "old"], [fresh, "new"], [field(), "next"]] as const) lines(el, id, log);
      finger = attachFinger(surface, { spot: false });
      const wander = (): MouseEvent => {
        real("pointerdown", { x: 10, y: 10, t: 0 }, here);
        real("pointermove", { x: 10, y: 18, t: 16 }, here);
        real("pointerup", { x: 10, y: 18, t: 32 }, here);
        const own = click(here, 1, 33, true);
        vi.advanceTimersByTime(1);
        return own;
      };
      expect(wander().defaultPrevented).toBe(false);
      expect(log).toEqual(["old mouseover", "old mousedown", "old focus", "old mouseup", "old click"]);
      log.length = 0;
      surface.addEventListener(
        "touchend",
        () => {
          button.replaceWith(fresh);
          here = fresh;
        },
        { once: true },
      );
      expect(wander().defaultPrevented).toBe(true);
      expect(log).toEqual(["new mouseover", "new mousedown", "new focus", "new mouseup", "new click"]);
    });

    it.each(["moved", "hidden"])("keeps a pressed element that has only moved from under the point, and not one that is hidden: %s", (what) => {
      const log: string[] = [];
      let top = 0;
      vi.spyOn(button, "getBoundingClientRect").mockImplementation(() => new DOMRect(0, top, 100, 40));
      vi.spyOn(document, "elementFromPoint").mockImplementation((_x, y) => (what === "hidden" && top > 0 ? surface : y >= top && y < top + 40 ? button : surface));
      lines(button, "old", log);
      lines(surface, "surface", log);
      surface.addEventListener("touchend", () => (top = 4));
      finger = attachFinger(surface, { spot: false });
      real("pointerdown", { x: 10, y: 2, t: 0 });
      real("pointerup", { x: 10, y: 2, t: 40 });
      expect(click(button, 1, 41, true).defaultPrevented).toBe(what === "hidden");
      expect(log).toEqual(what === "moved" ? ["old mouseover", "old mousedown", "old focus", "old mouseup", "old click"] : ["surface mouseover", "surface mousedown", "surface mouseup", "surface click"]);
    });

    it.each(["pointerout", "pointerleave", "touchstart", "pointercancel"])("sends nothing more of a press that is given up when the page lets go of the finger at the `%s`", (when) => {
      const log: string[] = [];
      for (const type of ["touchstart", "pointercancel", "pointerout", "pointerleave", "touchcancel"]) button.addEventListener(type, () => log.push(type));
      let done = false;
      button.addEventListener(when, () => {
        if (done) return;
        done = true;
        finger?.destroy();
        log.push("destroyed");
      });
      finger = attachFinger(surface, { spot: false });
      real("pointerdown", { x: 10, y: 10, t: 0 });
      key(button, "Escape", 20);
      // Given up from within, a press that had only begun is told to have ended, once.
      expect(log.slice(log.indexOf("destroyed") + 1)).toEqual([]);
      expect(log.filter((type) => type === "touchcancel").length).toBe(when === "touchstart" ? 1 : 0);
    });

    it("stops between the boundary events too", () => {
      const log: string[] = [];
      for (const type of ["mouseover", "mouseenter", "mousemove"]) {
        surface.addEventListener(type, (event) => event.target === surface && log.push(`surface ${type}`));
        button.addEventListener(type, () => log.push(`old ${type}`));
      }
      button.addEventListener("mouseover", () => finger?.destroy());
      finger = attachFinger(surface, { spot: false });
      real("pointerdown", { x: 10, y: 10, t: 0 });
      real("pointerup", { x: 10, y: 10, t: 40 });
      expect(log).toEqual(["old mouseover"]);
    });

    it("leaves a press beside the target, right after a tap, its click", () => {
      const beside = document.createElement("button");
      document.body.append(beside);
      finger = attachFinger(surface, { spot: false });
      vi.spyOn(document, "elementFromPoint").mockImplementation(() => (button.isConnected ? button : surface));
      surface.addEventListener("touchend", () => button.remove());
      real("pointerdown", { x: 10, y: 10, t: 0 });
      real("pointerup", { x: 10, y: 10, t: 40 });
      real("pointerdown", { x: 300, y: 10, t: 41 }, beside);
      expect(click(beside, 1, 42, true).defaultPrevented).toBe(false);
    });

    it("leaves the click to the browser where the same element is still there, whatever a hit test calls it", () => {
      const { log, own } = tap("replaced", "never");
      expect(log).toEqual(["old mouseover", "old mousedown", "old focus", "old mouseup", "old click"]);
      expect(own.defaultPrevented).toBe(false);
      finger?.destroy();
      // An image map's area: the browser presses it, and a hit test finds the image.
      vi.spyOn(document, "elementFromPoint").mockImplementation(() => field());
      finger = attachFinger(surface, { spot: false });
      log.length = 0;
      real("pointerdown", { x: 10, y: 10, t: 100 });
      real("pointerup", { x: 10, y: 10, t: 140 });
      expect(click(button, 1, 141, true).defaultPrevented).toBe(false);
      expect(log).toEqual(["old mouseover", "old mousedown", "old mouseup", "old click"]);
    });
  });

  it("swallows the click of a drag in the same turn, and no other", () => {
    finger = attachFinger(surface, { spot: false });
    const drag = (): void => {
      real("pointerdown", { x: 10, y: 10, t: 0 });
      real("pointermove", { x: 10, y: 60, t: 16 });
      real("pointerup", { x: 10, y: 60, t: 32 });
    };
    drag();
    expect(click(button, 0, 33, true).defaultPrevented).toBe(false);
    expect(click(button, 1, 33).defaultPrevented).toBe(false);
    expect(click(button, 1, 33, true).defaultPrevented).toBe(true);
    drag();
    vi.advanceTimersByTime(1);
    expect(click(button, 1, 34, true).defaultPrevented).toBe(false);
  });

  it("listens on the window only while a press is under way", () => {
    finger = attachFinger(surface, { spot: false });
    expect(spy.active()).toHaveLength(0);
    real("pointerdown", { x: 10, y: 10, t: 0 });
    expect(spy.active().length).toBeGreaterThan(0);
    real("pointerup", { x: 10, y: 10, t: 40 });
    vi.advanceTimersByTime(1);
    expect(spy.active()).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([true, false])("leaves the first word on a press to the mouse swipe (finger first: %s)", (fingerFirst) => {
    const calls: string[] = [];
    const attachSwipe = (): (() => void) => attachMouseSwipe(surface, { sink: { onStart: () => calls.push("start"), onEnd: () => calls.push("end") } });
    let detach: () => void;
    if (fingerFirst) {
      finger = attachFinger(surface, { spot: false });
      detach = attachSwipe();
    } else {
      detach = attachSwipe();
      finger = attachFinger(surface, { spot: false });
    }
    real("pointerdown", { x: 100, y: 10, t: 0 });
    real("pointermove", { x: 40, y: 12, t: 16 });
    expect(calls).toEqual(["start"]);
    real("pointerup", { x: 40, y: 12, t: 32 });
    expect(calls).toEqual(["start", "end"]);
    // The page still hears one whole finger, and not that the browser took it over.
    expect(heard).toEqual(["pointerdown touch", "touchstart", "pointermove touch", "touchmove", "pointerup touch", "touchend"]);
    detach();
  });

  it.each([null, 13, 60])("gives a press up on Escape, moved or not (to y %s), and says so until the button is up", (y) => {
    finger = attachFinger(surface, { spot: false });
    expect(key(button, "Escape", 0).defaultPrevented).toBe(false);
    expect(finger.pressed).toBe(false);
    button.style.setProperty("touch-action", "none");
    real("pointerdown", { x: 10, y: 10, t: 0 });
    if (y !== null) real("pointermove", { x: 10, y, t: 16 });
    expect(finger.pressed).toBe(true);
    expect(key(button, "Escape", 20).defaultPrevented).toBe(true);
    expect(heard.slice(-2)).toEqual(["pointercancel touch", "touchcancel"]);
    expect(finger.pressed).toBe(true);
    // Given up once; the key is free again.
    expect(key(button, "Escape", 25).defaultPrevented).toBe(false);
    real("pointermove", { x: 10, y: 90, t: 32 });
    real("pointerup", { x: 10, y: 90, t: 40 });
    expect(click(button, 1, 41, true).defaultPrevented).toBe(true);
    expect(heard.at(-1)).toBe("touchcancel");
    expect(finger.pressed).toBe(false);
  });

  it.each([true, false])("gives a press up for the mouse swipe too, when Escape comes before it has decided (finger first: %s)", (fingerFirst) => {
    const calls: string[] = [];
    const attachSwipe = (): (() => void) => attachMouseSwipe(surface, { sink: { onStart: () => calls.push("start"), onEnd: () => calls.push("end") } });
    let detach = fingerFirst ? (): void => {} : attachSwipe();
    finger = attachFinger(surface, { spot: false });
    if (fingerFirst) detach = attachSwipe();
    const across = (): void => {
      for (const x of [70, 40]) real("pointermove", { x, y: 10, t: 40 });
      real("pointerup", { x: 40, y: 10, t: 60 });
      vi.advanceTimersByTime(1);
    };
    real("pointerdown", { x: 100, y: 10, t: 0 });
    // The finger marks the key as used; the swipe only drops its press.
    expect(key(button, "Escape", 20).defaultPrevented).toBe(true);
    across();
    expect(calls).toEqual([]);
    real("pointerdown", { x: 100, y: 10, t: 0 });
    across();
    expect(calls).toEqual(["start", "end"]);
    detach();
  });

  it.each([
    ["Escape", true],
    ["Escape", false],
    ["the way out of the window", true],
    ["the way out of the window", false],
  ])("cancels the page's touch at the moment %s gives the swipe up, not at the release (finger first: %s)", (how, fingerFirst) => {
    const calls: string[] = [];
    const attachSwipe = (): (() => void) => attachMouseSwipe(surface, { sink: { onStart: () => calls.push("start"), onEnd: () => calls.push("end"), onCancel: (e) => calls.push(e.reason) } });
    let detach = fingerFirst ? (): void => {} : attachSwipe();
    finger = attachFinger(surface, { spot: false });
    if (fingerFirst) detach = attachSwipe();
    real("pointerdown", { x: 100, y: 10, t: 0 });
    real("pointermove", { x: 40, y: 12, t: 16 });
    // Escape is held down: its release comes after the button's, or never.
    if (how === "Escape") key(button, "Escape", 20);
    else real("pointermove", { x: -5, y: 12, t: 20 });
    expect(calls).toEqual(["start", how === "Escape" ? "escape" : "leave-viewport"]);
    expect(heard.slice(-2)).toEqual(["pointercancel touch", "touchcancel"]);
    expect(finger.pressed).toBe(true);
    real("pointerup", { x: 40, y: 12, t: 32 });
    expect(heard.filter((type) => /touchend|pointerup/.test(type))).toEqual([]);
    expect(finger.pressed).toBe(false);
    expect(document.documentElement.hasAttribute("data-phone-sim-swiping")).toBe(false);
    vi.advanceTimersByTime(1);
    // And the next swipe is whole again, for both.
    heard.length = calls.length = 0;
    real("pointerdown", { x: 100, y: 10, t: 500 });
    real("pointermove", { x: 40, y: 12, t: 516 });
    real("pointerup", { x: 40, y: 12, t: 532 });
    expect([calls, heard.at(-1)]).toEqual([["start", "end"], "touchend"]);
    detach();
  });

  it.each(["detaches the swipe", "takes an overscroll lock", "gives one back"])("cancels the page's touch also when the swipe's onCancel %s", (what) => {
    let undo = what === "gives one back" ? lockOverscroll("x", document) : (): void => {};
    const onCancel = (): void => {
      if (what === "takes an overscroll lock") undo = lockOverscroll("x", document);
      else if (what === "gives one back") undo();
      else detach();
    };
    const detach = attachMouseSwipe(surface, { sink: { onCancel } });
    finger = attachFinger(surface, { spot: false });
    real("pointerdown", { x: 100, y: 10, t: 0 });
    real("pointermove", { x: 40, y: 12, t: 16 });
    key(button, "Escape", 20);
    real("pointerup", { x: 40, y: 12, t: 32 });
    expect(heard.filter((type) => /^touch/.test(type))).toEqual(["touchstart", "touchmove", "touchcancel"]);
    undo();
    detach();
  });

  it.each([true, false])("lets go of everything when the window is left with a second button still down (the first let go of before: %s)", (first) => {
    finger = attachFinger(surface, { spot: false });
    real("pointerdown", { x: 10, y: 10, t: 0 });
    real("pointermove", { x: 10, y: 10, t: 10, button: 2, buttons: 3 });
    if (first) real("pointermove", { x: 10, y: 10, t: 20, button: 0, buttons: 2 });
    vi.advanceTimersByTime(1);
    expect(spy.active().length).toBeGreaterThan(0);
    const focused = vi.spyOn(document, "hasFocus").mockReturnValue(false);
    // The page's own window: here it is another object than the global one.
    blurWindow(document.defaultView as unknown as Win, 30);
    vi.advanceTimersByTime(5);
    focused.mockRestore();
    expect([finger.pressed, spy.active().length, vi.getTimerCount()]).toEqual([false, 0, 0]);
    expect(real("pointerdown", { x: 1, y: 1, t: 100 }, document.body).defaultPrevented).toBe(false);
  });

  it.each([
    ["on the target", true, 2],
    ["on the target, the first button's release lost too", true, 3],
    ["beside it", false, 2],
  ])("leaves a new press of the second button to the mouse when its last release was lost: %s", (_, inside, left) => {
    finger = attachFinger(surface, { spot: false });
    real("pointerdown", { x: 10, y: 10, t: 0 });
    real("pointermove", { x: 10, y: 10, t: 10, button: 2, buttons: 3 });
    if (left === 2) real("pointermove", { x: 10, y: 10, t: 20, button: 0, buttons: 2 });
    vi.advanceTimersByTime(1);
    // No move in between: the first thing to be heard is the new press.
    const on = inside ? button : document.body;
    const got: string[] = [];
    const says = (event: Event): number => got.push(event.type);
    for (const type of ["pointerdown", "mousedown", "contextmenu"]) on.addEventListener(type, says);
    real("pointerdown", { x: 10, y: 10, t: 900, button: 2, buttons: 2 }, on);
    for (const type of ["mousedown", "contextmenu"]) {
      const event = new win.MouseEvent(type, { bubbles: true, cancelable: true, composed: true, button: 2, buttons: 2 });
      Object.defineProperty(event, "isTrusted", { value: true });
      on.dispatchEvent(event);
      expect([type, event.defaultPrevented]).toEqual([type, false]);
    }
    for (const type of ["pointerdown", "mousedown", "contextmenu"]) on.removeEventListener(type, says);
    expect(got).toEqual(["pointerdown", "mousedown", "contextmenu"]);
    vi.advanceTimersByTime(1);
    expect([finger.pressed, spy.active().length]).toEqual([false, 0]);
  });

  it("does not take the pointer's change of hands for the last button's release", () => {
    finger = attachFinger(surface, { spot: false });
    real("pointerdown", { x: 10, y: 10, t: 0 });
    real("pointermove", { x: 10, y: 10, t: 10, button: 2, buttons: 3 });
    // As WebKit sends them when the capture goes to another element: with no button in them.
    for (const type of ["pointerout", "pointerover"]) {
      const event = new win.PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 1, pointerType: "mouse", button: 0, buttons: 0 });
      Object.defineProperty(event, "isTrusted", { value: true });
      button.dispatchEvent(event);
    }
    vi.advanceTimersByTime(40);
    expect([finger.pressed, spy.active().length > 0]).toEqual([true, true]);
    real("pointermove", { x: 10, y: 10, t: 60, button: 0, buttons: 2 });
    expect([finger.pressed, click(button, 1, 61, true).defaultPrevented]).toEqual([false, true]);
    real("pointerup", { x: 10, y: 10, t: 90, button: 2, buttons: 0 });
    vi.advanceTimersByTime(1);
    expect(spy.active()).toHaveLength(0);
  });

  it("lets the first event through that says a second button's release was lost", () => {
    finger = attachFinger(surface, { spot: false });
    const beside: string[] = [];
    for (const type of ["pointermove", "pointerdown", "mousedown"]) document.body.addEventListener(type, () => beside.push(type));
    const lost = (): void => {
      real("pointerdown", { x: 10, y: 10, t: 0 });
      real("pointermove", { x: 10, y: 10, t: 10, button: 2, buttons: 3 });
      real("pointermove", { x: 10, y: 10, t: 20, button: 0, buttons: 2 });
      vi.advanceTimersByTime(1);
      beside.length = 0;
    };
    lost();
    real("pointermove", { x: 300, y: 300, t: 900, buttons: 0 }, document.body);
    expect(beside).toEqual(["pointermove"]);
    lost();
    real("pointerdown", { x: 300, y: 300, t: 900 }, document.body);
    const down = new win.MouseEvent("mousedown", { bubbles: true, cancelable: true, composed: true, button: 0, buttons: 1 });
    Object.defineProperty(down, "isTrusted", { value: true });
    document.body.dispatchEvent(down);
    expect([beside, down.defaultPrevented]).toEqual([["pointerdown", "mousedown"], false]);
    expect(spy.active()).toHaveLength(0);
  });

  it("gives a press up when another button goes down, and keeps that button and its menu from the page", () => {
    finger = attachFinger(surface, { spot: false });
    const others: string[] = [];
    for (const type of ["mousedown", "contextmenu", "auxclick"]) button.addEventListener(type, () => others.push(type));
    const mouse = (type: string, buttons: number): MouseEvent => {
      const event = new win.MouseEvent(type, { bubbles: true, cancelable: true, composed: true, button: 2, buttons });
      Object.defineProperty(event, "isTrusted", { value: true });
      button.dispatchEvent(event);
      return event;
    };
    real("pointerdown", { x: 10, y: 10, t: 0 });
    real("pointermove", { x: 10, y: 10, t: 10, button: 2, buttons: 3 });
    expect(heard).toEqual(["pointerdown touch", "touchstart", "pointercancel touch", "touchcancel"]);
    mouse("mousedown", 3);
    expect(mouse("contextmenu", 3).defaultPrevented).toBe(true);
    // The finger's button first: the other one is still down, however long.
    real("pointermove", { x: 10, y: 10, t: 20, button: 0, buttons: 2 });
    expect(finger.pressed).toBe(false);
    vi.advanceTimersByTime(500);
    real("pointerup", { x: 10, y: 10, t: 600, button: 2, buttons: 0 });
    mouse("auxclick", 0);
    expect(mouse("contextmenu", 0).defaultPrevented).toBe(true);
    expect([heard.length, others]).toEqual([4, []]);
    vi.advanceTimersByTime(1);
    expect(spy.active()).toHaveLength(0);
    expect(mouse("contextmenu", 0).defaultPrevented).toBe(false);
  });

  it.each(["pen", "touch"])("ends the mouse's press when a real one comes down (%s)", (pointerType) => {
    finger = attachFinger(surface, { spot: false });
    real("pointerdown", { x: 10, y: 10, t: 0 });
    real("pointerdown", { x: 30, y: 30, t: 10, pointerType, pointerId: 9 }, document.body);
    expect(heard).toEqual(["pointerdown touch", "touchstart", "pointercancel touch", "touchcancel"]);
    expect(finger.pressed).toBe(true);
    real("pointermove", { x: 10, y: 10, t: 15 });
    real("pointerup", { x: 10, y: 10, t: 20 });
    expect(finger.pressed).toBe(false);
  });

  it("is pressed until the button is up, also after stop() and without its element; not for the mouse's own presses", () => {
    finger = attachFinger(surface, { spot: false });
    real("pointerdown", { x: 1, y: 1, t: 0 }, document.querySelector("#field")!);
    expect(finger.pressed).toBe(false);
    real("pointerup", { x: 1, y: 1, t: 1 }, document.querySelector("#field")!);
    real("pointerdown", { x: 1, y: 1, t: 2, button: 2, buttons: 2 });
    expect(finger.pressed).toBe(false);
    real("pointerup", { x: 1, y: 1, t: 3, button: 2 });
    real("pointerdown", { x: 10, y: 10, t: 4 });
    finger.stop();
    expect(finger.pressed).toBe(true);
    button.remove();
    expect(finger.pressed).toBe(true);
    real("pointerup", { x: 10, y: 10, t: 9 }, document.body);
    expect(finger.pressed).toBe(false);
  });

  it("leaves fields, other buttons, pens, real fingers and events made by script as they are", () => {
    finger = attachFinger(surface, { spot: false });
    const field = document.querySelector("#field")!;
    expect(real("pointerdown", { x: 1, y: 1, t: 0 }, field).pointerType).toBe("mouse");
    real("pointerup", { x: 1, y: 1, t: 1 }, field);
    expect(real("pointerdown", { x: 1, y: 1, t: 2, button: 2, buttons: 2 }).pointerType).toBe("mouse");
    real("pointerdown", { x: 1, y: 1, t: 3, pointerType: "pen", pointerId: 7 });
    real("pointerdown", { x: 1, y: 1, t: 4, pointerType: "touch", pointerId: 8 });
    pointer(button, "pointerdown", { x: 1, y: 1, t: 5 });
    expect(heard).toEqual(["pointerdown mouse", "pointerdown pen", "pointerdown touch", "pointerdown mouse"]);
  });

  it("ends a press whose release was lost, with no click", () => {
    finger = attachFinger(surface, { spot: false });
    real("pointerdown", { x: 10, y: 10, t: 0 });
    real("pointermove", { x: 12, y: 10, t: 500, buttons: 0 });
    expect(heard).toEqual(["pointerdown touch", "touchstart", "pointercancel touch", "touchcancel"]);
    vi.advanceTimersByTime(1);
    expect(spy.active()).toHaveLength(0);
  });

  it("stops, and lets go for good, twice", () => {
    finger = attachFinger(surface);
    real("pointermove", { x: 10, y: 10, t: 0, buttons: 0 });
    expect(document.querySelector("phone-sim-finger")).not.toBeNull();
    expect(surface.hasAttribute("data-phone-sim-finger")).toBe(true);
    finger.stop();
    expect(surface.hasAttribute("data-phone-sim-finger")).toBe(false);
    real("pointerdown", { x: 10, y: 10, t: 0 });
    finger.destroy();
    finger.destroy();
    finger.stop();
    expect(document.querySelector("phone-sim-finger")).toBeNull();
    expect(spy.active()).toHaveLength(0);
    heard.length = 0;
    real("pointerdown", { x: 10, y: 10, t: 0 });
    expect(heard).toEqual(["pointerdown mouse"]);
  });

  it("asks the frame around it where the glass is, whenever that comes or goes; an own toLocal is the stronger", () => {
    const root = document.createElement("div");
    surface.replaceWith(root);
    root.append(surface);
    finger = attachFinger(surface, { spot: false });
    /** Whether a press is the finger's: off the glass it stays the mouse's. */
    const taken = (): boolean => {
      const event = real("pointerdown", { x: 10, y: 10, t: 0 });
      real("pointerup", { x: 10, y: 10, t: 10 });
      vi.advanceTimersByTime(1);
      return event.pointerType === "touch";
    };
    expect(taken()).toBe(true);
    linkFrame(root, { weight: "3d", toLocal: () => null });
    expect(taken()).toBe(false);
    linkFrame(root, { weight: "3d", toLocal: (x, y) => ({ x, y, pane: "main" }) });
    expect(taken()).toBe(true);
    linkFrame(root, { weight: "light" });
    expect(taken()).toBe(true);
    linkFrame(root, { weight: "3d", toLocal: () => null });
    finger.destroy();
    finger = attachFinger(surface, { spot: false, toLocal: (x, y) => ({ x, y }) });
    expect(taken()).toBe(true);
    finger.destroy();
    // The frame's own root is inside its frame too.
    finger = attachFinger(root, { spot: false });
    expect(taken()).toBe(false);
    linkFrame(root, null);
    expect(taken()).toBe(true);
  });

  it("is safe on a window it may not read", () => {
    const barred = new Proxy({} as Window, {
      get() {
        throw new Error("another origin");
      },
    });
    const none = attachFinger(barred);
    none.stop();
    none.destroy();
    none.destroy();
  });
});

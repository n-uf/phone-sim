// @vitest-environment happy-dom
// The finger's bookkeeping, with events made to look like the browser's own: what the page hears of a tap, whom a press
// belongs to, what is listened on, and letting go. Scrolling, focus and real clicks need a browser:
// `playground/scripts/touch-compare.mjs`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attachMouseSwipe } from "../src/dom.js";
import { attachFinger, type Finger } from "../src/touch.js";
import { click, key, pointer, spyListeners, type PointerInit, type Win } from "./helpers/pointer.js";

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

  it("ends a drag on Escape, marked as used, and leaves the key alone otherwise", () => {
    finger = attachFinger(surface, { spot: false });
    expect(key(button, "Escape", 0).defaultPrevented).toBe(false);
    real("pointerdown", { x: 10, y: 10, t: 0 });
    expect(key(button, "Escape", 1).defaultPrevented).toBe(false);
    button.style.setProperty("touch-action", "none");
    real("pointermove", { x: 10, y: 60, t: 16 });
    expect(key(button, "Escape", 20).defaultPrevented).toBe(true);
    expect(heard.at(-1)).toBe("touchcancel");
    real("pointermove", { x: 10, y: 90, t: 32 });
    real("pointerup", { x: 10, y: 90, t: 40 });
    expect(heard.at(-1)).toBe("touchcancel");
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

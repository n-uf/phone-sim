// @vitest-environment happy-dom
// Which pressed elements a swipe's events go to: those below the surface in the composed tree. A pager in an open
// shadow root under the surface hears the whole swipe. A pressed element slotted into the surface from a closed host,
// moved mid-swipe to another slot or out of every slot, is skipped for the slotted pager still under the surface, so
// the pager hears the swipe end (or its cancel when the host leaves the page) and comes back to idle.
import { pagedSwipeOn, type PagedSwipeOn } from "@n-uf/motion/browser";
import { createFakeClock } from "@n-uf/motion/clock";
import { afterEach, describe, expect, it } from "vitest";
import { attachMouseSwipe, composeSinks } from "../src/dom.js";
import { inComposedSubtree } from "../src/dom/composed.js";
import { clearClickSwallow } from "../src/dom/swallow.js";
import { motionSwipeSink } from "../src/motion.js";
import { pointer, recordingSink, type Win } from "./helpers/pointer.js";

const win = document.defaultView as unknown as Win;

afterEach(() => {
  clearClickSwallow(win);
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("data-phone-sim-swiping");
});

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

describe("a pager in a shadow root under the surface", () => {
  for (const mode of ["open", "closed"] as const) {
    it(`${mode} root: the pager hears the swipe's start, moves and end, and pages`, () => {
      document.body.innerHTML = `<div id="surface"><div id="inner-host"></div></div>`;
      const surface = document.getElementById("surface") as HTMLElement;
      const root = (document.getElementById("inner-host") as HTMLElement).attachShadow({ mode });
      root.innerHTML = `<div id="pager"><span id="card">pane</span></div>`;
      const card = root.getElementById("card") as HTMLElement;
      const { pager, phases, heard } = pagerOn(root.getElementById("pager") as HTMLElement);
      const rec = recordingSink(() => 0);
      const detach = attachMouseSwipe(surface, { sink: composeSinks(motionSwipeSink(), rec.sink) });
      pointer(card, "pointerdown", { x: 400, y: 300, t: 0 });
      pointer(card, "pointermove", { x: 380, y: 300, t: 16 });
      pointer(card, "pointermove", { x: 340, y: 300, t: 32 });
      expect(pager.swipe.peek().phase).toBe("tracking");
      pointer(card, "pointerup", { x: 300, y: 300, t: 48, buttons: 0 });
      expect(heard[0]).toBe("mouse-start");
      expect(heard.filter((h) => h === "mouse-move").length).toBeGreaterThan(0);
      expect(heard.at(-1)).toBe("mouse-end");
      expect(rec.calls[0]).toMatchObject({ kind: "start", target: card });
      expect(pager.swipe.peek().phase).toBe("idle");
      expect(phases.slice(-3)).toEqual(["tracking", "settling", "idle"]);
      pager.dispose();
      detach();
    });
  }
});

describe("a pressed element slotted into the surface, moved mid-swipe", () => {
  /** document > host (closed root: [slot "out"], surface > [default slot]) > pager > card. */
  function slottedPager(): { host: HTMLElement; root: ShadowRoot; surface: HTMLElement; pagerEl: HTMLElement; card: HTMLElement; slot: HTMLSlotElement } {
    document.body.innerHTML = `<div id="host"><div id="pager"><span id="card">pane</span></div></div>`;
    const host = document.getElementById("host") as HTMLElement;
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = `<slot name="out"></slot><div id="surface"><slot id="in"></slot></div>`;
    return {
      host,
      root,
      surface: root.getElementById("surface") as HTMLElement,
      pagerEl: document.getElementById("pager") as HTMLElement,
      card: document.getElementById("card") as HTMLElement,
      slot: root.getElementById("in") as HTMLSlotElement,
    };
  }

  // happy-dom routes no event through a slot, so the press is given the path a browser gives it.
  function pressThrough(surface: HTMLElement, path: EventTarget[]): void {
    const event = new win.PointerEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, clientX: 400, clientY: 300, pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, buttons: 1 });
    Object.defineProperty(event, "composedPath", { value: () => path });
    Object.defineProperty(event, "timeStamp", { value: 0 });
    surface.dispatchEvent(event);
  }

  it("the slotted pager is below the surface; the card moved to another slot or out of every slot is not", () => {
    const s = slottedPager();
    expect(inComposedSubtree(s.card, s.surface)).toBe(true);
    expect(inComposedSubtree(s.pagerEl, s.surface)).toBe(true);
    s.card.slot = "out";
    s.host.append(s.card);
    expect(inComposedSubtree(s.card, s.surface)).toBe(false);
    s.card.slot = "nowhere";
    expect(inComposedSubtree(s.card, s.surface)).toBe(false);
    expect(inComposedSubtree(s.host, s.surface)).toBe(false);
  });

  for (const [name, slotName] of [
    ["to another slot outside the surface", "out"],
    ["out of every slot under the same host", "nowhere"],
  ] as const) {
    it(`moved ${name}: the events go to the slotted pager, which hears the end and is idle`, () => {
      const s = slottedPager();
      const { pager, heard } = pagerOn(s.pagerEl);
      const rec = recordingSink(() => 0);
      const detach = attachMouseSwipe(s.surface, { sink: composeSinks(motionSwipeSink(), rec.sink) });
      pressThrough(s.surface, [s.card, s.pagerEl, s.slot, s.surface, s.root, s.host, document.body, document.documentElement, document, win]);
      pointer(document, "pointermove", { x: 380, y: 300, t: 16 });
      pointer(document, "pointermove", { x: 360, y: 300, t: 32 });
      expect(rec.calls[0]).toMatchObject({ kind: "start", target: s.card });
      s.card.slot = slotName;
      s.host.append(s.card);
      pointer(document, "pointermove", { x: 340, y: 300, t: 48 });
      expect(rec.calls.at(-1)).toMatchObject({ kind: "move", target: s.pagerEl });
      expect(pager.swipe.peek().phase).toBe("tracking");
      pointer(document, "pointerup", { x: 300, y: 300, t: 64, buttons: 0 });
      expect(heard.at(-1)).toBe("mouse-end");
      expect(pager.swipe.peek().phase).toBe("idle");
      pager.dispose();
      detach();
    });

    it(`moved ${name}, then the host taken out and the swipe torn down: the pager hears the cancel and is idle`, () => {
      const s = slottedPager();
      const { pager, heard } = pagerOn(s.pagerEl);
      const detach = attachMouseSwipe(s.surface, { sink: motionSwipeSink() });
      pressThrough(s.surface, [s.card, s.pagerEl, s.slot, s.surface, s.root, s.host, document.body, document.documentElement, document, win]);
      pointer(document, "pointermove", { x: 380, y: 300, t: 16 });
      pointer(document, "pointermove", { x: 360, y: 300, t: 32 });
      s.card.slot = slotName;
      s.host.append(s.card);
      s.host.remove();
      detach();
      expect(heard.at(-1)).toBe("cancel");
      expect(pager.swipe.peek().phase).toBe("idle");
      pager.dispose();
    });
  }
});

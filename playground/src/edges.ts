// Edge cases for the browser spec: landscape chrome under a swipe, narrow frames, sibling swipe surfaces and their
// click guard, the guard's claims (nested surfaces, two bindings on one element, open and closed shadow roots), and a
// scaled list with scrollbar gutters on both edges. The spec reads `window.phoneSimEdges`.
import "@n-uf/phone-sim/styles.css";
import "@n-uf/phone-sim/element/register";
import { attachMouseSwipe, type MouseSwipeSink } from "@n-uf/phone-sim/dom";
import type { PhoneSimElement } from "@n-uf/phone-sim/element";

const recorder = (calls: string[]): MouseSwipeSink => ({
  onStart: () => calls.push("start"),
  onMove: () => calls.push("move"),
  onEnd: () => calls.push("end"),
  onCancel: (e) => calls.push(`cancel:${e.reason}`),
});

const byId = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

const landscapeCalls: string[] = [];
byId<PhoneSimElement>("landscape").sink = recorder(landscapeCalls);

const aCalls: string[] = [];
const bCalls: string[] = [];
attachMouseSwipe(byId("surface-a"), { sink: recorder(aCalls) });
attachMouseSwipe(byId("surface-b"), { sink: recorder(bCalls) });

/** Every click that reaches the page's content: its target and its count (`detail`). */
const clicks: Array<{ readonly target: string; readonly detail: number }> = [];
byId("common").addEventListener("click", (event) => {
  clicks.push({ target: (event.target as Element).id, detail: event.detail });
});

const gutterCalls: string[] = [];
attachMouseSwipe(byId("gutter-surface"), { sink: recorder(gutterCalls), getScale: () => 0.8 });

// Click-guard claims: nested surfaces and two bindings on one element, where one binding detaches inside its onEnd,
// and surfaces inside an open and a closed shadow root. Every click on their buttons is counted.
const claimCalls: string[] = [];
const claimClicks: Array<{ readonly target: string; readonly detail: number }> = [];
const countClicks = (element: Element, name: string): void => {
  element.addEventListener("click", (event) => claimClicks.push({ target: name, detail: (event as MouseEvent).detail }));
};
const ending = (name: string, inEnd: () => void): MouseSwipeSink => ({
  onStart: () => claimCalls.push(`${name}:start`),
  onEnd: () => {
    claimCalls.push(`${name}:end`);
    inEnd();
  },
  onCancel: (e) => claimCalls.push(`${name}:cancel:${e.reason}`),
});

attachMouseSwipe(byId("nest-outer"), { sink: ending("nest-outer", () => {}) });
const stopNestInner = attachMouseSwipe(byId("nest-inner"), { sink: ending("nest-inner", () => stopNestInner()) });
countClicks(byId("nest-button"), "nest-button");

attachMouseSwipe(byId("same-surface"), { sink: ending("same-first", () => {}) });
const stopSameSecond = attachMouseSwipe(byId("same-surface"), { sink: ending("same-second", () => stopSameSecond()) });
countClicks(byId("same-button"), "same-button");

/** A swipe surface with a wide button, and a sibling button, in a shadow root of `mode` on `#<mode>-host`. */
function shadowScene(mode: ShadowRootMode): { readonly surface: HTMLElement; readonly drag: HTMLElement; readonly sibling: HTMLElement } {
  const root = byId(`${mode}-host`).attachShadow({ mode });
  root.innerHTML = `<style>.surface { padding: 16px; background: #fff; } .wide { display: block; width: 360px; height: 48px; }</style><div class="surface"><button class="wide" type="button">In a ${mode} shadow root: drag me</button></div><button class="sibling" type="button">Sibling in the ${mode} root</button>`;
  const surface = root.querySelector(".surface") as HTMLElement;
  const drag = root.querySelector(".wide") as HTMLElement;
  const sibling = root.querySelector(".sibling") as HTMLElement;
  attachMouseSwipe(surface, { sink: ending(`${mode}-surface`, () => {}) });
  countClicks(drag, `${mode}-drag`);
  countClicks(sibling, `${mode}-sibling`);
  return { surface, drag, sibling };
}
const shadows = { open: shadowScene("open"), closed: shadowScene("closed") };
countClicks(byId("closed-outside"), "closed-outside");

const box = (element: Element): { x: number; y: number; width: number; height: number } => {
  const r = element.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
};

Object.assign(window, {
  phoneSimEdges: {
    landscapeCalls,
    aCalls,
    bCalls,
    clicks,
    gutterCalls,
    claimCalls,
    claimClicks,
    /** The box of a shadow scene's part (a closed root's elements are out of the spec's reach). */
    shadowBox: (mode: ShadowRootMode, part: "drag" | "sibling") => box(shadows[mode][part]),
    /** At the next release on `mode`'s surface, a counted click from script on `target`, before the browser's own. */
    clickOnRelease: (mode: ShadowRootMode, target: "sibling" | "outside") => {
      const element = target === "sibling" ? shadows[mode].sibling : byId("closed-outside");
      shadows[mode].surface.addEventListener("pointerup", () => element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, detail: 1 })), { once: true });
    },
  },
});

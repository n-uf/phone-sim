// Edge cases for the browser spec: landscape chrome under a swipe, narrow frames, sibling swipe surfaces and their
// click guard, the guard's claims (nested surfaces, two bindings on one element, open and closed shadow roots), the
// lifecycle of a press (two bindings sharing a composed sink, a surface in an open root inside a closed one, slotted
// buttons, a release on a closed root's direct child, frames and hosts removed or put back mid-swipe, a pressed
// element moved out of its surface) and a scaled list with scrollbar gutters on both edges. The spec reads
// `window.phoneSimEdges`.
import "@n-uf/phone-sim/styles.css";
import "@n-uf/phone-sim/element/register";
import { createBrowserClock, pagedSwipeOn } from "@n-uf/motion/browser";
import { attachMouseSwipe, composeSinks, type MouseSwipeSink } from "@n-uf/phone-sim/dom";
import type { PhoneSimElement } from "@n-uf/phone-sim/element";
import { motionSwipeSink } from "@n-uf/phone-sim/motion";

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

// The lifecycle of a press. Every click and submit in the section is counted by target.
const lifeCalls: string[] = [];
const lifeClicks: string[] = [];
let submits = 0;
const countLifeClicks = (element: EventTarget, name: string): void => {
  element.addEventListener("click", (event) => lifeClicks.push(`${name}:${(event as MouseEvent).detail}`));
};
const named = (name: string): MouseSwipeSink => ({
  onStart: () => lifeCalls.push(`${name}:start`),
  onEnd: () => lifeCalls.push(`${name}:end`),
  onCancel: (e) => lifeCalls.push(`${name}:cancel:${e.reason}`),
});

// Two bindings on one surface, one committing at 20 px and one at 200 px, sharing one composed sink.
const dual = composeSinks(named("dual-a"), named("dual-b"));
attachMouseSwipe(byId("dual-surface"), { sink: dual, minCommitPx: 20 });
attachMouseSwipe(byId("dual-surface"), { sink: dual, minCommitPx: 200 });

// A surface in an open root inside a closed one, with a sibling button in each root.
const oicOuter = byId("oic-host").attachShadow({ mode: "closed" });
oicOuter.innerHTML = `<style>.sibling { margin-top: 8px; }</style><div class="inner-host"></div><button class="sibling" type="button">Sibling in the closed root</button>`;
const oicInner = (oicOuter.querySelector(".inner-host") as HTMLElement).attachShadow({ mode: "open" });
oicInner.innerHTML = `<style>.surface { padding: 16px; background: #fff; } .wide { display: block; width: 360px; height: 48px; }</style><div class="surface"><button class="wide" type="button">Open root in a closed one: drag me</button></div><button class="sibling" type="button">Sibling in the open root</button>`;
const oic = {
  surface: oicInner.querySelector(".surface") as HTMLElement,
  drag: oicInner.querySelector(".wide") as HTMLElement,
  outerSibling: oicOuter.querySelector(".sibling") as HTMLElement,
  innerSibling: oicInner.querySelector(".sibling") as HTMLElement,
};
attachMouseSwipe(oic.surface, { sink: named("oic") });
countLifeClicks(oic.drag, "oic-drag");
countLifeClicks(oic.outerSibling, "oic-outer-sibling");
countLifeClicks(oic.innerSibling, "oic-inner-sibling");

// A closed root whose surface shows its host's slotted submit button; another light-DOM child goes to a slot beside it.
const slotRoot = byId("slot-host").attachShadow({ mode: "closed" });
slotRoot.innerHTML = `<style>:host { display: flex; align-items: center; } ::slotted([slot="out"]) { width: 140px; height: 48px; } .surface { padding: 16px; background: #fff; }</style><slot name="out"></slot><div class="surface"><slot></slot></div>`;
attachMouseSwipe(slotRoot.querySelector(".surface") as HTMLElement, { sink: named("slot") });
byId("slot-form").addEventListener("submit", (event) => {
  event.preventDefault();
  submits += 1;
});
countLifeClicks(byId("slot-host"), "slot-host");

// A closed root with the surface and a sibling button right under it, side by side.
const directHost = byId("direct-host");
const directRoot = directHost.attachShadow({ mode: "closed" });
directRoot.innerHTML = `<style>:host { display: flex; align-items: center; } .sibling { width: 140px; height: 48px; } .surface { padding: 16px; background: #fff; } .wide { display: block; width: 360px; height: 48px; }</style><button class="sibling" type="button">Sibling</button><div class="surface"><button class="wide" type="button">Direct child: drag me</button></div>`;
const direct = { surface: directRoot.querySelector(".surface") as HTMLElement, drag: directRoot.querySelector(".wide") as HTMLElement, sibling: directRoot.querySelector(".sibling") as HTMLElement };
attachMouseSwipe(direct.surface, { sink: named("direct") });
countLifeClicks(directHost, "direct-host");
countLifeClicks(direct.sibling, "direct-sibling");

/** A pager whose settles finish at once: the swipe-mouse events it hears and its phase now. */
function lifePager(element: HTMLElement): { readonly heard: string[]; readonly phase: () => string } {
  const pager = pagedSwipeOn(element, { clock: createBrowserClock(), mouse: true });
  const heard: string[] = [];
  element.addEventListener("swipe-mouse", (event) => heard.push((event as CustomEvent<{ type: string }>).detail.type));
  pager.swipe.subscribe((next, previous) => {
    if (next.phase === "settling" && previous.phase !== "settling") setTimeout(() => pager.swipe.send({ type: "settled" }), 0);
  });
  pager.swipe.send({ type: "context", hasPrev: true, hasNext: true });
  return { heard, phase: () => pager.swipe.peek().phase };
}

// A closed shadow host whose surface shows a slotted pager; the host is taken out mid-swipe, as its component would.
const slotPagerHost = byId("slot-pager-host");
const slotPagerRoot = slotPagerHost.attachShadow({ mode: "closed" });
slotPagerRoot.innerHTML = `<div class="surface"><slot></slot></div>`;
const slotPager = lifePager(byId("slot-pager"));
let removeSlotHost = false;
let stopSlotPager: () => void = () => {};
const bindSlotPager = (): void => {
  stopSlotPager = attachMouseSwipe(slotPagerRoot.querySelector(".surface") as HTMLElement, {
    sink: composeSinks(motionSwipeSink(), {
      onMove: () => {
        if (!removeSlotHost) return;
        removeSlotHost = false;
        slotPagerHost.remove();
        stopSlotPager();
      },
    }),
  });
};
bindSlotPager();

// A pager in a <phone-sim>: the frame removed inside a move, the pressed card's holder moved out mid-swipe, or the
// frame put back inside the teardown cancel its removal causes.
const lifePhone = byId<PhoneSimElement>("life-phone");
const lifeStage = byId("life-stage");
const lifeHolder = byId("life-holder");
const framePager = lifePager(byId("life-pager"));
let lifeMode: "none" | "remove-in-move" | "reparent-in-move" | "reappend-in-teardown" = "none";
lifePhone.sink = composeSinks(
  motionSwipeSink(),
  {
    onMove: () => {
      if (lifeMode === "remove-in-move") {
        lifeMode = "none";
        lifePhone.remove();
      } else if (lifeMode === "reparent-in-move") {
        lifeMode = "none";
        document.body.append(lifeHolder);
      }
    },
    onCancel: (e) => {
      if (e.reason !== "teardown" || lifeMode !== "reappend-in-teardown") return;
      lifeMode = "none";
      lifeStage.append(lifePhone);
    },
  },
  named("life"),
);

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
    lifeCalls,
    lifeClicks,
    submits: () => submits,
    /** The box of an element of the lifecycle section, closed roots' included. */
    lifeBox: (part: "oic-drag" | "direct-drag" | "direct-sibling" | "slot-pager") =>
      box({ "oic-drag": oic.drag, "direct-drag": direct.drag, "direct-sibling": direct.sibling, "slot-pager": byId("slot-pager") }[part]),
    /** At the next release on the open-in-closed surface, a counted click from script on a sibling, before the browser's own. */
    oicClickOnRelease: (which: "outer" | "inner") => {
      const element = which === "outer" ? oic.outerSibling : oic.innerSibling;
      oic.surface.addEventListener("pointerup", () => element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, detail: 1 })), { once: true });
    },
    slotPager: { heard: slotPager.heard, phase: slotPager.phase },
    removeSlotHostInMove: () => {
      removeSlotHost = true;
    },
    restoreSlotHost: () => {
      byId("slot-pager-stage").append(slotPagerHost);
      bindSlotPager();
    },
    framePager: { heard: framePager.heard, phase: framePager.phase },
    setLifeMode: (mode: typeof lifeMode) => {
      lifeMode = mode;
    },
    restoreLife: () => {
      if (!lifePhone.isConnected) lifeStage.append(lifePhone);
      if (lifeHolder.parentElement !== byId("life-pager")) byId("life-pager").append(lifeHolder);
    },
    lifeState: () => ({
      connected: lifePhone.isConnected,
      swipeMark: lifePhone.hasAttribute("data-phone-sim-swipe"),
      overscroll: document.documentElement.getAttribute("data-phone-sim-overscroll"),
      swiping: document.documentElement.hasAttribute("data-phone-sim-swiping"),
    }),
  },
});

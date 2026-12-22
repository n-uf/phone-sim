// Edge cases for the browser spec: landscape chrome under a swipe, narrow frames, sibling swipe surfaces and their
// click guard, the guard's claims (nested surfaces, two bindings on one element, open and closed shadow roots), the
// lifecycle of a press (two bindings sharing a composed sink, a surface in an open root inside a closed one, slotted
// buttons, a release on a closed root's direct child, frames and hosts removed or put back mid-swipe, a pressed
// element moved out of its surface), the click guard's host settled from the release (clicks made while the sink
// hears the end, a stopped release, another pointer let go meanwhile), the click guard against a sink that throws,
// lays the page out again or keeps it busy, and a shadow host holding the pointer, concurrent bindings and script
// input during a real release (pointer events sharing the real pointer's id too), a real click and a script drag's
// click in shadow roots, a release that cannot be read for one binding, a form whose controls shadow its own members
// (focused at the press too), where a swipe's events go (a slotted pressed card moved to another slot or out of every
// slot, a pager in a shadow root under the surface) and a scaled list with scrollbar gutters on both edges. The spec
// reads `window.phoneSimEdges`.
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

// The click guard's host, settled from the release: a submit button in a form on a surface in an open root inside a
// closed one, with a sibling button in each root. For the next release, a counted click on a sibling can be made
// inside the sink's onEnd or a short drag's onCancel, inside the onEnd of a second binding on the surface or on the
// form, or at the mouseup after it; a page listener can stop the release at the document, the inner host or the
// closed root's sibling; the submit button can capture the pointer at its press; and another pointer can be let go on
// the submit button. The outer host can be laid out as `display: contents`, or smaller than what it holds, which
// then overflows it. A click made by script is counted with a `:script` mark.
const guardOuter = byId("guard-host").attachShadow({ mode: "closed" });
guardOuter.innerHTML = `<style>:host { display: flex; align-items: center; gap: 16px; } .sibling { width: 140px; height: 48px; }</style><div class="inner-host"></div><button class="sibling" type="button">Sibling in the closed root</button>`;
const guardInnerHost = guardOuter.querySelector(".inner-host") as HTMLElement;
const guardInner = guardInnerHost.attachShadow({ mode: "open" });
guardInner.innerHTML = `<style>:host { display: flex; align-items: center; gap: 16px; } .surface { padding: 16px; background: #fff; } form { margin: 0; } .wide { display: block; width: 360px; height: 48px; } .sibling { width: 140px; height: 48px; }</style><div class="surface"><form><button class="wide" type="submit">Submit in an open root in a closed one: drag me</button></form></div><button class="sibling" type="button">Sibling in the open root</button>`;
const guard = {
  host: byId("guard-host"),
  surface: guardInner.querySelector(".surface") as HTMLElement,
  submit: guardInner.querySelector(".wide") as HTMLElement,
  outerSibling: guardOuter.querySelector(".sibling") as HTMLElement,
  innerSibling: guardInner.querySelector(".sibling") as HTMLElement,
};
const guardCalls: string[] = [];
const guardClicks: string[] = [];
let guardSubmits = 0;
(guardInner.querySelector("form") as HTMLFormElement).addEventListener("submit", (event) => {
  event.preventDefault();
  guardSubmits += 1;
});
for (const [element, name] of [
  [guard.host, "host"],
  [guard.outerSibling, "outer-sibling"],
  [guard.innerSibling, "inner-sibling"],
  [guard.submit, "submit"],
] as const) {
  element.addEventListener("click", (event) => guardClicks.push(`${name}:${(event as MouseEvent).detail}${event.isTrusted ? "" : ":script"}`));
}

interface GuardPlan {
  /**
   * A counted click on this sibling, made inside the sink's onEnd or short-drag onCancel, inside the second binding's
   * onEnd, or at the mouseup.
   */
  readonly click?: { readonly on: "outer" | "inner"; readonly when: "end" | "cancel" | "second-end" | "mouseup" };
  /** Where a page listener stops the release. */
  readonly stopAt?: "document" | "inner-host" | "outer-sibling";
  /** The submit button captures the pointer at its press. */
  readonly capture?: boolean;
  /** A second binding for this swipe only, on the surface itself or on the form inside it. */
  readonly secondBinding?: "surface" | "form";
  /** Another pointer let go on the submit button at the mouseup. */
  readonly second?: "pen" | "touch" | "mouse";
}
let guardPlan: GuardPlan = {};
const countedClick = (on: "outer" | "inner"): void => {
  (on === "outer" ? guard.outerSibling : guard.innerSibling).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, detail: 1 }));
};
const SECOND_POINTERS = {
  pen: { pointerType: "pen", pointerId: 21, isPrimary: true },
  touch: { pointerType: "touch", pointerId: 22, isPrimary: true },
  mouse: { pointerType: "mouse", pointerId: 23, isPrimary: false },
} as const;
attachMouseSwipe(guard.surface, {
  sink: {
    onStart: () => guardCalls.push("start"),
    onEnd: () => {
      guardCalls.push("end");
      if (guardPlan.click?.when === "end") countedClick(guardPlan.click.on);
    },
    onCancel: (e) => {
      guardCalls.push(`cancel:${e.reason}`);
      if (e.reason === "short-drag" && guardPlan.click?.when === "cancel") countedClick(guardPlan.click.on);
    },
  },
});
const stopRelease = (event: Event): void => event.stopPropagation();
const captureAtPress = (event: PointerEvent): void => guard.submit.setPointerCapture(event.pointerId);
const planGuard = (plan: GuardPlan): void => {
  guardPlan = plan;
  if (plan.stopAt === "document") document.addEventListener("pointerup", stopRelease, { capture: true });
  if (plan.stopAt === "inner-host") guardInnerHost.addEventListener("pointerup", stopRelease, { capture: true });
  if (plan.stopAt === "outer-sibling") guard.outerSibling.addEventListener("pointerup", stopRelease);
  if (plan.capture === true) guard.submit.addEventListener("pointerdown", captureAtPress);
  const detachSecond =
    plan.secondBinding === undefined
      ? null
      : attachMouseSwipe(plan.secondBinding === "surface" ? guard.surface : (guardInner.querySelector("form") as HTMLFormElement), {
          sink: {
            onEnd: () => {
              guardCalls.push("second:end");
              if (plan.click?.when === "second-end") countedClick(plan.click.on);
            },
          },
        });
  window.addEventListener(
    "mouseup",
    () => {
      // The second binding is let go of once the swipe's own click has come (it follows the mouseup in the same task).
      if (detachSecond !== null) setTimeout(detachSecond, 0);
      const { click, second } = guardPlan;
      if (click?.when === "mouseup") countedClick(click.on);
      if (second !== undefined) {
        const r = guard.submit.getBoundingClientRect();
        guard.submit.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, composed: true, clientX: r.x + 10, clientY: r.y + 10, button: 0, buttons: 0, ...SECOND_POINTERS[second] }));
      }
      document.removeEventListener("pointerup", stopRelease, { capture: true });
      guardInnerHost.removeEventListener("pointerup", stopRelease, { capture: true });
      guard.outerSibling.removeEventListener("pointerup", stopRelease);
      guard.submit.removeEventListener("pointerdown", captureAtPress);
      guardPlan = {};
    },
    { capture: true, once: true },
  );
};

// The click guard against a sink that throws, lays the page out again or keeps the page busy, and against a pointer
// held by a shadow host: a submit button in a form on a surface in an open root inside a closed one, the closed
// root's sibling stacked under the inner host, so the inner host moved down 90 px covers where the sibling was. Every
// click on the outer host, the sibling and the submit button is counted (`:script` for one made by script).
const stackHost = byId("stack-host");
const stackOuter = stackHost.attachShadow({ mode: "closed" });
stackOuter.innerHTML = `<style>:host { display: block; } .inner-host { display: block; } .sibling { display: block; width: 140px; height: 48px; margin: 10px 0 0; }</style><div class="inner-host"></div><button class="sibling" type="button">Sibling in the closed root</button>`;
const stackInnerHost = stackOuter.querySelector(".inner-host") as HTMLElement;
const stackInner = stackInnerHost.attachShadow({ mode: "open" });
stackInner.innerHTML = `<style>:host { display: block; } .surface { padding: 16px; background: #fff; } form { margin: 0; } .wide { display: block; width: 360px; height: 48px; }</style><div class="surface"><form><button class="wide" type="submit">Submit, a sibling stacked under: drag me</button></form></div>`;
const stack = {
  host: stackHost,
  innerHost: stackInnerHost,
  surface: stackInner.querySelector(".surface") as HTMLElement,
  form: stackInner.querySelector("form") as HTMLFormElement,
  submit: stackInner.querySelector(".wide") as HTMLElement,
  sibling: stackOuter.querySelector(".sibling") as HTMLElement,
};
const stackCalls: string[] = [];
const stackClicks: string[] = [];
let stackSubmits = 0;
stack.form.addEventListener("submit", (event) => {
  event.preventDefault();
  stackSubmits += 1;
});
for (const [element, name] of [
  [stack.host, "host"],
  [stack.sibling, "sibling"],
  [stack.submit, "submit"],
] as const) {
  element.addEventListener("click", (event) => stackClicks.push(`${name}:${(event as MouseEvent).detail}${event.isTrusted ? "" : ":script"}`));
}

interface StackPlan {
  /** The sink throws in its onEnd, or in a short drag's onCancel. */
  readonly throwIn?: "end" | "cancel";
  /** Inside onEnd, the inner host is moved down 90 px, over where the sibling is. */
  readonly shiftInEnd?: boolean;
  /** A page listener stops the release at the document, capturing. */
  readonly stopAtDocument?: boolean;
  /** This element captures the pointer at its press. */
  readonly capture?: "submit" | "inner-host" | "outer-host";
  /**
   * A second binding for this swipe only, on the surface or on the form under it. In its onEnd, or a short drag's
   * onCancel, it keeps the page busy past the swallow window, makes a counted click on the sibling by script and
   * detaches.
   */
  readonly second?: { readonly on: "surface" | "form"; readonly in: "end" | "cancel" };
}
/** The message of the error the sink throws on purpose. */
const STACK_ERROR = "the sink throws on purpose";
let stackPlan: StackPlan = {};
/** What the closed root's hit test finds under the release inside onEnd: before and after the inner host moves. */
const stackHits: string[] = [];
const stackPart = (element: Element | null): string =>
  element === stack.sibling ? "sibling" : element === stack.innerHost ? "inner-host" : element === null ? "none" : element.localName;
attachMouseSwipe(stack.surface, {
  sink: {
    onStart: () => stackCalls.push("start"),
    onEnd: (e) => {
      stackCalls.push("end");
      if (stackPlan.shiftInEnd === true) {
        stackHits.push(stackPart(stackOuter.elementFromPoint(e.x, e.y)));
        stack.innerHost.style.transform = "translateY(90px)";
        stackHits.push(stackPart(stackOuter.elementFromPoint(e.x, e.y)));
      }
      if (stackPlan.throwIn === "end") throw new Error(STACK_ERROR);
    },
    onCancel: (e) => {
      stackCalls.push(`cancel:${e.reason}`);
      if (e.reason === "short-drag" && stackPlan.throwIn === "cancel") throw new Error(STACK_ERROR);
    },
  },
});
const stackCaptures = {
  submit: (event: PointerEvent) => stack.submit.setPointerCapture(event.pointerId),
  "inner-host": (event: PointerEvent) => stack.innerHost.setPointerCapture(event.pointerId),
  "outer-host": (event: PointerEvent) => stack.host.setPointerCapture(event.pointerId),
} as const;
const stackCaptureOn = { submit: stack.submit, "inner-host": stack.innerHost, "outer-host": stack.host } as const;
/** Keeps the page busy for `ms`. */
const busyFor = (ms: number): void => {
  const until = performance.now() + ms;
  while (performance.now() < until) {
    // Busy.
  }
};
const planStack = (plan: StackPlan): void => {
  stackPlan = plan;
  stackHits.length = 0;
  if (plan.stopAtDocument === true) document.addEventListener("pointerup", stopRelease, { capture: true });
  const capture = plan.capture;
  if (capture !== undefined) stackCaptureOn[capture].addEventListener("pointerdown", stackCaptures[capture]);
  const second = plan.second;
  let detachSecond: (() => void) | null = null;
  if (second !== undefined) {
    const late = (): void => {
      stackCalls.push(`second:${second.in}`);
      busyFor(110);
      stack.sibling.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, detail: 1 }));
      detachSecond?.();
    };
    detachSecond = attachMouseSwipe(second.on === "surface" ? stack.surface : stack.form, {
      sink:
        second.in === "end"
          ? { onEnd: late }
          : {
              onCancel: (e) => {
                if (e.reason === "short-drag") late();
              },
            },
    });
  }
  window.addEventListener(
    "mouseup",
    () => {
      document.removeEventListener("pointerup", stopRelease, { capture: true });
      if (capture !== undefined) stackCaptureOn[capture].removeEventListener("pointerdown", stackCaptures[capture]);
      stackPlan = {};
      // Put back once the swipe's own click has come (it follows the mouseup in the same task).
      setTimeout(() => {
        stack.innerHost.style.transform = "";
        detachSecond?.();
      }, 0);
    },
    { capture: true, once: true },
  );
};

// Shared click guard under concurrent bindings and script input during a real release: a submit button in a form on
// a surface in an open root inside a closed one, the closed root's sibling stacked under the inner host. Supports:
// (1) a synchronous synthetic primary mouse pointerdown inside onEnd or a short drag's onCancel, left open;
// (2) two bindings on the surface with pointer capture on the submit button, the first busy-waiting 130 ms and making
//     a synthetic pointerup with the real pointer's id (then detaching or not), then a counted composed script click on
//     the surface at mouseup; or the first running a whole synthetic drag, then a script click on the submit button at
//     mouseup, before the browser's own;
// (3) two bindings (both on the surface, or surface + form), pointerup stopped at document capture, the first
//     translating the inner host down 90 px and detaching itself inside onEnd;
// (4) two bindings, the first making a synthetic pointerdown inside onEnd or a short drag's onCancel and detaching
//     itself, before or after it;
// (5) an onEnd that runs a whole synthetic drag, whose click comes 8 ms later, after the browser's own;
// (6) scene (3) twice over with synthetic drags that end with one and the same pointerup event;
// (7) two bindings, the first making synthetic pointer events with the real pointer's id inside onEnd (a pointermove
//     without buttons, a pointercancel or a whole drag) and detaching itself, also in the layout of scene (3);
// (8) pointer capture on the submit button, an onEnd that runs a whole synthetic drag onto the sibling, then a script
//     click on the outer host, at once or 8 ms later;
// (9) one binding, for synthetic events made while its real press is down.
const sharedHost = byId("shared-host");
const sharedOuter = sharedHost.attachShadow({ mode: "closed" });
sharedOuter.innerHTML = `<style>:host { display: block; } .inner-host { display: block; } .sibling { display: block; width: 140px; height: 48px; margin: 10px 0 0; }</style><div class="inner-host"></div><button class="sibling" type="button">Sibling in the closed root</button>`;
const sharedInnerHost = sharedOuter.querySelector(".inner-host") as HTMLElement;
const sharedInner = sharedInnerHost.attachShadow({ mode: "open" });
sharedInner.innerHTML = `<style>:host { display: block; } .surface { padding: 16px; background: #fff; } form { margin: 0; } .wide { display: block; width: 360px; height: 48px; }</style><div class="surface"><form><button class="wide" type="submit">Submit in nested shadow roots: drag me</button></form></div>`;
const shared = {
  host: sharedHost,
  innerHost: sharedInnerHost,
  surface: sharedInner.querySelector(".surface") as HTMLElement,
  form: sharedInner.querySelector("form") as HTMLFormElement,
  submit: sharedInner.querySelector(".wide") as HTMLElement,
  sibling: sharedOuter.querySelector(".sibling") as HTMLElement,
};
const sharedCalls: string[] = [];
const sharedClicks: string[] = [];
const sharedHits: string[] = [];
let sharedSubmits = 0;
shared.form.addEventListener("submit", (event) => {
  event.preventDefault();
  sharedSubmits += 1;
});
for (const [element, name] of [
  [shared.host, "host"],
  [shared.sibling, "sibling"],
  [shared.submit, "submit"],
] as const) {
  element.addEventListener("click", (event) => sharedClicks.push(`${name}:${(event as MouseEvent).detail}${event.isTrusted ? "" : ":script"}`));
}
const sharedPart = (element: Element | null): string =>
  element === shared.sibling ? "sibling" : element === shared.innerHost ? "inner-host" : element === null ? "none" : element.localName;

type SharedPlan =
  | { readonly mode: "repress"; readonly in: "end" | "cancel" }
  | { readonly mode: "mixed-claims"; readonly script: "late-release" | "late-release-detach" | "drag" }
  | { readonly mode: "shared-id"; readonly script: "move" | "cancel" | "drag"; readonly secondOn: "surface" | "form"; readonly relayout: boolean }
  | { readonly mode: "captured-drag"; readonly late: boolean }
  | { readonly mode: "one" }
  | { readonly mode: "relayout-detach"; readonly secondOn: "surface" | "form" }
  | { readonly mode: "press-detach"; readonly in: "end" | "cancel"; readonly secondOn: "surface" | "form"; readonly detachFirst: boolean }
  | { readonly mode: "late-script-click" };

/** The clicks the window sees, before the click guard does: `browser` or `script`, in the order they come. */
const sharedArrivals: string[] = [];

/** A primary left mouse event made by script, with the pointer id of Chromium's real mouse. */
const scriptPointer = (type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel", x: number, y: number, buttons = type === "pointerdown" || type === "pointermove" ? 1 : 0): PointerEvent =>
  new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    pointerId: 1,
    pointerType: "mouse",
    isPrimary: true,
    button: type === "pointermove" ? -1 : 0,
    buttons,
    clientX: x,
    clientY: y,
  });
const scriptClick = (): MouseEvent => new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, detail: 1 });

const middleOf = (element: Element): { readonly x: number; readonly y: number } => {
  const r = element.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};

/** A whole left drag made by script: 60 px to the left from the middle of `on`, released there or in the middle of `upOn`. */
const scriptDrag = (on: Element, upOn?: Element): void => {
  const { x, y } = middleOf(on);
  on.dispatchEvent(scriptPointer("pointerdown", x, y));
  on.dispatchEvent(scriptPointer("pointermove", x - 30, y));
  on.dispatchEvent(scriptPointer("pointermove", x - 60, y));
  const end = upOn === undefined ? { x: x - 60, y } : middleOf(upOn);
  (upOn ?? on).dispatchEvent(scriptPointer("pointerup", end.x, end.y));
};

/** The pointer ids of the real presses on the submit button. */
const sharedPointerIds: number[] = [];
shared.submit.addEventListener("pointerdown", (event) => {
  if (event.isTrusted) sharedPointerIds.push(event.pointerId);
});

/** The shared submit button holds the real pointer from its press on. Returns what undoes it. */
const captureOnShared = (): (() => void) => {
  const onDown = (event: PointerEvent): void => {
    if (event.isTrusted) shared.submit.setPointerCapture(event.pointerId);
  };
  shared.submit.addEventListener("pointerdown", onDown);
  return () => shared.submit.removeEventListener("pointerdown", onDown);
};

/** Names a binding's calls in `sharedCalls`: its end with the travel it ended at, in whole px. */
const sharedNamed = (name: string, last: () => void = () => {}): MouseSwipeSink => ({
  onStart: () => sharedCalls.push(`${name}:start`),
  onEnd: (e) => {
    sharedCalls.push(`${name}:end:${Math.round(e.dx)}`);
    last();
  },
  onCancel: (e) => sharedCalls.push(`${name}:cancel:${e.reason}`),
});

/** `run`, the first time only: a script drag made inside `onEnd` ends there too. */
const onlyOnce = (run: () => void): (() => void) => {
  let ran = false;
  return () => {
    if (ran) return;
    ran = true;
    run();
  };
};

/** Synthetic events of every kind that could end, move or drop the real press under way on the submit button. */
const interfere = (): void => {
  const { x, y } = middleOf(shared.submit);
  shared.submit.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, composed: true, detail: 2, button: 0, buttons: 1 }));
  shared.submit.dispatchEvent(scriptPointer("pointermove", x - 90, y));
  shared.submit.dispatchEvent(scriptPointer("pointermove", x - 90, y, 0));
  shared.submit.dispatchEvent(scriptPointer("pointercancel", x - 90, y));
  shared.submit.dispatchEvent(scriptPointer("pointerup", x - 90, y));
};

let cleanupShared: () => void = () => {};
const planShared = (plan: SharedPlan): void => {
  cleanupShared();
  sharedHits.length = 0;
  const cleanups: Array<() => void> = [];
  cleanupShared = () => {
    for (const fn of cleanups.splice(0).reverse()) fn();
    shared.innerHost.style.transform = "";
  };

  if (plan.mode === "repress") {
    const startScriptPress = (): void => {
      const r = shared.submit.getBoundingClientRect();
      shared.submit.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId: 1,
          pointerType: "mouse",
          isPrimary: true,
          button: 0,
          buttons: 1,
          clientX: r.x + 20,
          clientY: r.y + r.height / 2,
        }),
      );
    };
    cleanups.push(
      attachMouseSwipe(shared.surface, {
        sink: {
          onStart: () => sharedCalls.push("start"),
          onEnd: () => {
            sharedCalls.push("end");
            if (plan.in === "end") startScriptPress();
          },
          onCancel: (e) => {
            sharedCalls.push(`cancel:${e.reason}`);
            if (e.reason === "short-drag" && plan.in === "cancel") startScriptPress();
          },
        },
      }),
    );
    return;
  }

  if (plan.mode === "mixed-claims") {
    cleanups.push(captureOnShared());
    const detach: () => void = attachMouseSwipe(shared.surface, {
      sink: sharedNamed(
        "first",
        onlyOnce(() => {
          if (plan.script === "drag") {
            scriptDrag(shared.submit);
            return;
          }
          busyFor(130);
          const r = shared.submit.getBoundingClientRect();
          shared.submit.dispatchEvent(scriptPointer("pointerup", r.x + 20, r.y + r.height / 2));
          if (plan.script === "late-release-detach") detach();
        }),
      ),
    });
    cleanups.push(detach);
    cleanups.push(attachMouseSwipe(shared.surface, { sink: sharedNamed("second") }));
    const onMouseUp = (): void => {
      (plan.script === "drag" ? shared.submit : shared.surface).dispatchEvent(scriptClick());
      setTimeout(() => cleanupShared(), 0);
    };
    window.addEventListener("mouseup", onMouseUp, { capture: true, once: true });
    cleanups.push(() => window.removeEventListener("mouseup", onMouseUp, { capture: true }));
    return;
  }

  if (plan.mode === "shared-id") {
    if (plan.relayout) {
      document.addEventListener("pointerup", stopRelease, { capture: true });
      cleanups.push(() => document.removeEventListener("pointerup", stopRelease, { capture: true }));
    }
    const detach: () => void = attachMouseSwipe(shared.surface, {
      sink: sharedNamed(
        "first",
        onlyOnce(() => {
          if (plan.relayout) shared.innerHost.style.transform = "translateY(90px)";
          const { x, y } = middleOf(shared.submit);
          if (plan.script === "drag") scriptDrag(shared.submit);
          else shared.submit.dispatchEvent(plan.script === "move" ? scriptPointer("pointermove", x, y, 0) : scriptPointer("pointercancel", x, y));
          detach();
        }),
      ),
    });
    cleanups.push(detach);
    cleanups.push(attachMouseSwipe(plan.secondOn === "surface" ? shared.surface : shared.form, { sink: sharedNamed("second") }));
    return;
  }

  if (plan.mode === "captured-drag") {
    cleanups.push(captureOnShared());
    cleanups.push(
      attachMouseSwipe(shared.surface, {
        sink: sharedNamed(
          "one",
          onlyOnce(() => {
            scriptDrag(shared.submit, shared.sibling);
            const click = (): void => void shared.host.dispatchEvent(scriptClick());
            if (plan.late) setTimeout(click, 8);
            else click();
          }),
        ),
      }),
    );
    return;
  }

  if (plan.mode === "one") {
    cleanups.push(attachMouseSwipe(shared.surface, { sink: sharedNamed("one") }));
    return;
  }

  if (plan.mode === "press-detach") {
    const ending = (name: string, last: () => void): MouseSwipeSink => ({
      onStart: () => sharedCalls.push(`${name}:start`),
      onEnd: () => {
        sharedCalls.push(`${name}:end`);
        if (plan.in === "end") last();
      },
      onCancel: (e) => {
        sharedCalls.push(`${name}:cancel:${e.reason}`);
        if (e.reason === "short-drag" && plan.in === "cancel") last();
      },
    });
    const detach: () => void = attachMouseSwipe(shared.surface, {
      sink: ending("first", () => {
        if (plan.detachFirst) detach();
        const r = shared.submit.getBoundingClientRect();
        shared.submit.dispatchEvent(scriptPointer("pointerdown", r.x + 20, r.y + r.height / 2));
        if (!plan.detachFirst) detach();
      }),
    });
    cleanups.push(detach);
    cleanups.push(attachMouseSwipe(plan.secondOn === "surface" ? shared.surface : shared.form, { sink: ending("second", () => {}) }));
    return;
  }

  if (plan.mode === "late-script-click") {
    sharedArrivals.length = 0;
    const onClick = (event: MouseEvent): void => {
      sharedArrivals.push(event.isTrusted ? "browser" : "script");
    };
    window.addEventListener("click", onClick, { capture: true });
    cleanups.push(() => window.removeEventListener("click", onClick, { capture: true }));
    let ran = false;
    cleanups.push(
      attachMouseSwipe(shared.surface, {
        sink: {
          onStart: () => sharedCalls.push("start"),
          onEnd: () => {
            sharedCalls.push("end");
            if (ran) return;
            ran = true;
            const r = shared.submit.getBoundingClientRect();
            const x = r.x + r.width / 2;
            const y = r.y + r.height / 2;
            shared.submit.dispatchEvent(scriptPointer("pointerdown", x, y));
            shared.submit.dispatchEvent(scriptPointer("pointermove", x - 30, y));
            shared.submit.dispatchEvent(scriptPointer("pointermove", x - 60, y));
            shared.submit.dispatchEvent(scriptPointer("pointerup", x - 60, y));
            setTimeout(() => shared.submit.dispatchEvent(scriptClick()), 8);
          },
        },
      }),
    );
    return;
  }

  document.addEventListener("pointerup", stopRelease, { capture: true });
  cleanups.push(() => document.removeEventListener("pointerup", stopRelease, { capture: true }));
  let detachFirst = (): void => {};
  detachFirst = attachMouseSwipe(shared.surface, {
    sink: {
      onStart: () => sharedCalls.push("first:start"),
      onEnd: (e) => {
        sharedCalls.push("first:end");
        sharedHits.push(sharedPart(sharedOuter.elementFromPoint(e.x, e.y)));
        shared.innerHost.style.transform = "translateY(90px)";
        sharedHits.push(sharedPart(sharedOuter.elementFromPoint(e.x, e.y)));
        detachFirst();
      },
    },
  });
  cleanups.push(() => detachFirst());
  cleanups.push(
    attachMouseSwipe(plan.secondOn === "surface" ? shared.surface : shared.form, {
      sink: {
        onStart: () => sharedCalls.push("second:start"),
        onEnd: () => sharedCalls.push("second:end"),
      },
    }),
  );
  const onMouseUp = (): void => {
    document.removeEventListener("pointerup", stopRelease, { capture: true });
    setTimeout(() => cleanupShared(), 0);
  };
  window.addEventListener("mouseup", onMouseUp, { capture: true, once: true });
  cleanups.push(() => window.removeEventListener("mouseup", onMouseUp, { capture: true }));
};

/**
 * Two drags made by script from the submit button onto the sibling, in scene (3), each ended by the same `pointerup`
 * event and followed by a click on the outer host, where the browser would send it. Per drag: the sinks' last calls,
 * what the hit test found before and after the first binding moved the inner host, and the clicks the host heard. In
 * one go, as the event keeps the time it was made at.
 */
const reuseSharedRelease = (secondOn: "surface" | "form"): Array<{ readonly calls: string[]; readonly hits: string[]; readonly clicks: string[] }> => {
  const from = shared.submit.getBoundingClientRect();
  const to = shared.sibling.getBoundingClientRect();
  const x = to.x + to.width / 2;
  const y = to.y + to.height / 2;
  const up = scriptPointer("pointerup", x, y);
  return [0, 1].map(() => {
    sharedCalls.length = 0;
    sharedClicks.length = 0;
    planShared({ mode: "relayout-detach", secondOn });
    shared.submit.dispatchEvent(scriptPointer("pointerdown", from.right - 30, from.y + from.height / 2));
    shared.submit.dispatchEvent(scriptPointer("pointermove", from.right - 70, from.y + from.height / 2));
    shared.sibling.dispatchEvent(scriptPointer("pointermove", x, y));
    shared.sibling.dispatchEvent(up);
    shared.host.dispatchEvent(scriptClick());
    const result = { calls: sharedCalls.filter((call) => call.endsWith(":end")), hits: sharedHits.slice(), clicks: sharedClicks.slice() };
    cleanupShared();
    return result;
  });
};

const finishSharedScriptClick = (): void => {
  const r = shared.submit.getBoundingClientRect();
  shared.submit.dispatchEvent(
    new PointerEvent("pointerup", {
      bubbles: true,
      cancelable: true,
      composed: true,
      pointerId: 1,
      pointerType: "mouse",
      isPrimary: true,
      button: 0,
      buttons: 0,
      clientX: r.x + 20,
      clientY: r.y + r.height / 2,
    }),
  );
  shared.submit.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, detail: 1 }));
};

// The browser's click on a surface in a shadow root while a script drag's claim waits at the window: a submit button in
// a form on a surface in an open root, a closed one, or an open one inside a closed one, a sibling button in the
// outermost root, and a light-DOM wrapper around the host. Inside the real swipe's onEnd a whole synthetic drag is made,
// from the submit button onto the sibling (its click lands on the host) or on the wrapper (which has a binding of its
// own, for the script's drags only), and a script click on the submit button comes 8 ms later, after the browser's.
type OrderKind = "open" | "closed" | "nested";
const ORDER_CSS = `<style>:host { display: flex; align-items: center; gap: 16px; } .surface { padding: 8px 16px; background: #fff; } form { margin: 0; } .wide { display: block; width: 360px; height: 48px; } .sibling { width: 140px; height: 48px; }</style>`;
const orderClicks: string[] = [];
const orderCalls: string[] = [];
const orderArrivals: string[] = [];
let orderSubmits = 0;
const orderScene = (kind: OrderKind): { readonly wrapper: HTMLElement; readonly surface: HTMLElement; readonly submit: HTMLElement; readonly sibling: HTMLElement } => {
  const surfaceHtml = `<div class="surface"><form><button class="wide" type="submit">Submit (${kind} shadow root): drag me</button></form></div>`;
  const outer = byId(`order-${kind}`).attachShadow({ mode: kind === "open" ? "open" : "closed" });
  outer.innerHTML = `${ORDER_CSS}${kind === "nested" ? `<div class="inner-host"></div>` : surfaceHtml}<button class="sibling" type="button">Sibling</button>`;
  let root = outer;
  if (kind === "nested") {
    root = (outer.querySelector(".inner-host") as HTMLElement).attachShadow({ mode: "open" });
    root.innerHTML = `${ORDER_CSS}${surfaceHtml}`;
  }
  const submit = root.querySelector(".wide") as HTMLElement;
  (root.querySelector("form") as HTMLFormElement).addEventListener("submit", (event) => {
    event.preventDefault();
    orderSubmits += 1;
  });
  submit.addEventListener("click", (event) => orderClicks.push(event.isTrusted ? "browser" : "script"));
  return { wrapper: byId(`order-${kind}-wrapper`), surface: root.querySelector(".surface") as HTMLElement, submit, sibling: outer.querySelector(".sibling") as HTMLElement };
};
const orderScenes = { open: orderScene("open"), closed: orderScene("closed"), nested: orderScene("nested") };
let cleanupOrder: () => void = () => {};
const planOrder = (kind: OrderKind, via: "sibling" | "wrapper"): void => {
  cleanupOrder();
  orderClicks.length = 0;
  orderCalls.length = 0;
  orderArrivals.length = 0;
  const s = orderScenes[kind];
  const onClick = (event: MouseEvent): void => void orderArrivals.push(event.isTrusted ? "browser" : "script");
  window.addEventListener("click", onClick, { capture: true });
  const detach = [
    attachMouseSwipe(s.surface, {
      sink: {
        onEnd: onlyOnce(() => {
          orderCalls.push("surface:end");
          if (via === "sibling") scriptDrag(s.submit, s.sibling);
          else scriptDrag(s.wrapper);
          setTimeout(() => s.submit.dispatchEvent(scriptClick()), 8);
        }),
      },
    }),
  ];
  if (via === "wrapper") detach.push(attachMouseSwipe(s.wrapper, { sink: { onEnd: () => orderCalls.push("wrapper:end") }, exclusions: { shouldExclude: (_, event) => event.isTrusted } }));
  cleanupOrder = () => {
    cleanupOrder = () => {};
    window.removeEventListener("click", onClick, { capture: true });
    for (const fn of detach) fn();
  };
};

// A release that cannot be read for one of two bindings: a submit button in a form on a surface in a closed root, a
// binding on the surface and one on the form, a sibling button under them. The root's second hit test throws, once.
const unreadHost = byId("unread-host");
const unreadRoot = unreadHost.attachShadow({ mode: "closed" });
unreadRoot.innerHTML = `<style>:host { display: block; } .surface { padding: 16px; background: #fff; } form { margin: 0; } .wide { display: block; width: 360px; height: 48px; } .sibling { display: block; width: 140px; height: 48px; margin: 10px 0 0; }</style><div class="surface"><form><button class="wide" type="submit">Submit, its release read once: drag me</button></form></div><button class="sibling" type="button">Sibling</button>`;
const unread = {
  surface: unreadRoot.querySelector(".surface") as HTMLElement,
  form: unreadRoot.querySelector("form") as HTMLFormElement,
  submit: unreadRoot.querySelector(".wide") as HTMLElement,
  sibling: unreadRoot.querySelector(".sibling") as HTMLElement,
};
const unreadClicks: string[] = [];
let unreadSubmits = 0;
unread.form.addEventListener("submit", (event) => {
  event.preventDefault();
  unreadSubmits += 1;
});
unreadHost.addEventListener("click", () => unreadClicks.push("host"));
unread.submit.addEventListener("click", () => unreadClicks.push("submit"));

interface UnreadRound {
  /** The sinks' last calls. */
  readonly calls: string[];
  /** What the closed root's hit test finds under the release in the first binding's onEnd: before and after the move. */
  readonly under: string[];
  /** The hit tests the bindings made so far, the one that threw too. */
  readonly hitTests: number;
  /** What the outer host and the submit button heard of the two clicks. */
  readonly clicks: string[];
  readonly submits: number;
}

/**
 * Two drags made by script, 100 px to the left on the submit button, both ended by the same `pointerup` event, which
 * the document stops; the root's second hit test throws. In its onEnd the first binding moves the sibling over the
 * release. A counted click on the outer host comes after each, then one on the submit button. In one go, as the event
 * keeps the time it was made at.
 */
const releaseUnread = (): UnreadRound[] => {
  const { x, y } = middleOf(unread.submit);
  const end = x - 100;
  const up = scriptPointer("pointerup", end, y);
  const part = (): string => {
    const hit = ShadowRoot.prototype.elementFromPoint.call(unreadRoot, end, y);
    return hit === unread.submit ? "submit" : hit === unread.sibling ? "sibling" : (hit?.localName ?? "none");
  };
  let hitTests = 0;
  Object.defineProperty(unreadRoot, "elementFromPoint", {
    configurable: true,
    value: (left: number, top: number) => {
      hitTests += 1;
      if (hitTests === 2) throw new Error("no hit test this once");
      return ShadowRoot.prototype.elementFromPoint.call(unreadRoot, left, top);
    },
  });
  document.addEventListener("pointerup", stopRelease, { capture: true });
  let calls: string[] = [];
  let under: string[] = [];
  const detach = [
    attachMouseSwipe(unread.surface, {
      sink: {
        onEnd: () => {
          calls.push("surface:end");
          under.push(part());
          const at = middleOf(unread.sibling);
          unread.sibling.style.transform = `translate(${end - at.x}px, ${y - at.y}px)`;
          under.push(part());
        },
      },
    }),
    attachMouseSwipe(unread.form, { sink: { onEnd: () => calls.push("form:end") } }),
  ];
  try {
    return [0, 1].map(() => {
      calls = [];
      under = [];
      unread.sibling.style.transform = "";
      unreadClicks.length = 0;
      const sent = unreadSubmits;
      unread.submit.dispatchEvent(scriptPointer("pointerdown", x, y));
      unread.submit.dispatchEvent(scriptPointer("pointermove", x - 50, y));
      unread.submit.dispatchEvent(scriptPointer("pointermove", end, y));
      unread.submit.dispatchEvent(up);
      unreadHost.dispatchEvent(scriptClick());
      unread.submit.dispatchEvent(scriptClick());
      return { calls, under, hitTests, clicks: unreadClicks.slice(), submits: unreadSubmits - sent };
    });
  } finally {
    for (const fn of detach) fn();
    document.removeEventListener("pointerup", stopRelease, { capture: true });
    delete (unreadRoot as { elementFromPoint?: unknown }).elementFromPoint;
    unread.sibling.style.transform = "";
  }
};

// A submit button in a form on a surface, a binding on each, the form holding hidden controls named like its own
// members: `form.parentElement` is then the control of that name. The form can hold the focus, which a press on its
// button takes from it.
const shadowedForm = byId<HTMLFormElement>("shadowed-form");
const shadowedCalls: string[] = [];
let shadowedSubmits = 0;
let shadowedBlurs = 0;
shadowedForm.addEventListener("blur", () => {
  shadowedBlurs += 1;
});
shadowedForm.addEventListener("submit", (event) => {
  event.preventDefault();
  shadowedSubmits += 1;
});
let cleanupShadowed: () => void = () => {};
const shadowMembers = (names: readonly string[]): void => {
  const inputs = names.map((name) => {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    return input;
  });
  shadowedForm.append(...inputs);
  shadowedCalls.length = 0;
  const on = (name: string): MouseSwipeSink => ({
    onStart: () => shadowedCalls.push(`${name}:start`),
    onEnd: () => shadowedCalls.push(`${name}:end`),
    onCancel: (e) => shadowedCalls.push(`${name}:cancel:${e.reason}`),
  });
  const detach: Array<() => void> = [];
  // The controls stay until both bindings are let go of, whatever attaching or detaching throws.
  cleanupShadowed = () => {
    cleanupShadowed = () => {};
    try {
      for (const fn of detach) fn();
    } finally {
      for (const input of inputs) input.remove();
    }
  };
  detach.push(attachMouseSwipe(byId("shadowed-surface"), { sink: on("surface") }));
  detach.push(attachMouseSwipe(shadowedForm, { sink: on("form") }));
};

// A closed shadow host whose surface shows its slotted pager, with another slot beside the surface. Mid-swipe the
// pressed card is moved to the other slot or out of every slot, and the host may then be taken out as its component
// would, letting go of its swipe.
const movedHost = byId("moved-pager-host");
const movedRoot = movedHost.attachShadow({ mode: "closed" });
movedRoot.innerHTML = `<style>:host { display: flex; align-items: center; gap: 16px; } .surface { padding: 16px; background: #fff; min-width: 360px; }</style><slot name="out"></slot><div class="surface"><slot></slot></div>`;
const movedPagerEl = byId("moved-pager");
const movedCard = byId("moved-card");
const movedPager = lifePager(movedPagerEl);
let movedMode: "none" | "to-other-slot" | "out-of-slots" | "to-other-slot-then-remove" | "out-of-slots-then-remove" = "none";
let stopMoved: () => void = () => {};
let movedMoves = 0;
const bindMoved = (): void => {
  stopMoved = attachMouseSwipe(movedRoot.querySelector(".surface") as HTMLElement, {
    sink: composeSinks(motionSwipeSink(), {
      onStart: () => {
        movedMoves = 0;
      },
      onMove: () => {
        movedMoves += 1;
        if (movedMode === "none" || movedMoves !== 3) return;
        const mode = movedMode;
        movedMode = "none";
        movedCard.slot = mode.startsWith("to-other-slot") ? "out" : "nowhere";
        movedHost.append(movedCard);
        if (mode.endsWith("then-remove")) {
          movedHost.remove();
          stopMoved();
        }
      },
    }),
  });
};
bindMoved();

// A pager in an open shadow root under the surface.
const nestedRoot = byId("nested-pager-host").attachShadow({ mode: "open" });
nestedRoot.innerHTML = `<style>.life-pager { overflow: hidden; background: #fff; } .life-card { display: block; padding: 24px; }</style><div class="life-pager"><span class="life-card">Pager in a shadow root under the surface: drag me</span></div>`;
const nestedPager = lifePager(nestedRoot.querySelector(".life-pager") as HTMLElement);
const nestedTargets: string[] = [];
attachMouseSwipe(byId("nested-pager-surface"), {
  sink: composeSinks(motionSwipeSink(), {
    onStart: (e) => nestedTargets.push(e.target.className),
  }),
});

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
    guard: {
      calls: guardCalls,
      clicks: guardClicks,
      submits: () => guardSubmits,
      box: (part: "host" | "submit" | "outer-sibling" | "inner-sibling") =>
        box({ host: guard.host, submit: guard.submit, "outer-sibling": guard.outerSibling, "inner-sibling": guard.innerSibling }[part]),
      plan: planGuard,
      /** The outer host as laid out by default, as `display: contents`, or smaller than what it holds. */
      layout: (kind: "default" | "contents" | "overflow") => {
        guard.host.className = kind === "default" ? "" : `guard-host-${kind}`;
      },
    },
    stack: {
      calls: stackCalls,
      clicks: stackClicks,
      hits: stackHits,
      error: STACK_ERROR,
      submits: () => stackSubmits,
      box: (part: "submit" | "sibling") => box(part === "submit" ? stack.submit : stack.sibling),
      plan: planStack,
    },
    shared: {
      calls: sharedCalls,
      clicks: sharedClicks,
      hits: sharedHits,
      submits: () => sharedSubmits,
      box: (part: "submit" | "sibling") => box(part === "submit" ? shared.submit : shared.sibling),
      plan: planShared,
      finishScriptClick: finishSharedScriptClick,
      reuseRelease: reuseSharedRelease,
      arrivals: sharedArrivals,
      pointerIds: sharedPointerIds,
      interfere,
      cleanup: () => cleanupShared(),
    },
    order: {
      calls: orderCalls,
      clicks: orderClicks,
      arrivals: orderArrivals,
      submits: () => orderSubmits,
      box: (kind: OrderKind) => box(orderScenes[kind].submit),
      plan: planOrder,
      cleanup: () => cleanupOrder(),
    },
    shadowed: {
      calls: shadowedCalls,
      submits: () => shadowedSubmits,
      shadow: shadowMembers,
      /** Whether the form carries the mark of a swipe surface. */
      marked: () => Element.prototype.hasAttribute.call(shadowedForm, "data-phone-sim-swipe"),
      /** Gives the form the focus; whether it has it. */
      focus: () => {
        shadowedForm.tabIndex = -1;
        shadowedForm.focus();
        return document.activeElement === shadowedForm;
      },
      /** How often the form lost the focus. */
      blurs: () => shadowedBlurs,
      cleanup: () => {
        Element.prototype.removeAttribute.call(shadowedForm, "tabindex");
        cleanupShadowed();
      },
    },
    unread: { release: releaseUnread },
    moved: {
      heard: movedPager.heard,
      phase: movedPager.phase,
      setMode: (mode: typeof movedMode) => {
        movedMode = mode;
      },
      /** The card back in the pager, the host back in the page with its swipe. */
      restore: () => {
        movedCard.removeAttribute("slot");
        movedPagerEl.append(movedCard);
        if (!movedHost.isConnected) {
          byId("moved-pager-stage").append(movedHost);
          bindMoved();
        }
      },
    },
    nested: { heard: nestedPager.heard, phase: nestedPager.phase, targets: nestedTargets },
    lifeState: () => ({
      connected: lifePhone.isConnected,
      swipeMark: lifePhone.hasAttribute("data-phone-sim-swipe"),
      overscroll: document.documentElement.getAttribute("data-phone-sim-overscroll"),
      swiping: document.documentElement.hasAttribute("data-phone-sim-swiping"),
    }),
  },
});

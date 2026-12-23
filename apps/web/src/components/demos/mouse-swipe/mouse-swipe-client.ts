// The mouse swipe demo's client side: @n-uf/motion's paged swipe on the screen's pages, fed by the frame's mouse swipe,
// and the readout beside the frame.
import { createBrowserClock, pagedSwipeOn } from "@n-uf/motion/browser";
import "@n-uf/phone-sim/element/register";
import { composeSinks, type MouseSwipeSink } from "@n-uf/phone-sim/dom";
import type { PhoneSimElement } from "@n-uf/phone-sim/element";
import { motionSwipeSink } from "@n-uf/phone-sim/motion";
import {
  PAGE_COUNT,
  clampPage,
  describeCancel,
  describeCommit,
  describePress,
  describeUnmoved,
  pageLabel,
  pagerConfig,
  pressKind,
  type PressKind,
} from "./logic.mjs";

const find = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T => {
  const element = root.querySelector<T>(selector);
  if (element === null) throw new Error(`mouse swipe demo: ${selector} is missing`);
  return element;
};

/** The longest of an element's transition durations, in ms; 0 under reduced motion. */
const transitionMs = (element: Element): number =>
  Math.max(0, ...getComputedStyle(element).transitionDuration.split(",").map((part) => Number.parseFloat(part) * (part.trim().endsWith("ms") ? 1 : 1000) || 0));

function initDemo(root: HTMLElement): void {
  const phone = find<PhoneSimElement>(root, "phone-sim");
  const pagerEl = find(root, "[data-demo-pager]");
  const track = find(root, "[data-demo-track]");
  const pages = Array.from(root.querySelectorAll<HTMLElement>("[data-demo-page]"));
  const prev = find<HTMLButtonElement>(root, "[data-demo-prev]");
  const next = find<HTMLButtonElement>(root, "[data-demo-next]");
  const tap = find<HTMLButtonElement>(root, "[data-demo-tap]");
  const pageReadout = find(root, "[data-demo-page-readout]");
  const gesture = find(root, "[data-demo-gesture]");
  // Only the demo without the phone buttons has these two; the buttons are only in the other one.
  const codeToggle = root.querySelector<HTMLInputElement>("[data-demo-code-toggle]");
  const tapsReadout = root.querySelector<HTMLElement>("[data-demo-taps]");
  const presets = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-demo-preset]"));

  let index = 0;
  let taps = 0;
  const say = (text: string): void => {
    gesture.textContent = text;
  };

  /* The pager: the pages follow the swipe, then settle on the nearest. */
  const pager = pagedSwipeOn(pagerEl, {
    clock: createBrowserClock(),
    mouse: true,
    config: pagerConfig(window.matchMedia("(hover: hover) and (pointer: fine)").matches),
  });
  const sendContext = (): void => void pager.swipe.send({ type: "context", hasPrev: index > 0, hasNext: index < PAGE_COUNT - 1 });
  const place = (progress: number, animate: boolean): void => {
    track.toggleAttribute("data-animate", animate);
    track.style.transform = `translateX(${-(index + progress) * 100}%)`;
  };
  const showPage = (): void => {
    // Focus on a page that leaves goes to the screen, not to the document.
    const focused = document.activeElement;
    if (focused !== null && pages.some((page, i) => i !== index && page.contains(focused))) pagerEl.focus({ preventScroll: true });
    pages.forEach((page, i) => (page.inert = i !== index));
    root.dataset.page = String(index);
    pageReadout.textContent = pageLabel(index);
    prev.setAttribute("aria-disabled", String(index === 0));
    next.setAttribute("aria-disabled", String(index === PAGE_COUNT - 1));
  };

  let settle: number | undefined;
  /** Whether the current swipe turned the page. */
  let turned = false;
  pager.swipe.subscribe((state, previous) => {
    if (state.phase === "tracking") place(state.progress, false);
    else if (state.phase === "settling" && previous.phase !== "settling") {
      if (state.outcome === "commit" && state.target !== null) {
        index = clampPage(index + (state.target === "next" ? 1 : -1));
        turned = true;
        showPage();
      }
      place(0, true);
      window.clearTimeout(settle);
      settle = window.setTimeout(() => {
        pager.swipe.send({ type: "settled" });
        sendContext();
      }, transitionMs(track));
    }
  });
  sendContext();
  showPage();

  const go = (to: number): void => {
    const target = clampPage(to);
    if (target === index) return;
    pager.swipe.send({ type: "cancel" });
    index = target;
    place(0, true);
    sendContext();
    showPage();
    say(`Buttons or keys: page ${pageLabel(index)}`);
  };
  prev.addEventListener("click", () => go(index - 1));
  next.addEventListener("click", () => go(index + 1));
  root.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target as Element;
    // Fields, the chip strip and the kept card use the arrows themselves.
    if (target.closest("input, pre, [data-demo-chips], [data-swipe-keep]") !== null) return;
    event.preventDefault();
    go(index + (event.key === "ArrowRight" ? 1 : -1));
  });

  /* The readout: a press either becomes a swipe (the sink hears it) or stays the browser's. */
  let press: { readonly kind: PressKind; readonly x: number; readonly y: number; swiped: boolean } | null = null;
  const readout: MouseSwipeSink = {
    onStart: () => {
      turned = false;
      if (press !== null) press.swiped = true;
      say("Swiping…");
    },
    onEnd: (event) => say(turned ? describeCommit(index) : describeUnmoved(index, event.direction)),
    onCancel: (event) => say(describeCancel(event.reason)),
  };
  // The motion sink goes first, so the pager has decided by the time the readout hears of the end.
  phone.sink = composeSinks(motionSwipeSink(), readout);

  phone.addEventListener(
    "pointerdown",
    (event) => {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      const target = event.target instanceof Element ? event.target : null;
      const mine = { kind: pressKind(target, { codeKept: codeToggle?.checked ?? false }), x: event.clientX, y: event.clientY, swiped: false };
      press = mine;
      const done = new AbortController();
      window.addEventListener(
        "pointerup",
        (up) => {
          done.abort();
          // After the release's click and selection have happened.
          window.setTimeout(() => {
            if (press !== mine) return;
            press = null;
            if (mine.swiped) return;
            const selection = window.getSelection();
            const selected = selection !== null && selection.anchorNode !== null && phone.contains(selection.anchorNode) ? selection.toString().length : 0;
            const moved = Math.hypot(up.clientX - mine.x, up.clientY - mine.y) >= 8;
            say(describePress({ kind: mine.kind, selected, moved, taps }));
          }, 0);
        },
        { capture: true, signal: done.signal },
      );
      window.addEventListener("pointercancel", () => done.abort(), { capture: true, signal: done.signal });
    },
    { capture: true },
  );

  /* The counter: a tap counts; the click at a swipe's end is swallowed before it gets here. */
  tap.addEventListener("click", () => {
    taps += 1;
    find(tap, "[data-demo-count]").textContent = String(taps);
    if (tapsReadout !== null) tapsReadout.textContent = String(taps);
  });

  /* The production tip: keep inline code's drags native, and say so with the cursor. */
  if (codeToggle !== null) {
    const applyCodeToggle = (): void => {
      phone.exclusions = codeToggle.checked ? { selector: "code" } : undefined;
      root.toggleAttribute("data-code-native", codeToggle.checked);
    };
    codeToggle.addEventListener("change", applyCodeToggle);
    applyCodeToggle();
  }

  /* The phone buttons: only the frame's `preset` changes, so the page, the taps and the field stay as they are. */
  for (const button of presets) {
    button.addEventListener("click", () => {
      const id = button.dataset.demoPreset ?? "";
      if (phone.getAttribute("preset") === id) return;
      phone.setAttribute("preset", id);
      for (const other of presets) other.setAttribute("aria-pressed", String(other === button));
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        phone.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
      }
    });
  }

  /* The kept card: its own drag moves the pin. */
  const card = find(root, "[data-demo-keep]");
  const pinValue = find(card, "[data-demo-pin-value]");
  let pin = 30;
  const movePin = (percent: number): void => {
    pin = Math.round(Math.min(100, Math.max(0, percent)));
    card.style.setProperty("--pin", String(pin));
    pinValue.textContent = `${pin}%`;
  };
  const area = find(card, "[data-demo-pin-area]");
  const moveTo = (event: PointerEvent): void => {
    const box = area.getBoundingClientRect();
    if (box.width > 0) movePin(((event.clientX - box.left) / box.width) * 100);
  };
  card.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    card.setPointerCapture(event.pointerId);
    moveTo(event);
  });
  card.addEventListener("pointermove", (event) => {
    if (card.hasPointerCapture(event.pointerId)) moveTo(event);
  });
  card.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    movePin(pin + (event.key === "ArrowRight" ? 5 : -5));
  });
  movePin(pin);
}

/** Starts every mouse swipe demo on the page, once. */
export function initMouseSwipeDemos(): void {
  for (const root of document.querySelectorAll<HTMLElement>('[data-demo="mouse-swipe"]')) {
    if (root.hasAttribute("data-ready")) continue;
    initDemo(root);
    root.setAttribute("data-ready", "");
  }
}

// The mouse swipe demo: @n-uf/motion's paged swipe on the app's pages, fed by the frame's mouse swipe, and the line that says
// what the last press did. Without a frame a finger turns the same pages; nothing of the frame is needed for that.
import { createBrowserClock, pagedSwipeOn } from "@n-uf/motion/browser";
import { composeSinks, type MouseSwipeSink } from "@n-uf/phone-sim/dom";
import type { PhoneSimElement } from "@n-uf/phone-sim/element";
import { motionSwipeSink } from "@n-uf/phone-sim/motion";
import { startDemo } from "../phone/boot";
import { pagePx } from "../phone/in-page";
import { PAGE_COUNT, SWIPING, clampPage, describeCancel, describeCommit, describePress, describeUnmoved, pageLabel, pagerConfig, pressKind, type PressKind } from "./logic.mjs";

/** The longest of an element's transition durations, in ms; 0 under reduced motion. */
const transitionMs = (element: Element): number =>
  Math.max(0, ...getComputedStyle(element).transitionDuration.split(",").map((part) => Number.parseFloat(part) * (part.trim().endsWith("ms") ? 1 : 1000) || 0));

export function startMouseSwipe(host: HTMLElement): void {
  const $ = <T extends HTMLElement = HTMLElement>(selector: string): T => host.querySelector(selector) as T;
  const frame = $<PhoneSimElement>("phone-sim");
  const app = $("[data-demo-pager]");
  const track = $("[data-demo-track]");
  const pages = [...host.querySelectorAll<HTMLElement>("[data-demo-page]")];
  const dots = [...host.querySelectorAll<HTMLButtonElement>("[data-demo-dot]")];
  const said = $("[data-demo-said]");
  const say = (text: string): void => void (said.textContent = text);

  let index = 0;

  /* ---------- the pages follow the swipe, then settle on the nearest ---------- */
  const pager = pagedSwipeOn(app, { clock: createBrowserClock(), mouse: true, config: pagerConfig(matchMedia("(hover: hover) and (pointer: fine)").matches) });
  const sendContext = (): void => void pager.swipe.send({ type: "context", hasPrev: index > 0, hasNext: index < PAGE_COUNT - 1 });
  const place = (progress: number, animate: boolean): void => {
    track.toggleAttribute("data-animate", animate);
    track.style.transform = `translateX(${-(index + progress) * 100}%)`;
  };
  const showPage = (): void => {
    // Focus on a page that leaves goes to the app, not to the document.
    if (pages.some((page, i) => i !== index && page.contains(document.activeElement))) app.focus({ preventScroll: true });
    pages.forEach((page, i) => (page.inert = i !== index));
    dots.forEach((dot, i) => dot.setAttribute("aria-pressed", String(i === index)));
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
    window.clearTimeout(settle);
    pager.swipe.send({ type: "cancel" });
    index = target;
    place(0, true);
    sendContext();
    showPage();
    say(pageLabel(index));
  };
  dots.forEach((dot, i) => dot.addEventListener("click", () => go(i)));
  app.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    // The field, the strip, the slider and the code use the arrows themselves.
    if ((event.target as Element).closest("input, pre, [data-demo-chips], [data-swipe-keep]") !== null) return;
    event.preventDefault();
    go(index + (event.key === "ArrowRight" ? 1 : -1));
  });

  /* ---------- a press becomes a swipe, which the sink hears of, or stays the browser's ---------- */
  let press: { readonly kind: PressKind; readonly x: number; readonly y: number; swiped: boolean } | null = null;
  const listener: MouseSwipeSink = {
    onStart: () => {
      turned = false;
      if (press !== null) press.swiped = true;
      say(SWIPING);
    },
    onEnd: (event) => say(turned ? describeCommit(index) : describeUnmoved(index, event.direction)),
    onCancel: (event) => say(describeCancel(event.reason)),
  };
  /** The pages follow the mouse at its own pace in the light frame too, which is drawn smaller than it is. */
  const toPager = motionSwipeSink();
  const inPage = <T extends { readonly x: number; readonly y: number }>(event: T): T => {
    const px = pagePx(frame);
    return { ...event, x: event.x * px, y: event.y * px };
  };
  const scaled: MouseSwipeSink = {
    ...toPager,
    onStart: (event) => toPager.onStart?.(inPage(event)),
    onMove: (event) => toPager.onMove?.(inPage(event)),
  };
  // The pager's goes first, so it has decided by the time the line hears of the end.
  frame.sink = composeSinks(scaled, listener);
  // The HTML says no, since it needs no script then; here is one.
  frame.setAttribute("interactive", "true");

  /** Ends the listening for the last press's end. */
  let over = new AbortController();
  frame.addEventListener(
    "pointerdown",
    (event) => {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      // A dot says by itself which page it leads to.
      if (dots.includes(event.target as HTMLButtonElement)) return void (press = null);
      const mine = { kind: pressKind(event.target instanceof Element ? event.target : null), x: event.clientX, y: event.clientY, swiped: false };
      press = mine;
      // One that was let go outside the window never told: it ends here at the latest.
      over.abort();
      const done = (over = new AbortController());
      const last = { capture: true, signal: done.signal };
      addEventListener(
        "pointerup",
        (up) => {
          if (up.pointerId !== event.pointerId) return;
          done.abort();
          // After the release's click and selection have happened.
          setTimeout(() => {
            if (press !== mine) return;
            press = null;
            if (mine.swiped) return;
            const selection = getSelection();
            const selected = selection?.anchorNode && frame.contains(selection.anchorNode) ? selection.toString().length : 0;
            say(describePress({ kind: mine.kind, selected, moved: Math.hypot(up.clientX - mine.x, up.clientY - mine.y) >= 8 }));
          }, 0);
        },
        last,
      );
      addEventListener("pointercancel", () => done.abort(), last);
      // The next press of all, wherever it is: this one's end was missed.
      addEventListener("pointerdown", () => done.abort(), last);
      addEventListener("blur", () => done.abort(), { signal: done.signal });
    },
    { capture: true },
  );

  /* ---------- the app ---------- */
  // A tap counts; the click at a swipe's end is swallowed before it gets here.
  const count = $("[data-demo-count]");
  $("[data-demo-tap]").addEventListener("click", () => (count.textContent = String(Number(count.textContent) + 1)));

  // The slider: its own drag, in the page's px whatever is around it.
  const slider = $("[data-demo-keep]");
  let level = 0;
  const setLevel = (to: number): void => {
    level = Math.round(Math.min(100, Math.max(0, to)));
    slider.style.setProperty("--level", String(level));
    slider.setAttribute("aria-valuenow", String(level));
  };
  slider.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    slider.setPointerCapture(event.pointerId);
    setLevel((event.offsetX / slider.clientWidth) * 100);
  });
  slider.addEventListener("pointermove", (event) => {
    if (slider.hasPointerCapture(event.pointerId)) setLevel((event.offsetX / slider.clientWidth) * 100);
  });
  slider.addEventListener("keydown", (event) => {
    const by = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[event.key];
    if (by === undefined) return;
    event.preventDefault();
    setLevel(level + by);
  });
  setLevel(Number(slider.getAttribute("aria-valuenow")));

  startDemo(host, (shown) => {
    for (const [name, value] of Object.entries(shown)) frame.setAttribute(name, String(value));
  });
}

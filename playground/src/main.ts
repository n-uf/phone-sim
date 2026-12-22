// The playground's main page: <phone-sim> (light DOM) with @n-uf/motion's paged swipe inside, driven by the mouse
// through motionSwipeSink. The spec reads `window.phoneSimPlayground`.
import "@n-uf/phone-sim/styles.css";
import "./page.css";
import "@n-uf/phone-sim/element/register";
import { createBrowserClock, pagedSwipeOn } from "@n-uf/motion/browser";
import { composeSinks, type MouseSwipeSink } from "@n-uf/phone-sim/dom";
import type { PhoneSimElement } from "@n-uf/phone-sim/element";
import { motionSwipeSink } from "@n-uf/phone-sim/motion";

interface Call {
  readonly kind: string;
  readonly x?: number;
  readonly y?: number;
  readonly dx?: number;
  readonly reason?: string;
}

const recorder = (calls: Call[]): MouseSwipeSink => ({
  onStart: (e) => calls.push({ kind: "start", x: e.x, y: e.y }),
  onMove: (e) => calls.push({ kind: "move", x: e.x, y: e.y, dx: e.dx }),
  onEnd: (e) => calls.push({ kind: "end", x: e.x, dx: e.dx }),
  onCancel: (e) => calls.push({ kind: "cancel", reason: e.reason }),
});

const main = document.getElementById("main") as PhoneSimElement;
const scaled = document.getElementById("scaled") as PhoneSimElement;
const pagerEl = document.getElementById("pager") as HTMLElement;
const track = document.getElementById("track") as HTMLElement;
const calls: Call[] = [];
const scaledCalls: Call[] = [];

main.sink = composeSinks(motionSwipeSink(), recorder(calls));
scaled.sink = recorder(scaledCalls);

// The pager: three pages that follow the swipe and settle on the nearest.
const count = track.children.length;
let index = 0;
const clock = createBrowserClock();
const pager = pagedSwipeOn(pagerEl, { clock, mouse: true });
const sendContext = (): void => void pager.swipe.send({ type: "context", hasPrev: index > 0, hasNext: index < count - 1 });
const place = (progress: number, animate: boolean): void => {
  track.style.transition = animate ? "transform 200ms ease-out" : "none";
  track.style.transform = `translateX(${-(index + progress) * 100}%)`;
};
pager.swipe.subscribe((next, previous) => {
  if (next.phase === "tracking") place(next.progress, false);
  else if (next.phase === "settling" && previous.phase !== "settling") {
    if (next.outcome === "commit" && next.target !== null) index += next.target === "next" ? 1 : -1;
    pagerEl.dataset.page = String(index);
    place(0, true);
    setTimeout(() => {
      pager.swipe.send({ type: "settled" });
      sendContext();
    }, 220);
  }
});
sendContext();

let taps = 0;
document.getElementById("tap")?.addEventListener("click", () => {
  taps += 1;
  (document.getElementById("taps") as HTMLElement).textContent = String(taps);
});
document.getElementById("toggle")?.addEventListener("click", () => {
  main.active = !main.active;
});

Object.assign(window, {
  phoneSimPlayground: {
    calls,
    scaledCalls,
    page: () => index,
    taps: () => taps,
    trackX: () => new DOMMatrix(getComputedStyle(track).transform).m41,
  },
});

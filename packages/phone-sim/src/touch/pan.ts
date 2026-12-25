// A drag's scrolling: which elements take it, the drag itself, the flick after it, an end that gives, and a snapping
// scroller coming to rest. Nothing is written into the page but the scroll position and, while it moves, an inline
// `scroll-snap-type` that is put back; an end gives through an animation, which leaves no trace in the elements.

import { parentOf } from "./events.js";
import { flick, give, restOf, spring, type Axis, type Course, type Step, type Vec } from "./rules.js";

type Realm = Window & typeof globalThis;

const AXES: readonly Axis[] = ["x", "y"];
/** The `overflow` that scrolls by hand. */
export const SCROLLS = /auto|scroll|overlay/;
/** The `overscroll-behavior` that hands nothing on. */
const KEEPS = /contain|none/;

/** The part of an element that scrolling reads: the page's own scroller stands for the viewport. */
interface Box {
  readonly el: Element;
  /** Whether it is the page's own scroller. */
  readonly root: boolean;
}

/** Whether `el`'s content runs from its end to its start on `axis`, so its positions are below zero. */
function runsBack(style: CSSStyleDeclaration, axis: Axis): boolean {
  const flex = /flex/.test(style.display) ? style.flexDirection : "";
  const back = axis === "x" ? style.direction === "rtl" || style.writingMode === "vertical-rl" : false;
  return back !== (flex === (axis === "x" ? "row-reverse" : "column-reverse"));
}

function roomOf(el: Element, style: CSSStyleDeclaration, axis: Axis): readonly [number, number] {
  const x = axis === "x";
  const total = x ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight;
  const at = Math.abs(x ? el.scrollLeft : el.scrollTop);
  return runsBack(style, axis) ? [total - at, at] : [at, total - at];
}

/** Whether `style` makes an element the frame of its `position: fixed` descendants. */
const holdsFixed = (style: CSSStyleDeclaration): boolean =>
  [style.transform, style.translate, style.rotate, style.scale, style.filter, style.perspective].some((v) => v && v !== "none") || /paint|layout|strict|content/.test(style.contain);

/** A picture: one box, also in a line, and never a scroll container, though browsers give an SVG `overflow: hidden`. */
const isPicture = (el: Element): boolean => /^(canvas|img|svg)$/.test(el.localName);

/**
 * Whether `touch-action` applies to `el`: to every box but a table's rows and columns and what is in a line. A picture
 * counts there too. So would a video, an object and an embed by the letter of the standard, but under a real finger
 * Chromium scrolls from them, and the finger does as it does.
 */
const takesTouchAction = (el: Element, { display }: CSSStyleDeclaration): boolean =>
  display === "inline" ? isPicture(el) : !/^table-(row|col|header|footer)/.test(display);

/** What a press on `on` may scroll, from the pressed element out to `edge`; with `whole`, the page itself comes last. */
export function chainOf(on: Element, edge: Element, whole: boolean, view: Realm): { readonly boxes: Box[]; readonly steps: Step[] } {
  const boxes: Box[] = [];
  const steps: Step[] = [];
  const page = whole ? (view.document.scrollingElement ?? edge) : null;
  // The position of the last element met that is out of the flow: what is between it and its frame does not scroll it.
  let out = "";
  for (let el: Element | null = on; el !== null; el = el === edge ? null : parentOf(el)) {
    const style = view.getComputedStyle(el);
    const root = el === page;
    if (out !== "" && (root || holdsFixed(style) || (out === "absolute" && style.position !== "static"))) out = "";
    // What is set on the page's root and body is the viewport's, whose own `visible` scrolls.
    const body = view.document.body;
    const own = root && el !== body && style.overflowX === "visible" && style.overflowY === "visible" && body !== null ? view.getComputedStyle(body) : style;
    const flows = (axis: Axis): boolean => {
      const overflow = axis === "x" ? own.overflowX : own.overflowY;
      return SCROLLS.test(overflow) || (root && overflow === "visible");
    };
    const viewport = page !== null && !root && el === body && page !== body;
    // One axis tells for both: next to a scrolling one, `visible` and `clip` compute to `auto` and `hidden`.
    const container = root || (!viewport && style.display !== "inline" && !isPicture(el) && !/visible|clip/.test(style.overflowX));
    const room = (axis: Axis): readonly [number, number] | null => {
      if (out !== "" || viewport || !flows(axis)) return null;
      const r = roomOf(el!, style, axis);
      return r[0] + r[1] >= 1 ? r : null;
    };
    boxes.push({ el, root });
    steps.push({
      touchAction: takesTouchAction(el, style) ? style.touchAction || "auto" : "auto",
      container,
      room: { x: room("x"), y: room("y") },
      chains: { x: !KEEPS.test(style.overscrollBehaviorX), y: !KEEPS.test(style.overscrollBehaviorY) },
    });
    if (style.position === "fixed" || (style.position === "absolute" && out === "")) out = style.position;
  }
  return { boxes, steps };
}

/** The elements that move when `el`'s end gives: its content, without what is fixed to the frame around it. */
function movers(el: Element, view: Realm): Element[] {
  const fixed = Array.from(el.querySelectorAll("*")).filter((e) => view.getComputedStyle(e).position === "fixed");
  const split = (parent: Element): Element[] =>
    Array.from(parent.children).flatMap((child) => (fixed.includes(child) ? [] : fixed.some((f) => child.contains(f)) ? split(child) : [child]));
  return split(el);
}

const still = (view: Realm): boolean => view.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** One scroller under the finger, from the drag's first move until it is at rest. */
export interface Pan {
  readonly el: Element;
  /** The finger is `travel` px from where the drag began. */
  move(travel: Vec): void;
  /** The finger caught it: it stays where it is. */
  hold(): void;
  /** The finger let go at `speed` (px/ms): it runs on, springs back or snaps, and is done. */
  release(speed: Vec): void;
  /** Ends it where it is. */
  stop(): void;
}

/** Starts moving `box` along `axes` with the finger. `done` is called once, when it is at rest. */
export function startPan({ el, root }: Box, axes: Readonly<Record<Axis, boolean>>, view: Realm, done: (pan: Pan) => void): Pan {
  const style = view.getComputedStyle(el);
  const snaps = style.scrollSnapType !== "none" && style.scrollSnapType !== "";
  const gives = { x: axes.x && style.overscrollBehaviorX !== "none", y: axes.y && style.overscrollBehaviorY !== "none" };
  const inline = (el as HTMLElement).style;
  const before = [inline.getPropertyValue("scroll-snap-type"), inline.getPropertyPriority("scroll-snap-type")] as const;
  const snap = (on: boolean): void => {
    if (!snaps) return;
    if (!on) inline.setProperty("scroll-snap-type", "none", "important");
    else if (before[0] === "") inline.removeProperty("scroll-snap-type");
    else inline.setProperty("scroll-snap-type", ...before);
  };

  const read = (): Vec => ({ x: el.scrollLeft, y: el.scrollTop });
  /** Where the drag began, where the scroller was put last, and how far its end has given. */
  let from = read();
  const began = from;
  let at = from;
  let given: Vec = { x: 0, y: 0 };
  let frame = 0;
  let over = false;
  let moving: Element[] | null = null;
  let bends: Animation[] = [];
  /** A scroll of ours whose `scrollend` is still to come, and whether one was kept from the page. */
  let owed = false;
  let kept = false;

  /** The browser's own: a page may have put another `scrollTo` on its scroller, as React Native Web does, which takes `x` and `y`. */
  const scroll = (how: "scrollTo" | "scrollBy", to: ScrollToOptions): void => Reflect.apply(view.Element.prototype[how], el, [{ ...to, behavior: "instant" }]);

  const put = (to: Vec): Vec => {
    scroll("scrollTo", { left: to.x, top: to.y });
    const now = read();
    if (now.x !== at.x || now.y !== at.y) owed = true;
    at = now;
    return now;
  };

  const bend = (frames: readonly Vec[], duration: number): void => {
    const last = bends;
    moving ??= movers(root ? view.document.body : el, view);
    const keyframes = frames.map((g) => ({ translate: `${g.x}px ${g.y}px` }));
    bends = moving.map((child) => child.animate(keyframes, { duration, fill: "backwards", composite: "add" }));
    for (const b of last) b.cancel();
    if (duration === 1) for (const b of bends) b.pause();
  };
  const bendTo = (g: Vec): void => {
    if (g.x === given.x && g.y === given.y) return;
    given = g;
    if (g.x === 0 && g.y === 0) straighten();
    else bend([g, g], 1);
  };
  const straighten = (): void => {
    for (const b of bends) b.cancel();
    bends = [];
    given = { x: 0, y: 0 };
  };
  /** Lets the ends spring back by themselves, first out further at `speed`. */
  const unbend = (speed: Vec): void => {
    const x = spring(given.x, gives.x ? speed.x : 0);
    const y = spring(given.y, gives.y ? speed.y : 0);
    if (still(view) || (given.x === 0 && given.y === 0 && speed.x === 0 && speed.y === 0)) return straighten();
    const duration = Math.max(x.duration, y.duration);
    const frames = Array.from({ length: 25 }, (_, i) => ({ x: x.at((duration * i) / 24), y: y.at((duration * i) / 24) }));
    frames[24] = { x: 0, y: 0 };
    bend(frames, duration);
    given = { x: 0, y: 0 };
  };

  // Every step of ours ends in a `scrollend`; the page hears one, when all is over, as after a finger.
  const mute = (event: Event): void => {
    if (!event.isTrusted || event.target !== (root ? view.document : el)) return;
    event.stopImmediatePropagation();
    owed = false;
    kept = true;
  };
  view.addEventListener("scrollend", mute, true);

  const finish = (): void => {
    if (over) return;
    over = true;
    view.cancelAnimationFrame(frame);
    snap(true);
    view.removeEventListener("scrollend", mute, true);
    el.removeEventListener("wheel", finish);
    if (kept && !owed) (root ? view.document : el).dispatchEvent(new view.Event("scrollend", { bubbles: root }));
    done(pan);
  };

  /** Asks the browser where it comes to rest on `axis`, with snapping on for as long as it takes. */
  const rest = (axis: Axis, landing: number): number => {
    const here = at;
    const where = (v: number): ScrollToOptions => (axis === "x" ? { left: v } : { top: v });
    snap(true);
    const result = restOf(began[axis], here[axis], landing, (start, by) => {
      scroll("scrollTo", where(start));
      if (by !== 0) scroll("scrollBy", where(by));
      return read()[axis];
    });
    snap(false);
    scroll("scrollTo", { left: here.x, top: here.y });
    at = read();
    return result;
  };

  const pan: Pan = {
    el,
    move(travel) {
      const now = read();
      // The page scrolled it too: the finger goes on from there.
      from = { x: from.x + now.x - at.x, y: from.y + now.y - at.y };
      const want = { x: axes.x ? from.x - travel.x : now.x, y: axes.y ? from.y - travel.y : now.y };
      const got = put(want);
      const pulled = (axis: Axis, size: number): number => {
        const past = got[axis] - want[axis];
        return gives[axis] && Math.abs(past) >= 1 ? give(past, size) : 0;
      };
      bendTo({ x: pulled("x", el.clientWidth), y: pulled("y", el.clientHeight) });
    },
    hold() {
      view.cancelAnimationFrame(frame);
    },
    release(speed) {
      if (over) return;
      if (given.x !== 0 || given.y !== 0) {
        unbend({ x: 0, y: 0 });
        speed = { x: 0, y: 0 };
      }
      const reduced = still(view);
      const course = (axis: Axis): Course => {
        const v = axes[axis] ? -speed[axis] : 0;
        // With reduced motion a flick carries the page nowhere but to a snap position.
        const free = flick(reduced && !snaps ? 0 : v);
        if (!snaps) return free;
        const landing = at[axis] + free.at(free.duration);
        const snapped = rest(axis, landing);
        const target = reduced && Math.abs(snapped - landing) < 1 ? at[axis] : snapped;
        const back = spring(at[axis] - target, v);
        const start = at[axis];
        return { duration: back.duration, at: (t) => target + back.at(t) - start };
      };
      const start = at;
      const ways = { x: course("x"), y: course("y") };
      const live = { x: ways.x.duration > 0, y: ways.y.duration > 0 };
      const begun = view.performance.now();
      if (!reduced) el.addEventListener("wheel", finish, { passive: true });
      const step = (): void => {
        const t = reduced ? Infinity : view.performance.now() - begun;
        const now = read();
        // The page scrolled it, or took it out: it is the page's now.
        if (!el.isConnected || Math.abs(now.x - at.x) > 2 || Math.abs(now.y - at.y) > 2) return finish();
        const when = (axis: Axis): number => Math.min(t, ways[axis].duration);
        const want = { x: live.x ? start.x + ways.x.at(when("x")) : now.x, y: live.y ? start.y + ways.y.at(when("y")) : now.y };
        const got = put(want);
        for (const axis of AXES) {
          if (!live[axis]) continue;
          const past = got[axis] - want[axis];
          if (Math.abs(past) >= 2 && !snaps && !reduced) {
            // It ran into its end: what speed is left goes into the give.
            const left = (ways[axis].at(when(axis)) - ways[axis].at(when(axis) - 8)) / 8;
            live[axis] = false;
            unbend(axis === "x" ? { x: -left, y: 0 } : { x: 0, y: -left });
          } else if (t >= ways[axis].duration) live[axis] = false;
        }
        if (live.x || live.y) frame = view.requestAnimationFrame(step);
        else finish();
      };
      if (reduced) step();
      else frame = view.requestAnimationFrame(step);
    },
    stop() {
      straighten();
      finish();
    },
  };
  snap(false);
  return pan;
}

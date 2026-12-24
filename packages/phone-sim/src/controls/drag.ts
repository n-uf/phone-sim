// A press that becomes a drag along one axis, for the ring and the arcs. The browser keeps the other axis to scroll the
// page; a press that stays still is a click.
import type { On } from "./dom.js";
import { pace } from "../internal/pace.js";

/** How far a press travels before it is a drag, px. */
const SLOP = 4;
const HELD = "data-phone-sim-held";

/**
 * Listens on `el`; returns what lets go of a drag under way. `start` may refuse, `move` goes from one place in the window
 * to the next and returns how far that was in its own measure, `end` gets the speed of it per second.
 */
export function drag(on: On, el: HTMLElement, axis: "clientX" | "clientY", start: (from: number) => boolean, move: (from: number, to: number) => number, end: (speed: number) => void): () => void {
  let press: { readonly id: number; at: number } | null = null;
  let held = false;
  let dragged = false;
  const hand = pace();
  const drop = (time = Infinity): void => {
    press = null;
    if (!held) return;
    held = false;
    el.removeAttribute(HELD);
    end(hand.speed(time));
  };

  on(el, "pointerdown", ({ button, pointerId, timeStamp, [axis]: at }) => {
    if (button || held) return;
    dragged = false;
    hand.start(timeStamp);
    press = { id: pointerId, at };
  });
  on(el, "pointermove", ({ buttons, pointerId, timeStamp, [axis]: to }) => {
    if (press?.id !== pointerId) return;
    if (!held) {
      if (Math.abs(to - press.at) < SLOP) {
        hand.add(0, timeStamp);
        return;
      }
      // It begins where it became one, or what it holds would leap by as much.
      press.at += Math.sign(to - press.at) * SLOP;
      // Lifted where nobody told us, or nothing to hold.
      if (!buttons || !start(press.at)) {
        press = null;
        return;
      }
      held = dragged = true;
      el.setAttribute(HELD, "");
      try {
        el.setPointerCapture(pointerId);
      } catch {
        return drop(); // a press by script, or one that is over already: nobody would tell of its end
      }
    }
    hand.add(move(press.at, to), timeStamp);
    press.at = to;
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    on(el, type, ({ pointerId, timeStamp, target }) => {
      // A finger is captured by what it touched, which loses it to `el` when the drag begins.
      if (press?.id === pointerId && (type !== "lostpointercapture" || target === el)) drop(type === "pointerup" ? timeStamp : Infinity);
    });
  }
  // The click after a drag is none. One made by a key has no `detail` and always counts.
  on(el, "click", (event) => {
    if (dragged && event.detail) event.stopImmediatePropagation();
    dragged = false;
  }, true);
  return drop;
}

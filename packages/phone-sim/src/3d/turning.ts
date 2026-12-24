// Turning the phone by hand: a drag on the body or just beside it, a flick that runs on, and the arrow keys while the
// body has the focus. The listeners sit on the grip, an element of our own that lies under the page.
import { LEVEL } from "./poses.js";
import { FRICTION, type Spring } from "./springs.js";

export type PhoneAxis = "yaw" | "pitch";
/** A part of the body that can be tapped: the torch, the cameras and the plate under them, the rest of the back, the edge. */
export type PhoneTapPart = "torch" | "camera" | "back" | "side";

/** A hand on the phone: the grip's own, or a control's beside it. */
export interface Hand {
  /** Stops angles and keeps them. */
  hold(...axes: PhoneAxis[]): void;
  /** Moves an angle that is held, by degrees. */
  turn(axis: PhoneAxis, by: number): void;
  /**
   * Lets it go at a speed in degrees per second, to come to rest at `to`. Without one a yaw spins on until friction
   * stops it, clicking into front, side or back if it would end close by, and a pitch comes to rest a little further on.
   */
  letGo(axis: PhoneAxis, speed?: number, to?: number): void;
}

/** Degrees per px dragged. */
const TURN = 0.36;
/** The most it tips by hand, and where it comes to rest. */
const MOST = 80;
const REST = 45;
const FAST = 900;
/** A hand that hasn't moved for this long, ms, rests: letting go then is no flick. */
const RESTED = 80;
const KEYS: Readonly<Record<string, readonly [axis: PhoneAxis, by: number] | undefined>> = { ArrowLeft: ["yaw", -15], ArrowRight: ["yaw", 15], ArrowUp: ["pitch", 10], ArrowDown: ["pitch", -10] };

const clamp = (v: number, most: number): number => Math.max(-most, Math.min(most, v));

/**
 * `fixed` says whether nothing may turn the phone, `still` whether to do without gliding; `moved` runs after every
 * change.
 */
export function createHand(springs: Readonly<Record<PhoneAxis, Spring>>, fixed: () => boolean, still: () => boolean, moved: () => void): Hand {
  return {
    hold(...axes) {
      for (const axis of axes) {
        springs[axis].held = !fixed();
        springs[axis].v = 0;
      }
    },
    turn(axis, by) {
      if (fixed()) return;
      const s = springs[axis];
      // Heavier the further it tips.
      s.x += axis === "yaw" ? by : by * Math.max(0, 1 - Math.abs(s.x + by) / MOST);
      moved();
    },
    letGo(axis, speed = 0, to) {
      const s = springs[axis];
      s.held = false;
      if (fixed()) return;
      s.v = still() ? 0 : clamp(speed, FAST);
      s.to = to ?? (axis === "yaw" ? null : clamp(s.x + s.v / FRICTION, REST));
      if (still()) s.x = s.to ??= s.x;
      moved();
    },
  };
}

/**
 * Listens on the grip. What it returns allows turning or ends it, a drag included: at once and without a flick. The
 * phone then goes on to its pose if it is `posed`, and stays where the drag had it if not. The focus stays on the grip,
 * from where the next Tab goes on: taken away, a keyboard's user would have lost the place, and the keys are the page's
 * again anyway.
 *
 * A press that doesn't become a drag is given to `tapped`, turnable or not, and leaves the phone as it was; one that
 * stops a spin has done its work with that. `over` hears where a mouse without a pressed button is, and `null` when it
 * leaves and when a drag begins. `entered` runs for the Enter key and says whether it was of use.
 */
export function attachTurning(
  grip: HTMLElement,
  springs: Readonly<Record<PhoneAxis, Spring>>,
  hand: Hand,
  tapped: (event: PointerEvent | null) => void,
  over: (event: PointerEvent | null) => void,
  entered: () => unknown,
):(allowed: boolean, posed: boolean) => void {
  /**
   * `slop`: how far it may still go before it is a drag, which one that stops a spin is at once. `yaw` and `pitch`: how far
   * it turned lately, and `span` how long that took, ms: older moves count less. A slow computer sends few of them.
   */
  let drag: { x: number; y: number; t: number; yaw: number; pitch: number; span: number; slop: number } | null = null;
  const turnable = (): boolean => grip.tabIndex >= 0;
  /** The end of a press that was no drag, or that may be none any more. */
  const release = (event: PointerEvent | null): void => {
    if (turnable()) springs.yaw.held = springs.pitch.held = false;
    drag = null;
    tapped(event);
  };

  grip.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || drag !== null) return;
    drag = { x: event.clientX, y: event.clientY, t: event.timeStamp, yaw: 0, pitch: 0, span: 0, slop: springs.yaw.to === null ? 0 : event.pointerType === "mouse" ? 4 : 10 };
    grip.setPointerCapture(event.pointerId);
    if (turnable()) hand.hold("yaw", "pitch");
  });
  // While it is captured every move is ours; a second finger has no capture and is not heard.
  grip.addEventListener("pointermove", (event) => {
    if (drag === null && event.pointerType === "mouse") over(event.buttons === 0 ? event : null);
    if (drag === null || !grip.hasPointerCapture(event.pointerId)) return;
    const { clientX: x, clientY: y, timeStamp: t } = event;
    if (drag.slop > 0) {
      const far = Math.hypot(x - drag.x, y - drag.y);
      if (far <= drag.slop) return;
      // It turns from here on, by what is left.
      drag.x += ((x - drag.x) * drag.slop) / far;
      drag.y += ((y - drag.y) * drag.slop) / far;
      drag.slop = 0;
      over(null);
    }
    if (!turnable()) return;
    const dx = (x - drag.x) * TURN;
    const dy = (drag.y - y) * TURN;
    hand.turn("yaw", dx);
    hand.turn("pitch", dy);
    // A rest before it is no part of a flick.
    drag = { ...drag, x, y, t, yaw: drag.yaw * 0.7 + dx, pitch: drag.pitch * 0.7 + dy, span: drag.span * 0.7 + Math.min(t - drag.t, RESTED) };
  });
  grip.addEventListener("pointerleave", () => over(null));
  grip.addEventListener("pointerup", (event) => {
    if (drag !== null && drag.slop > 0 && grip.hasPointerCapture(event.pointerId)) release(event);
  });
  grip.addEventListener("lostpointercapture", (event) => {
    if (drag === null) return;
    if (drag.slop > 0 || !turnable()) {
      release(null); // the browser took it, to scroll
      return;
    }
    const flick = event.timeStamp - drag.t < RESTED ? 1000 / (drag.span || 1) : 0;
    hand.letGo("pitch", drag.pitch * flick, LEVEL);
    hand.letGo("yaw", drag.yaw * flick);
    drag = null;
  });
  // With something selected on the page WebKit would drag that, and no further move nor the release would come here.
  grip.addEventListener("dragstart", (event) => event.preventDefault());
  grip.addEventListener("keydown", (event) => {
    const key = KEYS[event.key];
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Enter" && !event.repeat && entered()) event.preventDefault();
    if (key === undefined || !turnable()) return;
    event.preventDefault();
    const s = springs[key[0]];
    const to = (s.to ?? s.x) + key[1];
    hand.letGo(key[0], 0, key[0] === "yaw" ? to : clamp(to, REST));
  });

  return (allowed, posed) => {
    if (!allowed && turnable() && drag !== null) {
      release(null);
      if (!posed) {
        hand.letGo("yaw", 0, springs.yaw.x);
        hand.letGo("pitch", 0, LEVEL);
      }
    }
    grip.tabIndex = allowed ? 0 : -1;
    grip.ariaLabel = `3D phone${allowed ? ", turned by the arrow keys" : ""}`;
  };
}

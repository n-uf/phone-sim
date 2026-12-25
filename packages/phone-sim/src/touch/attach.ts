import { glassOf } from "../internal/registry.js";
import { cross, hasSwipe, holdBack, isElement, outward, parentOf, relabel, sendMouse, sendPointer, sendTouch } from "./events.js";
import { chainOf, SCROLLS, startPan, type Pan } from "./pan.js";
import { isDrag, isSlanted, mayPan, slopOf, speedOf, takerOf, type Axis, type Sample, type Step, type Vec } from "./rules.js";
import { FIELDS, FOCUSABLE, makeSpot, NO_SPOT, RINGED } from "./spot.js";

/** A point on the surface, in the CSS px of the pane it lies on. */
export interface FingerPoint {
  readonly x: number;
  readonly y: number;
  /** Which pane, where the surface has several. A press stays with the pane it began on. */
  readonly pane?: unknown;
}

/** Options of {@link attachFinger}. */
export interface AttachFingerOptions {
  /** Draw a soft round fingertip instead of the arrow, and a text caret over fields. Default `true`. */
  readonly spot?: boolean;
  /**
   * Where a point of the window lies on the surface, for a surface that is tilted or turned; `null` off it, where the
   * mouse is left alone (a press under way goes on with its last point). Default: for an element inside a frame drawn in
   * 3D, that phone's own, also when the body comes or goes later; else the target's own CSS scale.
   */
  readonly toLocal?: (clientX: number, clientY: number) => FingerPoint | null;
}

/** What {@link attachFinger} returns. */
export interface Finger {
  /**
   * Whether the finger is down: from a press on the target until its button is up, also after Escape or `stop()` has
   * ended the press. `false` for a press that stays the mouse's own (in a field, on a scrollbar, with another button).
   *
   * For a page around the frame with things of its own to close: Escape in the middle of a press belongs to the press,
   * whichever of the two listeners hears the key first. `if (event.key === "Escape" && !finger.pressed) closeDialog();`
   */
  readonly pressed: boolean;
  /** Ends a press, a drag or a flick at once and takes the fingertip away. The next move brings it back. */
  stop(): void;
  /** Lets go of the target for good. May be called twice. */
  destroy(): void;
}

type Realm = Window & typeof globalThis;

/** One press of the mouse, as the finger. */
interface Press {
  readonly id: number;
  /** The pressed element: touch events stay with it. */
  readonly on: Element;
  /** From the pressed element out to the window. An event forgets its path once it is over. */
  readonly path: readonly EventTarget[];
  /** The browser's `pointerdown`, and the last event that told where the pointer is. */
  readonly down: PointerEvent;
  last: PointerEvent;
  readonly from: FingerPoint;
  point: FingerPoint;
  readonly samples: Sample[];
  /** It caught a flick, so it is no tap. */
  readonly caught: boolean;
  /**
   * "tap": within the slop. "page": a drag that is the page's (or the mouse swipe's) to follow. "pan": it scrolls.
   * "spent": it was ended while the button is still down. "up": it was a tap, and the page hears the rest of it.
   */
  phase: "tap" | "page" | "pan" | "spent" | "up";
  /** `touchstart` was sent; the page kept the browser from scrolling and clicking there. */
  begun: boolean;
  refused: boolean;
  /** The page let a drag's `touchmove` be: whether it scrolls is settled, and no later one can be prevented. */
  settled: boolean;
  /** How many presses in a row this is, as the browser counts them. */
  count: number;
  /** The mouse swipe claimed it. */
  claimed: boolean;
  /** The element that holds the pointer by capture, as the page knows it. */
  holder: Element | null;
  /** The element the page believes the pointer is over, and what holds it: the page may take it out. */
  over: readonly Element[];
  /** What a hit test finds where the press began. */
  readonly hit: Element | null;
  pan: Pan | null;
  /** The drag's origin on the surface, and its axes. */
  origin: Vec;
}

const HOVER = ["pointermove", "pointerrawupdate", "pointerover", "pointerout", "pointerenter", "pointerleave", "mousemove", "mouseover", "mouseout", "mouseenter", "mouseleave"];
const PRESSING = ["pointerup", "pointercancel", "gotpointercapture", "lostpointercapture", "mousedown", "mouseup", "click", "dblclick", "auxclick", "contextmenu", "dragstart", "selectstart"];
const HEARD = [...HOVER, ...PRESSING];
const STILL: Vec = { x: 0, y: 0 };
const INERT: Finger = { pressed: false, stop() {}, destroy() {} };

/** `read()`, or `undefined` where the browser refuses it (a window that has gone to another origin). */
function safely<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

/** A control that hears no mouse button, nor does what is in it. A fieldset only passes it on. */
const DISABLED = ":disabled:not(fieldset)";

/** Whether an element on `path` matches `selector`. */
const matching = (path: readonly EventTarget[], selector: string): boolean => path.some((node) => isElement(node) && node.matches(selector));

/** The windows around `view` that this one may listen to, the outermost last. */
function windowsAround(view: Window): Window[] {
  const list: Window[] = [];
  for (let w = view; w.parent !== w; w = w.parent) {
    if (safely(() => w.parent.document) === undefined) break;
    list.push(w.parent);
  }
  return list;
}

/** Whether a mouse button that goes down is the only one: then no release of an earlier one is still to come. */
const alone = ({ button, buttons }: PointerEvent): boolean => buttons === [1, 4, 2][button];

/** Whether a press at `event` is on `el`'s scrollbar, in `el`'s own px at any angle. */
function onScrollbar(el: Element, event: MouseEvent, view: Realm): boolean {
  if (el === el.ownerDocument.documentElement) return event.clientX >= el.clientWidth || event.clientY >= el.clientHeight;
  const style = view.getComputedStyle(el);
  // What is in a line has no client box, whatever scrolling size a browser gives it.
  if (el.clientWidth === 0 || !SCROLLS.test(style.overflow)) return false;
  const x = event.offsetX - el.clientLeft + Number.parseFloat(style.borderLeftWidth);
  const y = event.offsetY - el.clientTop + Number.parseFloat(style.borderTopWidth);
  return x < 0 || y < 0 || x >= el.clientWidth || y >= el.clientHeight;
}

/**
 * Turns the mouse into one finger on `target`, an element or a same-origin window, until `destroy()`.
 *
 * What is inside hears a finger: pointer events with `pointerType: "touch"`, touch events, no hover, and after a tap
 * the mouse events a browser makes up, with the browser's own trusted click; if the page has put something else at the
 * point of the press by then, that is what is tapped, with a click made by script. A drag scrolls what `touch-action` and
 * `overscroll-behavior` let it, a flick runs on, a snapping scroller comes to rest where the browser says, and an end
 * gives and springs back. Fields, scrollbars, the wheel, other buttons, pens and real fingers are left as they are.
 * Escape, another button, a real finger or a pen in the middle of a press gives the press up.
 *
 * A press that a mouse swipe claims scrolls nothing. Idle, it listens on `target` alone; a press adds listeners on the
 * windows around it until the button is up. A window is let go when its page is left: attach again to the next page, or
 * to the same one when it comes back from the browser's cache. A window of another origin gives a handle that does
 * nothing.
 */
export function attachFinger(target: Element | Window, options: AttachFingerOptions = {}): Finger {
  const whole = safely(() => isElement(target)) !== true;
  const doc = safely(() => (whole ? (target as Window).document : (target as Element).ownerDocument));
  const win = doc?.defaultView;
  if (doc == null || win == null || doc.documentElement === null) return INERT;
  const view = win as Realm;
  const edge = whole ? doc.documentElement : (target as Element);
  const home: EventTarget = whole ? view : edge;

  const life = new AbortController();
  let press: Press | null = null;
  /** The listeners of a press, on until the turn of its release is over. */
  let watch: AbortController | null = null;
  /** After a release: what its click is. */
  let click: "tap" | "drag" | null = null;
  /** What moves by itself, or is held still by the finger that caught it. */
  const pans = new Set<Pan>();
  const held = new Set<Pan>();
  /** The last pointer was a mouse, so the mouse events are its own and not made of a finger or a pen. */
  let mouse = true;
  /** A press is under way that stays the mouse's own: in a field, on a scrollbar, with another button. */
  let native = false;
  /** Another button went down in the middle of a press: until all are up, the page hears nothing of the mouse. */
  let chord = false;
  /** The window hears the press for the finger, not the target. */
  let outer = false;
  /** The element the page believes the mouse is over, after a tap, and what holds it. */
  let hovered: readonly Element[] = [];

  const spot = options.spot === false ? NO_SPOT : makeSpot(edge, view);

  const local = (event: PointerEvent): FingerPoint | null => {
    let { toLocal } = options;
    // Asked every time, because the 3D body around the frame may come and go. A framed page has px of its own.
    for (let el: Element | null = whole ? null : edge; el !== null && toLocal === undefined; el = parentOf(el)) toLocal = glassOf(el);
    if (toLocal !== undefined) return toLocal(event.clientX, event.clientY);
    if (whole) return { x: event.clientX, y: event.clientY };
    // From the surface's own corner, so that a scale that changes in the middle of a drag moves nothing by itself.
    const { left, top, width } = edge.getBoundingClientRect();
    const scale = width / (edge as HTMLElement).offsetWidth || 1;
    return { x: (event.clientX - left) / scale, y: (event.clientY - top) / scale };
  };
  const inner = (event: Event): Element => {
    const el = event.composedPath()[0];
    return isElement(el) ? el : edge;
  };
  const hush = (event: Event): void => event.stopImmediatePropagation();
  const atRest = (pan: Pan): void => {
    pans.delete(pan);
    held.delete(pan);
  };
  /** What the finger caught goes on: it springs back, snaps, or stays. */
  const free = (): void => {
    for (const pan of held) {
      held.delete(pan);
      pan.release(STILL);
    }
  };
  /** The press has ended, by itself or through a listener of the page. */
  const over = (p: Press): boolean => press !== p || p.phase === "spent";

  /** `touchstart`, once the page has heard the browser's `pointerdown`. */
  const begin = (p: Press): void => {
    if (p.begun) return;
    p.begun = true;
    p.refused = !sendTouch(p.on, "touchstart", p.down, view, !p.caught);
  };

  /** The pointer leaves the page, as a finger's does when it is lifted or taken over. */
  const leave = (p: Press, type: "pointerup" | "pointercancel", at: Element | null): void => {
    const send = (el: Element | null, name: string): unknown => el && press === p && sendPointer(el, name, p.last, view);
    send(at, type);
    send(p.holder, "lostpointercapture");
    p.holder = null;
    go(p, "pointer", p.over, []);
  };
  /** The boundary events of a press, for as long as it is this one. */
  const go = (p: Press, kind: "pointer" | "mouse", from: readonly Element[], to: readonly Element[]): void => cross(kind, from, to, p.last, view, () => press === p);
  /**
   * The pointer goes on to another element: one that took it by capture, or where the page let go of it. `null`: to none of
   * the target's.
   */
  const onto = (p: Press, at: Element | null): void => {
    const was = p.over;
    if (was[0] === at) return;
    p.over = outward(at, edge);
    go(p, "pointer", was, p.over);
  };
  /** The elements on `path`, out to the target. */
  const upToEdge = (path: readonly EventTarget[]): readonly Element[] => path.slice(0, path.indexOf(edge) + 1).filter(isElement);
  /** The element of the target that `event`, heard on the window, is for. */
  const forUs = (p: Press, event: Event): Element | null => {
    const at = inner(event);
    // The window doesn't see a target inside a closed shadow root that the pressed element is slotted into.
    return whole || at === p.on || event.composedPath().includes(edge) ? at : null;
  };

  /** Holds the pointer on the target, so a drag that leaves the frame is still followed. */
  const grab = (p: Press): void => {
    safely(() => edge.setPointerCapture(p.id));
  };

  const letGo = (p: Press, speed: Vec = STILL): void => {
    p.pan?.release(speed);
    p.pan = null;
    free();
  };

  /** The page hears that the press was taken away; the button may still be down. */
  const cancel = (p: Press): void => {
    if (p.phase === "spent" || p.phase === "up") return;
    begin(p);
    if (over(p)) return;
    const panned = p.phase === "pan";
    p.phase = "spent";
    if (!panned) {
      leave(p, "pointercancel", p.holder ?? p.on);
      if (press !== p) return;
      grab(p);
    }
    sendTouch(p.on, "touchcancel", p.last, view, false);
    letGo(p);
  };

  /** Takes a press's listeners off. */
  const unwatch = (): void => {
    watch?.abort();
    watch = null;
    outer = false;
    chord = false;
    click = null;
  };
  /** What the browser still makes of a release comes in this same turn; then nobody listens any more. */
  const unwatchSoon = (): void => {
    const mine = watch;
    view.setTimeout(() => {
      if (watch === mine) unwatch();
    }, 0);
  };
  /** The button is up, or was lost. Its click comes in this same turn. */
  const end = (p: Press, tap: boolean): void => {
    press = null;
    p.on.removeEventListener("pointerdown", watchPress);
    click = tap ? "tap" : "drag";
    safely(() => {
      if (edge.hasPointerCapture(p.id)) edge.releasePointerCapture(p.id);
    });
    if (!chord) unwatchSoon();
  };
  const lose = (): void => {
    if (press === null) return;
    const p = press;
    cancel(p);
    end(p, false);
  };

  /** Another button is down with the finger's: the press is given up, and the page hears only that. */
  const chorded = (event: PointerEvent): void => {
    if (press !== null && event.button > 0) {
      chord = true;
      cancel(press);
    }
    // Not the boundary events: WebKit's say that no button is down when the pointer only changes hands.
    if (/^pointer(move|down|up|cancel)$/.test(event.type)) {
      if (press !== null && (event.buttons & 1) === 0) end(press, false);
      // The last button is up.
      if (event.buttons === 0) unwatchSoon();
      if (press !== null) spot.at(event.clientX, event.clientY, true, press.on);
    }
    event.preventDefault();
    hush(event);
  };

  const pull = (p: Press): void => p.pan?.move({ x: p.point.x - p.origin.x, y: p.point.y - p.origin.y });

  /** The drag is the browser's to scroll with, if `touch-action` lets it go this way. */
  const scroll = (p: Press, at: Element | null): void => {
    const travel = { x: p.point.x - p.from.x, y: p.point.y - p.from.y };
    const main: Axis = Math.abs(travel.x) > Math.abs(travel.y) ? "x" : "y";
    const { boxes, steps }: { boxes: { el: Element; root: boolean }[]; steps: Step[] } = chainOf(p.on, edge, whole, view);
    const sign = -Math.sign(travel[main]);
    if (!mayPan(steps, main, sign)) return;
    p.phase = "pan";
    leave(p, "pointercancel", at);
    if (over(p)) return;
    grab(p);
    const index = takerOf(steps, main, sign);
    if (index < 0) return;
    const box = boxes[index]!;
    const along = (axis: Axis): boolean => steps[index]!.room[axis] !== null && (mayPan(steps, axis, -1) || mayPan(steps, axis, 1));
    const both = isSlanted(travel);
    const axes = { x: main === "x" || (both && along("x")), y: main === "y" || (both && along("y")) };
    for (const pan of held) if (pan.el === box.el) pan.stop();
    p.pan = startPan(box, axes, view, atRest);
    pans.add(p.pan);
    pull(p);
  };

  const onDown = (event: PointerEvent): void => {
    if (!event.isTrusted) return;
    mouse = event.pointerType === "mouse";
    if (mouse && event.button > 0 && alone(event)) {
      lose();
      unwatch();
    }
    if (press !== null) {
      // Some browsers send another button's press as a `pointerdown`, others as a move.
      if (mouse && event.button > 0) return chorded(event);
      // A real finger or a pen takes over.
      if (!mouse) cancel(press);
    }
    let caught = false;
    // Any finger, pen or button stops what still runs.
    for (const pan of pans) {
      if (press?.pan === pan) continue;
      caught = true;
      if (mouse && event.button === 0) {
        pan.hold();
        held.add(pan);
      } else pan.stop();
    }
    if (!mouse) return spot.hide();
    // Until the finger takes it, the press is the mouse's own: then the page's own cursor shows, wherever it goes.
    native = true;
    if (event.button !== 0) return spot.hide();
    lose();
    unwatch();
    const path = event.composedPath();
    const within = upToEdge(path);
    const on = inner(event);
    const from = local(event);
    if (from === null || matching(within, FIELDS) || onScrollbar(on, event, view)) {
      spot.hide();
      return free();
    }
    native = false;
    relabel(event);
    // Nobody hears a `mousedown` on a disabled control, yet it moves the focus: a finger does that with its lift.
    if (matching(path, DISABLED)) holdBack(event);
    const p: Press = {
      id: event.pointerId,
      on,
      path,
      down: event,
      last: event,
      from,
      point: from,
      samples: [{ x: from.x, y: from.y, t: event.timeStamp }],
      caught,
      phase: "tap",
      begun: false,
      refused: false,
      settled: false,
      count: 1,
      claimed: false,
      holder: null,
      over: within,
      hit: hit(event.clientX, event.clientY),
      pan: null,
      origin: from,
    };
    press = p;
    spot.at(event.clientX, event.clientY, true, on);
    go(p, "pointer", [], within);
    safely(() => on.setPointerCapture(event.pointerId));
    // The mouse swipe listens on the window from its own `pointerdown` on, a capturing one: the finger's listeners go after
    // those. Not capturing here, because on the target itself one more of those would only hear the next press.
    // It hears Escape in its own window alone, so the focus goes there with the press, as under a pressed mouse.
    if (hasSwipe(within)) {
      on.addEventListener("pointerdown", watchPress, { once: true, signal: life.signal });
      if (!doc.hasFocus()) view.focus();
    } else watchPress();
    // The browser sends no `mousedown` after a `pointerdown` the page prevented.
    view.setTimeout(() => {
      if (press === p) begin(p);
    }, 0);
  };

  const onMove = (event: PointerEvent): void => {
    const p = press;
    if (p === null || event.pointerId !== p.id) return;
    // The release never reached the page.
    if ((event.buttons & 1) === 0) return lose();
    begin(p);
    if (press === p) follow(p, event);
  };
  /** The finger is where `event` says. */
  const follow = (p: Press, event: PointerEvent): void => {
    p.last = event;
    const at = forUs(p, event);
    const point = local(event);
    if (point !== null && point.pane === p.from.pane) p.point = point;
    spot.at(event.clientX, event.clientY, true, p.on);
    p.samples.push({ x: p.point.x, y: p.point.y, t: event.timeStamp });
    if (p.samples.length > 32) p.samples.shift();
    if (p.phase === "spent") return;
    if (!p.claimed && doc.documentElement.hasAttribute("data-phone-sim-swiping")) {
      p.claimed = true;
      letGo(p);
    }
    if (p.phase === "pan") {
      sendTouch(p.on, "touchmove", event, view, false);
      if (press === p) pull(p);
      return;
    }
    onto(p, at);
    if (at && !over(p)) sendPointer(at, "pointermove", event, view);
    if (over(p)) return;
    if (p.phase === "tap") {
      const screen = { x: event.clientX - p.down.clientX, y: event.clientY - p.down.clientY };
      const travel = { x: p.point.x - p.from.x, y: p.point.y - p.from.y };
      if (!p.claimed && !isDrag(travel, screen)) return;
      p.phase = "page";
      const slop = slopOf(travel);
      p.origin = { x: p.from.x + slop.x, y: p.from.y + slop.y };
      // As under a pressed mouse: Escape is then this page's to hear, not first that of a page around it.
      if (!doc.hasFocus()) view.focus();
      if (over(p)) return;
    }
    const allowed = sendTouch(p.on, "touchmove", event, view, !p.settled);
    if (over(p) || p.phase !== "page" || p.settled) return;
    // The page may hold the scrolling back for a while; it then begins from the last point it was held at.
    if (!allowed || p.refused) p.origin = p.point;
    else {
      p.settled = true;
      if (!p.claimed) scroll(p, at);
    }
  };

  /** What lies at a point of the window, inside open shadow roots too. */
  const hit = (x: number, y: number, root: DocumentOrShadowRoot = doc): Element | null => {
    const el = root.elementFromPoint(x, y);
    const own = el?.shadowRoot;
    // Beside all that is in it, a root answers with its host.
    return own && own !== root ? (hit(x, y, own) ?? el) : el;
  };
  /**
   * Whether the pressed element has only moved, as a button that sinks or shrinks under the press: a hit test finds it at
   * the nearest point of its box. One that the page has hidden is not found.
   */
  const moved = ({ on, down }: Press): boolean => {
    const { left, right, top, bottom } = on.getBoundingClientRect();
    const inside = (from: number, at: number, to: number): number => Math.max(from, Math.min(at, to - 1));
    return on.contains(hit(inside(left, down.clientX, right), inside(top, down.clientY, bottom)));
  };

  /**
   * What a browser does by itself on a tap: the mouse events, the focus and the click. Returns whether the click is the
   * browser's own to send, a trusted one: it is for the pressed element, as long as that is there, if only a little moved.
   * If the page has put something else at the point of the press by now, all of it is for that one, and the click is made
   * here. The page is asked once, and at that point: a finger that lifts a few px on is still on the same element.
   */
  const tapped = (p: Press): boolean => {
    const { last, count } = p;
    const now = hit(p.down.clientX, p.down.clientY);
    // The same answer is enough: an area of an image is pressed, but a hit test names the image. So is one that holds the
    // pressed element, which has moved from under the point then.
    const stays = p.on.isConnected && (now === p.hit || (p.path.includes(now!) && moved(p)));
    const at = stays ? p.on : now;
    const path = stays ? p.path : outward(at, doc.documentElement);
    // Nothing of the target's is there any more, or a page of its own, which this one can't tap.
    if (at === null || !path.includes(edge) || (!stays && at.localName === "iframe")) return false;
    const send = (type: string, detail = count): boolean => press === p && sendMouse(at, type, last, view, null, detail);
    const was = hovered;
    hovered = upToEdge(path);
    if (was[0] !== at) go(p, "mouse", was, hovered);
    const heard = !matching(path, DISABLED);
    // A page that prevented `pointerdown` hears no more of the mouse than that it is there, and the click.
    if (!p.down.defaultPrevented) {
      send("mousemove", 0);
      if (!heard || send("mousedown")) focus(p, path);
      if (heard) send("mouseup");
    }
    if (stays) return true;
    if (heard && press === p) {
      sendPointer(at, "click", last, view, null, count);
      if (count % 2 === 0) send("dblclick");
    }
    return false;
  };
  const focus = (p: Press, path: readonly EventTarget[]): void => {
    if (!doc.hasFocus()) view.focus();
    for (const el of path) {
      if (press !== p) return;
      if (!isElement(el)) continue;
      // A scroller takes the focus from a script and from the keyboard, but not from a finger. What is open for writing does, though
      // it has no `tabIndex`, but nothing in it: a page may have opened it under the finger just now.
      const open = (el as HTMLElement).isContentEditable && el.hasAttribute("contenteditable");
      const shadow = el.shadowRoot?.delegatesFocus === true && el.shadowRoot;
      if ((el as HTMLElement).tabIndex < 0 && !el.hasAttribute("tabindex") && !open && !shadow) continue;
      // A finger draws no ring around a button. A field has one however it got the focus, also from an element that hands it on to
      // the first in it; where that is an element of the page's own again, the browser decides.
      const ring = open || (shadow ? shadow.querySelector(FOCUSABLE)?.matches(RINGED) !== false : el.matches(RINGED));
      const root = el.getRootNode() as Document | ShadowRoot;
      // `<body>` is the active element also where nothing has the focus.
      if (open || root.activeElement !== el) (el as HTMLElement).focus?.({ preventScroll: true, ...(!ring && { focusVisible: false }) });
      if ((el !== doc.body || open) && root.activeElement === el) return;
    }
    (doc.activeElement as HTMLElement | null)?.blur?.();
  };

  const onUp = (event: PointerEvent): void => {
    const p = press;
    if (p === null || event.pointerId !== p.id || event.button !== 0) return;
    begin(p);
    // A busy page may hear of the last way the hand went by the release alone.
    if (press === p && (event.clientX !== p.last.clientX || event.clientY !== p.last.clientY)) follow(p, event);
    if (press !== p) return;
    p.last = event;
    let tap = false;
    if (p.phase === "pan") {
      sendTouch(p.on, "touchend", event, view, false);
      letGo(p, speedOf(p.samples, event.timeStamp));
    } else if (p.phase !== "spent") {
      const still = p.phase === "tap";
      p.phase = "up";
      // The page may have taken out the one that held the pointer.
      const at = forUs(p, event);
      onto(p, at);
      leave(p, "pointerup", at);
      const allowed = press === p && sendTouch(p.on, "touchend", event, view, !p.settled);
      if (press !== p) return;
      tap = still && allowed &&!p.refused && !p.caught && !p.claimed;
      letGo(p);
      tap &&= tapped(p);
    }
    if (press !== p) return;
    spot.at(event.clientX, event.clientY, false, p.on);
    end(p, tap);
  };

  /** Everything but `pointerdown`, idle and during a press. */
  const onEvent = (event: Event): void => {
    if (!event.isTrusted) return;
    const e = event as PointerEvent;
    const { type } = event;
    const pointing = type.startsWith("pointer") || type.endsWith("capture");
    if (pointing) mouse = e.pointerType === "mouse";
    if (!mouse) return type === "pointermove" ? spot.hide() : undefined;
    // A second button's release was lost: no button is down any more, and this move is an ordinary one.
    if (chord && type === "pointermove" && e.buttons === 0) {
      lose();
      unwatch();
    }
    const p = press;
    // A click with no count is the keyboard's.
    if (chord ? type !== "click" || e.detail > 0 : p !== null && e.button > 0 && (type === "pointermove" || type === "mousedown")) return chorded(e);
    if (HOVER.includes(type)) {
      if (p === null) {
        if (e.buttons === 0) native = false;
        if (native) return;
        if (type === "pointermove") {
          // Just after a release the window still listens: a move beside the target is none of the finger's.
          if (!event.composedPath().includes(edge)) return;
          if (local(e) === null) return spot.hide();
          spot.at(e.clientX, e.clientY, false, inner(event));
        } else if ((type === "pointerout" && e.relatedTarget === null) || (type === "pointerleave" && event.target === edge)) spot.hide();
      } else if (type === "pointermove") onMove(e);
      return hush(event);
    }
    if (type.endsWith("capture")) {
      if (e.pointerId !== p?.id) return click === null ? undefined : hush(event);
      if (p.phase === "pan" || p.phase === "spent") return hush(event);
      relabel(event);
      p.holder = type === "gotpointercapture" ? forUs(p, event) : null;
      if (p.holder !== null) onto(p, p.holder);
      return;
    }
    if (p !== null) {
      if (type === "pointerup") {
        if (e.pointerId !== p.id) return;
        onUp(e);
        return hush(event);
      }
      if (type === "pointercancel" || type === "contextmenu") {
        lose();
        return type === "pointercancel" ? hush(event) : undefined;
      }
      if (type === "dragstart" || type === "selectstart") return event.preventDefault();
      if (type === "mousedown" && e.button === 0) {
        begin(p);
        p.count = e.detail || 1;
        // No focus, selection or drag of the mouse's own.
        event.preventDefault();
        return hush(event);
      }
      return;
    }
    if (click === null) return;
    if (type === "mouseup" && e.button === 0) return hush(event);
    // A click from the keyboard, an assistive tool or `element.click()` has no count.
    if ((type !== "click" && type !== "dblclick") || e.detail === 0) return;
    if (click === "drag") {
      event.preventDefault();
      return hush(event);
    }
    if (type === "click") relabel(event);
  };

  /** Listens on the window, and on those around it, for as long as the press lasts. */
  const watchPress = (): void => {
    const p = press;
    p?.on.removeEventListener("pointerdown", watchPress);
    if (p === null || watch !== null) return;
    const mine = (watch = new AbortController());
    const once = { capture: true, signal: watch.signal };
    // A window's own listeners are the first there, before the page's; they stay unless the swipe has to come first.
    outer = !whole || hasSwipe(p.path);
    if (outer) for (const type of HEARD) view.addEventListener(type, onEvent, once);
    // WebKit goes on to send the mouse's own to an element that has left the page, where no window hears them.
    for (const type of ["mousedown", "mouseup"]) p.on.addEventListener(type, (event) => p.on.isConnected || onEvent(event), once);
    const around = windowsAround(view);
    const onKey = (event: KeyboardEvent): void => {
      // What has been given up is over; a key still held down is the same Escape.
      if (event.key !== "Escape" || press !== p || (p.phase === "spent" && !event.repeat)) return;
      event.preventDefault();
      cancel(p);
    };
    // A swipe that is given up keeps Escape to itself, but says so on `<html>`, there and then.
    doc.documentElement.addEventListener("phone-sim-swiping", () => press === p && cancel(p), once);
    // Beside the target. Another press there: a finger or a pen takes over, and one of the mouse says that the releases
    // before it were lost. Or the release itself, where the browser gives it to the page around the frame.
    const beside = (event: PointerEvent): void => {
      if (!event.isTrusted) return;
      const pressing = event.type === "pointerdown";
      if (event.pointerType !== "mouse") {
        if (pressing && press === p) cancel(p);
      } else if (pressing ? alone(event) : (event.buttons & 1) === 0) {
        lose();
        // Also just after a tap, when its click is still looked for: this press will have one of its own.
        if (pressing || (chord && event.buttons === 0)) unwatch();
      }
    };
    const all = [view, ...around];
    for (const w of all) {
      w.addEventListener("keydown", onKey, once);
      if (w !== view || !whole) w.addEventListener("pointerdown", beside, once);
      if (w !== view) for (const type of ["pointerup", "pointermove"] as const) w.addEventListener(type, beside, once);
      const onBlur = (event: Event): void => {
        // The window's own, not that of an element in it.
        if ((event.target as Partial<Node> | null)?.nodeType !== undefined) return;
        // The focus may only have gone from one of these windows to another; a moment later it is there.
        view.setTimeout(() => {
          if (watch !== mine || safely(() => all[all.length - 1]!.document.hasFocus()) === true) return;
          // Whatever button is still down, its release may never come here.
          lose();
          unwatchSoon();
        }, 0);
      };
      w.addEventListener("blur", onBlur, once);
    }
    view.addEventListener("pagehide", stop, once);
  };

  /** The same events on the target: hover while no button is down, and a press whose window listeners are not on yet. */
  const onHome = (event: Event): void => {
    // The finger's own events pass here too, while the mouse swipe has not heard of the press yet.
    if (outer || !event.isTrusted) return;
    if (press !== null) watchPress();
    onEvent(event);
  };

  const stop = (): void => {
    if (press !== null) cancel(press);
    for (const pan of pans) pan.stop();
    spot.hide();
  };
  const finger: Finger = {
    get pressed() {
      return press !== null;
    },
    stop: () => void safely(stop),
    destroy() {
      if (life.signal.aborted) return;
      safely(stop);
      life.abort();
      safely(unwatch);
      press = null;
      hovered = [];
      safely(spot.destroy);
    },
  };

  const opts = { capture: true, signal: life.signal };
  home.addEventListener("pointerdown", onDown as EventListener, opts);
  for (const type of HEARD) home.addEventListener(type, onHome, opts);
  if (whole) view.addEventListener("pagehide", finger.destroy, opts);
  return finger;
}

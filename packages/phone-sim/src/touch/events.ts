// The events a page hears from the finger: the browser's own ones relabelled where they fit, the rest made here, in the
// page's own realm. This is the only place in the library that makes touch events.

type Realm = Window & typeof globalThis;

/** The attribute the mouse swipe puts on an element it listens on. */
const SWIPE_SURFACE = "data-phone-sim-swipe";

/** Whether a value is an element, across documents and realms. */
export const isElement = (value: unknown): value is Element => (value as Node | null)?.nodeType === 1;

/** Defines `name` on this one event, over its prototype's. */
const define = (event: Event, name: string, get: () => unknown): void => void Object.defineProperty(event, name, { configurable: true, get });

/**
 * Makes the browser's own mouse event say `pointerType: "touch"`, and still say `"mouse"` to a mouse swipe on its
 * surface, which only takes a mouse and has the first word on every press.
 */
export function relabel(event: Event): void {
  define(event, "pointerType", () => {
    const at = event.currentTarget;
    return event.type === "pointerdown" && event.eventPhase < 3 && isElement(at) && at.hasAttribute(SWIPE_SURFACE) ? "mouse" : "touch";
  });
}

/** Keeps the browser from what it does by itself on this event, while the page sees only what it prevents on its own. */
export function holdBack(event: Event): void {
  let prevented = false;
  event.preventDefault();
  define(event, "defaultPrevented", () => prevented);
  define(event, "preventDefault", () => () => void (prevented = true));
}

/** Whether a mouse swipe listens somewhere on `path`. */
export const hasSwipe = (path: readonly EventTarget[]): boolean => path.some((node) => isElement(node) && node.hasAttribute(SWIPE_SURFACE));

/** The browser's event a made one takes its place, keys and pointer from. */
export type Source = PointerEvent;

const shared = (from: Source, view: Realm): UIEventInit & EventModifierInit => ({
  view,
  composed: true,
  ctrlKey: from.ctrlKey,
  shiftKey: from.shiftKey,
  altKey: from.altKey,
  metaKey: from.metaKey,
});
const place = (from: Source): Record<"clientX" | "clientY" | "screenX" | "screenY", number> => ({
  clientX: from.clientX,
  clientY: from.clientY,
  screenX: from.screenX,
  screenY: from.screenY,
});

/** Buttons a mouse or pointer event of this type carries. */
const HELD = /move|down/;

function mouseInit(type: string, from: Source, view: Realm, related: Element | null): MouseEventInit {
  const plain = !/enter|leave/.test(type);
  return {
    ...shared(from, view),
    ...place(from),
    bubbles: plain,
    composed: plain,
    cancelable: plain && !/cancel|capture/.test(type),
    relatedTarget: related,
    button: type === "pointermove" ? -1 : 0,
  };
}

/** Sends the finger's pointer event `type` to `target`; of a `click`, the `detail`th in a row. */
export function sendPointer(target: EventTarget, type: string, from: Source, view: Realm, related: Element | null = null, detail = 0): void {
  const init: PointerEventInit = {
    ...mouseInit(type, from, view, related),
    detail,
    pointerId: from.pointerId,
    pointerType: "touch",
    isPrimary: true,
    buttons: HELD.test(type) ? 1 : 0,
    pressure: HELD.test(type) ? 0.5 : 0,
  };
  // A page that draws reads every point the browser put together into one move.
  if (type === "pointermove") {
    init.coalescedEvents = from.getCoalescedEvents?.() ?? [];
    init.coalescedEvents.forEach(relabel);
  }
  target.dispatchEvent(new view.PointerEvent(type, init));
}

/** Sends the mouse event `type` a browser makes up after a tap, the `detail`th in a row. Returns whether the page let it be. */
export function sendMouse(target: EventTarget, type: string, from: Source, view: Realm, related: Element | null = null, detail = 0): boolean {
  const down = type === "mousedown";
  const event = new view.MouseEvent(type, { ...mouseInit(type, from, view, related), buttons: down ? 1 : 0, detail });
  // Firefox takes a made press on a label for one somewhere else, and the click after it for the end of a drag: the label's
  // field gets neither the click nor the focus. Held back, the press does not count for it.
  if (down) holdBack(event);
  target.dispatchEvent(event);
  return !event.defaultPrevented;
}

/** Sends the touch event `type`, which stays with the element the press began on. Returns whether the page let it be. */
export function sendTouch(target: Element, type: string, from: Source, view: Realm, cancelable = true): boolean {
  const { clientX, clientY } = from;
  const point = { ...place(from), identifier: 0, target, pageX: clientX + view.scrollX, pageY: clientY + view.scrollY, radiusX: 11, radiusY: 11, rotationAngle: 0, force: 1 };
  const down = type === "touchstart" || type === "touchmove";
  const init = { ...shared(from, view), bubbles: true, cancelable };
  let event: Event;
  try {
    const touches = [new view.Touch(point)];
    event = new view.TouchEvent(type, { ...init, touches: down ? touches : [], targetTouches: down ? touches : [], changedTouches: touches });
  } catch {
    // A desktop browser without touch events: the same fields on a plain event.
    event = new view.UIEvent(type, init);
    const list = (...items: object[]): unknown => Object.assign(items, { item: (i: number) => items[i] ?? null });
    define(event, "changedTouches", () => list(point));
    for (const name of ["touches", "targetTouches"]) define(event, name, () => (down ? list(point) : list()));
    for (const name of ["ctrlKey", "shiftKey", "altKey", "metaKey"] as const) define(event, name, () => from[name]);
  }
  return target.dispatchEvent(event);
}

/** `el`'s parent as events go: its slot, its shadow root's host, or its parent. */
export function parentOf(el: Element): Element | null {
  const parent = el.assignedSlot ?? el.parentNode;
  return isElement(parent) ? parent : isElement((parent as ShadowRoot | null)?.host) ? (parent as ShadowRoot).host : null;
}

/** `el` and what holds it, out to `edge` (included). */
export function outward(el: Element | null, edge: Element): Element[] {
  const list: Element[] = [];
  for (let e = el; e !== null; e = e === edge ? null : parentOf(e)) list.push(e);
  return list;
}

/**
 * The boundary events of a finger (or the mouse a browser makes of it) going from one element to another, each given with
 * what holds it, as {@link outward} lists it. An element that has left the page since hears nothing; what held it does.
 * `goes` is asked before each: a listener of the page may have ended it all.
 */
export function cross(kind: "pointer" | "mouse", left: readonly Element[], entered: readonly Element[], source: Source, view: Realm, goes: () => boolean): void {
  const send = (el: Element, type: string, related: Element | null): unknown => goes() && (kind === "pointer" ? sendPointer : sendMouse)(el, kind + type, source, view, related);
  const [from = null] = left;
  const [to = null] = entered;
  if (from?.isConnected) send(from, "out", to);
  for (const el of left) if (el.isConnected && !entered.includes(el)) send(el, "leave", to);
  if (to !== null) send(to, "over", from);
  for (const el of [...entered].reverse()) if (!left.includes(el)) send(el, "enter", from);
}

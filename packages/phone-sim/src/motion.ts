/**
 * `@n-uf/phone-sim/motion`: the bridge to `@n-uf/motion`'s paged swipe. A sink that hands each mouse swipe to
 * `dispatchSwipeMouse`, so `pagedSwipeOn` elements under the pointer page under the mouse as they do under a finger.
 * Needs the optional peer `@n-uf/motion`.
 */
import { dispatchSwipeMouse, type SwipeHost } from "@n-uf/motion/browser";
import type { MouseSwipeSink } from "./dom/attach.js";

/** Options of {@link motionSwipeSink}. */
export interface MotionSwipeSinkOptions {
  /** The host `dispatchSwipeMouse` builds its events with. Default: the global one. */
  readonly host?: SwipeHost;
}

/** A sink that sends every mouse swipe to `@n-uf/motion`'s `dispatchSwipeMouse`, on the pressed element. */
export function motionSwipeSink(options: MotionSwipeSinkOptions = {}): MouseSwipeSink {
  const host = options.host;
  return {
    onStart: (e) => void dispatchSwipeMouse(e.target, { type: "mouse-start", x: e.x, y: e.y, elapsed: e.elapsed }, host),
    onMove: (e) => void dispatchSwipeMouse(e.target, { type: "mouse-move", x: e.x, y: e.y }, host),
    onEnd: (e) => void dispatchSwipeMouse(e.target, { type: "mouse-end" }, host),
    onCancel: (e) => void dispatchSwipeMouse(e.target, { type: "cancel" }, host),
  };
}

/** The selector {@link connectPhoneSimMotion} looks for. */
export const PHONE_SIM_MOTION_SELECTOR = "[data-phone-sim-motion]";

/** An element that takes a sink: `<phone-sim>`, upgraded or not yet. */
interface SinkHolder extends Element {
  sink?: MouseSwipeSink | null;
}

/**
 * Gives every `<phone-sim>` marked `data-phone-sim-motion` under `root` (default: the document) a
 * {@link motionSwipeSink}, and nothing else on the page. Returns a function that takes the sinks back.
 */
export function connectPhoneSimMotion(root?: ParentNode, options: MotionSwipeSinkOptions = {}): () => void {
  const scope: ParentNode | undefined = root ?? (globalThis as { document?: Document }).document;
  if (scope == null) return () => {};
  const elements: SinkHolder[] = [];
  if ((scope as Element).nodeType === 1 && (scope as Element).matches(PHONE_SIM_MOTION_SELECTOR)) elements.push(scope as SinkHolder);
  scope.querySelectorAll<SinkHolder>(PHONE_SIM_MOTION_SELECTOR).forEach((element) => elements.push(element));
  const given = new Map<SinkHolder, MouseSwipeSink>();
  for (const element of elements) {
    if (element.sink != null) continue;
    const sink = motionSwipeSink(options);
    element.sink = sink;
    given.set(element, sink);
  }
  return () => {
    for (const [element, sink] of given) if (element.sink === sink) element.sink = null;
    given.clear();
  };
}

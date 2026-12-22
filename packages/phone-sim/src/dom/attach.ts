import { decidePress, resolveSwipeThresholds, shouldCommitSwipe } from "../core/swipe.js";
import type { MouseSwipeThresholds, SwipeAxis } from "../core/types.js";
import { isElement, isPressExcluded, type MouseSwipeExclusions } from "./exclusions.js";
import { holdSwiping, markSwipeSurface } from "./markers.js";
import { armClickSwallow, clearClickSwallow } from "./swallow.js";

/** Why a swipe went back. */
export type MouseSwipeCancelReason = "short-drag" | "escape" | "blur" | "leave-viewport" | "buttons-lost" | "pointercancel" | "teardown";

/** Fields every sink call carries. `target` is the pressed element, or the nearest of its ancestors still in the page. */
interface SwipeEventBase {
  readonly target: Element;
  readonly surface: HTMLElement;
  readonly axis: SwipeAxis;
}

/** A swipe started. `x`, `y` are where the press went down, in the surface's unscaled CSS px. */
export interface MouseSwipeStartEvent extends SwipeEventBase {
  readonly x: number;
  readonly y: number;
  /** ms from the press to this event. */
  readonly elapsed: number;
}

/** A swipe moved. `dx`, `dy` are the travel from the press, in unscaled CSS px. */
export interface MouseSwipeMoveEvent extends MouseSwipeStartEvent {
  readonly dx: number;
  readonly dy: number;
}

/** A swipe was let go far enough to commit. `direction` is the sign of the travel along the axis. */
export interface MouseSwipeEndEvent extends MouseSwipeMoveEvent {
  readonly direction: -1 | 1;
}

/** A swipe went back. */
export interface MouseSwipeCancelEvent extends SwipeEventBase {
  readonly reason: MouseSwipeCancelReason;
}

/** Where a mouse swipe goes. Every method is optional. */
export interface MouseSwipeSink {
  onStart?(event: MouseSwipeStartEvent): void;
  onMove?(event: MouseSwipeMoveEvent): void;
  onEnd?(event: MouseSwipeEndEvent): void;
  onCancel?(event: MouseSwipeCancelEvent): void;
}

/** Options of {@link attachMouseSwipe}. They are read at each press, so an object with getters can change them live. */
export interface AttachMouseSwipeOptions extends MouseSwipeThresholds {
  /** Default `"x"`. */
  readonly axis?: SwipeAxis;
  readonly exclusions?: MouseSwipeExclusions;
  readonly sink: MouseSwipeSink;
  /** The surface's CSS scale when it sits under `transform: scale(s)`. Default `() => 1`. */
  readonly getScale?: () => number;
}

/** ms after a swipe's release during which its click is swallowed. */
const CLICK_SWALLOW_MS = 100;

interface Press {
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  readonly at: number;
  /** From the pressed node out to the surface: where the sink's events go, even if the pressed node leaves the page. */
  readonly path: ReadonlyArray<EventTarget>;
  readonly axis: SwipeAxis;
  readonly thresholds: Readonly<Required<MouseSwipeThresholds>>;
  readonly scale: number;
  /** "spent": its swipe was cancelled while the button is still down; it selects and clicks nothing more. */
  phase: "undecided" | "swiping" | "spent";
}

const noop = (): void => {};

/**
 * Turns mouse drags on `surface` into swipes for `options.sink`, until the returned function is called.
 *
 * Idle, it listens for one capturing `pointerdown` on `surface` and nothing on the window. A plain left press that no
 * exclusion claims starts listening on the window until the button is up. Its first `decidePx` of travel decide: along
 * the axis, a swipe (the sink gets `onStart` and the first `onMove` in the same frame; text selection is cleared and the
 * click at its end is swallowed); slantwise, across, or after `holdToSelectMs`, the browser's own drag. A swipe let go
 * under `minCommitPx` along the axis, or ended by Escape, a window blur, leaving the viewport, losing the button, a
 * `pointercancel` or teardown, is cancelled. Thresholds use screen px; the sink's coordinates are divided by
 * `getScale()`. Without a sink it attaches nothing.
 */
export function attachMouseSwipe(surface: HTMLElement, options: AttachMouseSwipeOptions): () => void {
  const doc = surface.ownerDocument;
  const win = doc.defaultView;
  if (win == null || options.sink == null) return noop;
  const view: Window = win;

  let press: Press | null = null;
  let listening: AbortController | null = null;
  let releaseSwiping: (() => void) | null = null;
  /** The click guard this surface armed (shared per window), cleared at teardown. */
  let guard: object | null = null;
  let torn = false;
  const unmark = markSwipeSurface(surface);

  const sink = (): MouseSwipeSink | null | undefined => options.sink;

  const clearGuard = (): void => {
    if (guard !== null) clearClickSwallow(view, guard);
    guard = null;
  };

  /** Swallows the click the browser makes of a swipe's press and release, if it comes by `timeStamp + 100`. */
  const armGuard = (timeStamp: number): void => {
    guard = armClickSwallow(view, timeStamp + CLICK_SWALLOW_MS);
  };

  const targetOf = (p: Press): Element => {
    for (const node of p.path) if (isElement(node) && node.isConnected) return node;
    return surface;
  };

  const endPress = (): void => {
    listening?.abort();
    listening = null;
    releaseSwiping?.();
    releaseSwiping = null;
    press = null;
  };

  /** The swipe goes back and the press is spent; an undecided press is simply dropped. */
  const cancel = (reason: MouseSwipeCancelReason): void => {
    const p = press;
    if (p === null) return;
    if (p.phase === "swiping") {
      p.phase = "spent";
      sink()?.onCancel?.({ target: targetOf(p), surface, axis: p.axis, reason });
    } else if (p.phase === "undecided") endPress();
  };

  /** The button is up at `at`, or lost (`at === null`, cancelled with `lost`). */
  const finish = (timeStamp: number | null, at: { readonly x: number; readonly y: number } | null, lost: MouseSwipeCancelReason): void => {
    const p = press;
    if (p === null) return;
    if (p.phase === "swiping") {
      if (at === null) cancel(lost);
      else {
        const dx = at.x - p.x;
        const dy = at.y - p.y;
        if (!shouldCommitSwipe({ dx, dy, axis: p.axis }, p.thresholds)) cancel("short-drag");
        else {
          const along = p.axis === "y" ? dy : dx;
          const s = p.scale;
          sink()?.onEnd?.({
            target: targetOf(p),
            surface,
            axis: p.axis,
            x: at.x / s,
            y: at.y / s,
            dx: dx / s,
            dy: dy / s,
            elapsed: timeStamp === null ? 0 : timeStamp - p.at,
            direction: along < 0 ? -1 : 1,
          });
        }
      }
    }
    const decided = p.phase !== "undecided";
    endPress();
    if (decided && timeStamp !== null && !torn) armGuard(timeStamp);
  };

  const onMove = (event: PointerEvent): void => {
    const p = press;
    if (p === null || event.pointerId !== p.pointerId) return;
    if ((event.buttons & 1) === 0) {
      finish(event.timeStamp, null, "buttons-lost");
      return;
    }
    const x = event.clientX;
    const y = event.clientY;
    if (x < 0 || y < 0 || x >= view.innerWidth || y >= view.innerHeight) {
      cancel("leave-viewport");
      if (press === null) return;
    }
    const s = p.scale;
    const elapsed = event.timeStamp - p.at;
    if (p.phase === "undecided") {
      const decision = decidePress({ dx: x - p.x, dy: y - p.y, heldMs: elapsed, axis: p.axis }, p.thresholds);
      if (decision === "wait") return;
      if (decision === "browser") {
        endPress();
        return;
      }
      p.phase = "swiping";
      releaseSwiping = holdSwiping(doc);
      view.getSelection?.()?.removeAllRanges();
      sink()?.onStart?.({ target: targetOf(p), surface, axis: p.axis, x: p.x / s, y: p.y / s, elapsed });
      // The sink may have torn the swipe down.
      if (press !== p || p.phase !== "swiping") return;
      sink()?.onMove?.({ target: targetOf(p), surface, axis: p.axis, x: x / s, y: y / s, dx: (x - p.x) / s, dy: (y - p.y) / s, elapsed });
      return;
    }
    // The browser began to select at the press.
    view.getSelection?.()?.removeAllRanges();
    if (p.phase === "swiping") {
      sink()?.onMove?.({ target: targetOf(p), surface, axis: p.axis, x: x / s, y: y / s, dx: (x - p.x) / s, dy: (y - p.y) / s, elapsed });
    }
  };

  const onUp = (event: PointerEvent): void => {
    if (press === null || event.pointerId !== press.pointerId || event.button !== 0) return;
    finish(event.timeStamp, { x: event.clientX, y: event.clientY }, "short-drag");
  };

  const onPointerCancel = (event: PointerEvent): void => {
    if (press === null || event.pointerId !== press.pointerId) return;
    finish(null, null, "pointercancel");
  };

  /** Listens on the window for as long as a press lasts. */
  const listen = (): void => {
    const controller = new AbortController();
    listening = controller;
    const opts = { capture: true, signal: controller.signal };
    view.addEventListener("pointermove", onMove, opts);
    view.addEventListener("pointerup", onUp, opts);
    view.addEventListener("pointercancel", onPointerCancel, opts);
    // A press whose release the page never saw.
    view.addEventListener("pointerdown", () => finish(null, null, "buttons-lost"), opts);
    view.addEventListener(
      "mousedown",
      (event: MouseEvent) => {
        // The second press of a double click selects words.
        if (event.detail > 1 && press?.phase === "undecided") endPress();
      },
      opts,
    );
    view.addEventListener(
      "keydown",
      (event: KeyboardEvent) => {
        if (event.key !== "Escape" || press?.phase !== "swiping") return;
        // This Escape belongs to the swipe, not to the page.
        event.preventDefault();
        event.stopImmediatePropagation();
        cancel("escape");
      },
      opts,
    );
    view.addEventListener(
      "blur",
      (event: FocusEvent) => {
        // The window's own blur, not an element's (those have a node as their target).
        const target = event.target as { readonly nodeType?: unknown } | null;
        if (target === view || target == null || typeof target.nodeType !== "number") cancel("blur");
      },
      opts,
    );
    // A link or an image would be dragged out of the page, taking the mouse from the swipe.
    view.addEventListener(
      "dragstart",
      (event: DragEvent) => {
        if (press !== null) event.preventDefault();
      },
      opts,
    );
    view.addEventListener(
      "selectstart",
      (event: Event) => {
        if (press !== null && press.phase !== "undecided") event.preventDefault();
      },
      opts,
    );
  };

  const onPointerDown = (event: PointerEvent): void => {
    clearGuard();
    if (press !== null) finish(null, null, "buttons-lost");
    if (event.pointerType !== "mouse" || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const full = event.composedPath();
    const index = full.indexOf(surface);
    if (index < 0) return;
    const path = full.slice(0, index + 1);
    const axis: SwipeAxis = options.axis === "y" ? "y" : "x";
    if (isPressExcluded(path, surface, axis, options.exclusions, event, view)) return;
    const scale = options.getScale?.() ?? 1;
    press = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      at: event.timeStamp,
      path,
      axis,
      thresholds: resolveSwipeThresholds(options),
      scale: Number.isFinite(scale) && scale > 0 ? scale : 1,
      phase: "undecided",
    };
    listen();
  };

  surface.addEventListener("pointerdown", onPointerDown, { capture: true });

  return (): void => {
    if (torn) return;
    torn = true;
    const p = press;
    if (p?.phase === "swiping") sink()?.onCancel?.({ target: targetOf(p), surface, axis: p.axis, reason: "teardown" });
    endPress();
    clearGuard();
    surface.removeEventListener("pointerdown", onPointerDown, { capture: true });
    unmark();
  };
}

/** One sink that calls each of `sinks` in turn (nullish ones are skipped). */
export function composeSinks(...sinks: ReadonlyArray<MouseSwipeSink | null | undefined>): MouseSwipeSink {
  const list = sinks.filter((s): s is MouseSwipeSink => s != null);
  return {
    onStart: (event) => list.forEach((s) => s.onStart?.(event)),
    onMove: (event) => list.forEach((s) => s.onMove?.(event)),
    onEnd: (event) => list.forEach((s) => s.onEnd?.(event)),
    onCancel: (event) => list.forEach((s) => s.onCancel?.(event)),
  };
}

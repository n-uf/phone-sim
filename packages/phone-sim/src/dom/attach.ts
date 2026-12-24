import { decidePress, resolveSwipeThresholds, shouldCommitSwipe } from "../core/swipe.js";
import type { MouseSwipeThresholds, SwipeAxis } from "../core/types.js";
import { inComposedSubtree, isConnectedOf, isNode, isSlot, ownerDocumentOf } from "./composed.js";
import { isElement, isPressExcluded, methodOf, type MouseSwipeExclusions } from "./exclusions.js";
import { holdSwiping, markSwipeSurface } from "./markers.js";
import { CLICK_SWALLOW_MS, armClickSwallow, clearClickSwallow, isClaimPending, prepareSwallow, type Claim, type ReleasePlan } from "./swallow.js";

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
  /**
   * Read when a press goes down: every call of that press (to its end or cancel, teardown included) goes to the sink
   * read then, even if this one changes meanwhile; the next press reads it again. A press with no sink stays native.
   */
  readonly sink: MouseSwipeSink;
  /** The surface's CSS scale when it sits under `transform: scale(s)`. Default `() => 1`. */
  readonly getScale?: () => number;
  /**
   * Maps a window point onto a surface that is turned or seen at an angle, for the whole of a press. It supersedes
   * `getScale`: the sink's coordinates are the ones it returns. Which way a press goes is read on the surface, how far it
   * went still in screen px. A press where it returns `null` stays native.
   */
  readonly toLocal?: ToLocal;
}

/**
 * Maps a window point to CSS px of the surface: of its pane `pane`, where it has several. `null` off the surface; a swipe
 * that leaves it, or crosses to another pane, stays at its last point there.
 */
export type ToLocal = (clientX: number, clientY: number) => LocalPoint | null;

export interface LocalPoint {
  readonly x: number;
  readonly y: number;
  readonly pane?: unknown;
}

interface Press {
  /** The sink read when the press went down: all of this press's calls go to it. */
  readonly sink: MouseSwipeSink;
  readonly pointerId: number;
  /**
   * Made by the browser's own input: only the browser's pointer and mouse events move, end or drop it, never ones made
   * by script, though they carry its `pointerId`.
   */
  readonly trusted: boolean;
  readonly x: number;
  readonly y: number;
  readonly at: number;
  /** From the pressed node out to the surface: where the sink's events go, even if the pressed node leaves the page. */
  readonly path: ReadonlyArray<EventTarget>;
  /** The slots on `path`: the press went through them, so they tell which pressed elements are slotted into the surface. */
  readonly slots: readonly HTMLSlotElement[];
  readonly axis: SwipeAxis;
  readonly thresholds: Readonly<Required<MouseSwipeThresholds>>;
  readonly scale: number;
  readonly toLocal: ToLocal | undefined;
  /** Where the press went down, and where it was last, in the surface's px. */
  readonly from: LocalPoint;
  last: LocalPoint;
  /** "spent": its swipe was cancelled while the button is still down; it selects and clicks nothing more. */
  phase: "undecided" | "swiping" | "spent";
}

const noop = (): void => {};

/** A window point in the surface's px; with `toLocal`, the last one on the pressed pane once the mouse is off it. */
function locate(p: Press, x: number, y: number): LocalPoint {
  if (p.toLocal === undefined) return { x: x / p.scale, y: y / p.scale };
  const point = p.toLocal(x, y);
  if (point !== null && point.pane === p.from.pane && Number.isFinite(point.x) && Number.isFinite(point.y)) p.last = point;
  return p.last;
}

/** The travel the thresholds judge: as long as it is on the screen, in the direction it has on the surface. */
function travelOf(p: Press, x: number, y: number): { readonly dx: number; readonly dy: number } {
  const [sx, sy] = [x - p.x, y - p.y];
  if (p.toLocal === undefined) return { dx: sx, dy: sy };
  const at = locate(p, x, y);
  const [dx, dy] = [at.x - p.from.x, at.y - p.from.y];
  const length = Math.hypot(dx, dy);
  const k = length === 0 ? 0 : Math.hypot(sx, sy) / length;
  return { dx: dx * k, dy: dy * k };
}

/** Hidden on every event a binding sends: the press it belongs to, so a composed sink keeps two presses on one surface apart. */
const PRESS_TOKEN = Symbol("phone-sim.press");

/** Hidden on a composed sink: the sinks it calls, so composing it again calls them directly. */
const COMPOSED_SINKS = Symbol("phone-sim.composed");

/** `event`, carrying `token` as its press, out of sight of `Object.keys`, spreads and JSON. */
function withPress<E extends object>(event: E, token: object): E {
  Object.defineProperty(event, PRESS_TOKEN, { value: token });
  return event;
}

/** The press an event belongs to: its binding's, or for an event made by hand, its surface. */
const pressOf = (event: SwipeEventBase): object => (event as { readonly [PRESS_TOKEN]?: object })[PRESS_TOKEN] ?? event.surface;

/** A plain primary left mouse press: the only kind that starts, ends or interrupts a mouse swipe. */
const isPrimaryMouse = (event: PointerEvent): boolean => event.pointerType === "mouse" && event.button === 0 && event.isPrimary !== false;

/** Active bindings on each window that need a release snapshot before any sink's last call runs. */
const activePreps = new WeakMap<Window, Set<(up: PointerEvent) => void>>();

/**
 * Snapshots `up` for every active binding on `view` that has none of it yet, before any sink mutates layout, releases
 * capture, or detaches. A snapshot that throws leaves the other bindings' alone.
 */
function snapshotAll(view: Window, up: PointerEvent): void {
  const preps = activePreps.get(view);
  if (preps === undefined) return;
  for (const prep of Array.from(preps)) {
    try {
      prep(up);
    } catch {
      // That binding ends without a guard; the others go on.
    }
  }
}

/**
 * Turns mouse drags on `surface` into swipes for `options.sink`, until the returned function is called.
 *
 * Idle, it listens for one capturing `pointerdown` on `surface` and nothing on the window. A plain left press that no
 * exclusion claims starts listening on the window until the button is up. Its first `decidePx` of travel decide: along
 * the axis, a swipe (the sink gets `onStart` and the first `onMove` in the same frame; text selection is cleared and the
 * click at its end is swallowed); slantwise, across, or after `holdToSelectMs`, the browser's own drag. A swipe let go
 * under `minCommitPx` along the axis, or ended by Escape, a window blur, leaving the viewport, losing the button, a
 * `pointercancel` or teardown, is cancelled. Escape in a swipe is the swipe's (`preventDefault`, and it goes no further);
 * Escape before the press has decided drops the press, and the key stays the page's. Pen and touch pointers and other
 * buttons never interrupt it, nor does a pointer event made by script, whatever its `pointerId`, while the press is the
 * browser's own. A window blur also ends the press at once (its release may never reach the page). The press keeps the
 * sink it started with, and it is over before its last call (`onEnd` or `onCancel`) is made, so that call may tear the
 * swipe down. Where
 * the release's click lands is snapshotted across all active bindings before any sink's last call runs, so laying the
 * page out again or detaching a binding there changes nothing for surviving bindings. The click guard is armed after
 * that call even if it throws (the error goes on), and a new press made by script inside it never bypasses a real
 * release's guard. Tearing down there lets go of this binding's claim: with no other binding holding one, no listener
 * or timer is left, and the release's click goes through.
 * Thresholds use screen px; the sink's coordinates are divided by `getScale()`, or are what `toLocal` returns. Without a
 * sink it attaches nothing.
 */
export function attachMouseSwipe(surface: HTMLElement, options: AttachMouseSwipeOptions): () => void {
  const doc = ownerDocumentOf(surface);
  if (doc == null) return noop;
  const win = doc.defaultView;
  if (win == null || options.sink == null) return noop;
  const view: Window = win;

  let press: Press | null = null;
  let listening: AbortController | null = null;
  let releaseSwiping: (() => void) | null = null;
  /** This binding's claims on the window's click guard, all let go of at teardown (other bindings' stay armed). */
  const claims = new Set<Claim>();
  /** The release plan snapshotted before any binding's last call ran for `up`; its `plan` is `null` if that threw. */
  let prepared: { readonly up: PointerEvent; readonly plan: ReleasePlan | null } | null = null;
  let torn = false;
  const unmark = markSwipeSurface(surface);

  const clearClaims = (onlyUntrusted = false): void => {
    for (const claim of claims) {
      if (onlyUntrusted && claim.upTrusted) {
        if (!isClaimPending(view, claim)) claims.delete(claim);
        continue;
      }
      clearClickSwallow(view, claim);
      claims.delete(claim);
    }
  };

  /**
   * Swallows the click the browser makes of a swipe's press and release on this surface, if it comes by
   * `timeStamp + 100`. Prunes finished claims without clearing a live sibling claim of a different trust level.
   * `up` is the release, which tells a click on a shadow host the swipe made from one it did not; `plan`, what was
   * snapshotted of it before any binding's sink heard the swipe end.
   */
  const armGuard = (timeStamp: number, up: PointerEvent | undefined, plan: ReleasePlan): void => {
    for (const claim of claims) if (!isClaimPending(view, claim)) claims.delete(claim);
    claims.add(armClickSwallow(view, timeStamp + CLICK_SWALLOW_MS, surface, up, plan));
  };

  /** Snapshots this binding's release plan before any sink's last call mutates layout or detaches. */
  const snapshot = (up: PointerEvent): void => {
    // Never taken again within one dispatch, also when it threw: a sink may have laid the page out again since.
    if (prepared?.up === up) return;
    if (press === null || up.pointerId !== press.pointerId || up.button !== 0 || press.phase === "undecided" || (press.trusted && up.isTrusted !== true)) return;
    try {
      prepared = { up, plan: prepareSwallow(surface, press.path, up) };
    } catch {
      // This binding ends without a guard.
      prepared = { up, plan: null };
    }
  };

  /**
   * Where the sink's events go: the deepest pressed element still in the page and below the surface in the composed
   * tree (inside it, in a shadow root under it, or slotted into it; one moved out of the surface or to another slot
   * mid-swipe is skipped); if none is in the page (the surface left it), the deepest still below it, so pagers under
   * the press still hear the swipe end; else the surface.
   */
  const targetOf = (p: Press): Element => {
    for (const node of p.path) if (isElement(node) && isConnectedOf(node) && inComposedSubtree(node, surface, p.slots)) return node;
    for (const node of p.path) if (isElement(node) && inComposedSubtree(node, surface, p.slots)) return node;
    return surface;
  };

  const endPress = (): void => {
    listening?.abort();
    listening = null;
    const preps = activePreps.get(view);
    if (preps !== undefined) {
      preps.delete(snapshot);
      if (preps.size === 0) activePreps.delete(view);
    }
    prepared = null;
    releaseSwiping?.();
    releaseSwiping = null;
    press = null;
  };

  const cancelEvent = (p: Press, reason: MouseSwipeCancelReason): MouseSwipeCancelEvent => withPress({ target: targetOf(p), surface, axis: p.axis, reason }, p);

  const moveEvent = (p: Press, x: number, y: number, elapsed: number): MouseSwipeMoveEvent => {
    const at = locate(p, x, y);
    const s = p.scale;
    const [dx, dy] = p.toLocal === undefined ? [(x - p.x) / s, (y - p.y) / s] : [at.x - p.from.x, at.y - p.from.y];
    return withPress({ target: targetOf(p), surface, axis: p.axis, x: at.x, y: at.y, dx, dy, elapsed }, p);
  };

  /** The swipe goes back and the press is spent (the button is still down); an undecided press is simply dropped. */
  const cancel = (reason: MouseSwipeCancelReason): void => {
    const p = press;
    if (p === null) return;
    if (p.phase === "swiping") {
      p.phase = "spent";
      // The mark stays until the button is up, and says from now on that the swipe is given up: a finger on the same press
      // gives its touch up with it.
      doc.documentElement.setAttribute("data-phone-sim-swiping", reason);
      p.sink.onCancel?.(cancelEvent(p, reason));
    } else if (p.phase === "undecided") endPress();
  };

  /**
   * The press is over: the button is up at `at`, or lost (`at === null`, a swipe is cancelled with `lost`). The press
   * ends (window listeners off, the swiping mark released) before the sink hears of it, so the sink may tear down.
   * Where the release's click lands (which element or shadow host holds the pointer by capture, what the page's hit
   * test finds under it) is snapshotted across all active bindings before any sink's last call runs, which may lay the
   * page out again or detach a binding. The click guard is armed after the call, even if it throws, so a click the
   * sink makes there is never taken for the swipe's own. It is not armed if the sink tore this binding down (detaching
   * the only binding leaves no listener or timer behind, and the release's click then goes through), or for a
   * script-made release when the sink began a new press there (a real release still arms its trusted claim).
   */
  const finish = (timeStamp: number | null, at: { readonly x: number; readonly y: number } | null, lost: MouseSwipeCancelReason, up?: PointerEvent): void => {
    const p = press;
    if (p === null) return;
    const wasSwiping = p.phase === "swiping";
    const decided = p.phase !== "undecided";
    let last: (() => void) | null = null;
    if (wasSwiping) {
      p.phase = "spent";
      const { dx, dy } = at === null ? { dx: 0, dy: 0 } : travelOf(p, at.x, at.y);
      if (at === null) {
        const event = cancelEvent(p, lost);
        last = () => p.sink.onCancel?.(event);
      } else if (!shouldCommitSwipe({ dx, dy, axis: p.axis }, p.thresholds)) {
        const event = cancelEvent(p, "short-drag");
        last = () => p.sink.onCancel?.(event);
      } else {
        const along = p.axis === "y" ? dy : dx;
        const event: MouseSwipeEndEvent = withPress({ ...moveEvent(p, at.x, at.y, timeStamp === null ? 0 : timeStamp - p.at), direction: along < 0 ? -1 : 1 }, p);
        last = () => p.sink.onEnd?.(event);
      }
    }
    // Read before the release goes on (the browser lets go of a capture once its `pointerup` is done) and before any
    // binding's sink hears of it. Whatever an element throws there, the press ends and the sink hears of it.
    let plan: ReleasePlan | null = null;
    try {
      if (decided && timeStamp !== null) plan = up != null && prepared?.up === up ? prepared.plan : prepareSwallow(surface, p.path, up);
    } catch {
      plan = null;
    }
    endPress();
    try {
      last?.();
    } finally {
      if (plan !== null && timeStamp !== null && !torn && (press === null || up?.isTrusted === true)) armGuard(timeStamp, up, plan);
    }
  };

  const onMove = (event: PointerEvent): void => {
    const p = press;
    if (p === null || event.pointerId !== p.pointerId || (p.trusted && event.isTrusted !== true)) return;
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
    const elapsed = event.timeStamp - p.at;
    if (p.phase === "undecided") {
      const decision = decidePress({ ...travelOf(p, x, y), heldMs: elapsed, axis: p.axis }, p.thresholds);
      if (decision === "wait") return;
      if (decision === "browser") {
        endPress();
        return;
      }
      p.phase = "swiping";
      releaseSwiping = holdSwiping(doc);
      view.getSelection?.()?.removeAllRanges();
      p.sink.onStart?.(withPress({ target: targetOf(p), surface, axis: p.axis, x: p.from.x, y: p.from.y, elapsed }, p));
      // The sink may have torn the swipe down.
      if (press !== p || p.phase !== "swiping") return;
      p.sink.onMove?.(moveEvent(p, x, y, elapsed));
      return;
    }
    // The browser began to select at the press.
    view.getSelection?.()?.removeAllRanges();
    if (p.phase === "swiping") p.sink.onMove?.(moveEvent(p, x, y, elapsed));
  };

  const onUp = (event: PointerEvent): void => {
    if (press === null || event.pointerId !== press.pointerId || event.button !== 0 || (press.trusted && event.isTrusted !== true)) return;
    if (prepared?.up !== event) snapshotAll(view, event);
    finish(event.timeStamp, { x: event.clientX, y: event.clientY }, "short-drag", event);
  };

  const onPointerCancel = (event: PointerEvent): void => {
    if (press === null || event.pointerId !== press.pointerId || (press.trusted && event.isTrusted !== true)) return;
    finish(null, null, "pointercancel");
  };

  /** Listens on the window for as long as a press lasts. */
  const listen = (): void => {
    const controller = new AbortController();
    listening = controller;
    let preps = activePreps.get(view);
    if (preps === undefined) {
      preps = new Set();
      activePreps.set(view, preps);
    }
    preps.add(snapshot);
    const opts = { capture: true, signal: controller.signal };
    view.addEventListener("pointermove", onMove, opts);
    view.addEventListener("pointerup", onUp, opts);
    view.addEventListener("pointercancel", onPointerCancel, opts);
    // A new left mouse press: this press's release never reached the page. Pens, fingers and other buttons leave it be,
    // and so does a press made by script while the browser's own is down.
    view.addEventListener(
      "pointerdown",
      (event: PointerEvent) => {
        if (isPrimaryMouse(event) && (!press?.trusted || event.isTrusted === true)) finish(null, null, "buttons-lost");
      },
      opts,
    );
    view.addEventListener(
      "mousedown",
      (event: MouseEvent) => {
        // The second press of a double click selects words. One made by script says nothing of the browser's own press.
        if (event.detail > 1 && press?.phase === "undecided" && (!press.trusted || event.isTrusted === true)) endPress();
      },
      opts,
    );
    view.addEventListener(
      "keydown",
      (event: KeyboardEvent) => {
        if (event.key !== "Escape") return;
        // In a swipe this Escape belongs to the swipe, not to the page; before one, it only drops the press.
        if (press?.phase === "swiping") {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
        cancel("escape");
      },
      opts,
    );
    view.addEventListener(
      "blur",
      (event: FocusEvent) => {
        // The window's own blur, not an element's (those have a node as their target). The release may never reach
        // this window, so the press ends now.
        const target = event.target;
        if (target === view || target == null || !isNode(target)) finish(null, null, "blur");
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
    // Pens, fingers and other buttons neither interrupt a mouse swipe nor disarm its click guard.
    if (!isPrimaryMouse(event)) return;
    if (press !== null && press.trusted && event.isTrusted !== true) return;
    clearClaims(event.isTrusted !== true);
    if (press !== null) finish(null, null, "buttons-lost");
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const pressSink = options.sink;
    if (pressSink == null) return;
    const full = event.composedPath();
    const index = full.indexOf(surface);
    if (index < 0) return;
    const path = full.slice(0, index + 1);
    const axis: SwipeAxis = options.axis === "y" ? "y" : "x";
    if (isPressExcluded(path, surface, axis, options.exclusions, event, view)) return;
    const asked = options.getScale?.() ?? 1;
    const scale = Number.isFinite(asked) && asked > 0 ? asked : 1;
    const { toLocal } = options;
    const from = toLocal === undefined ? { x: event.clientX / scale, y: event.clientY / scale } : toLocal(event.clientX, event.clientY);
    if (from === null) return;
    press = {
      sink: pressSink,
      pointerId: event.pointerId,
      trusted: event.isTrusted === true,
      x: event.clientX,
      y: event.clientY,
      at: event.timeStamp,
      path,
      slots: path.filter(isSlot),
      axis,
      thresholds: resolveSwipeThresholds(options),
      scale,
      toLocal,
      from,
      last: from,
      phase: "undecided",
    };
    listen();
  };

  methodOf(surface, "addEventListener").call(surface, "pointerdown", onPointerDown as EventListener, { capture: true });

  // Everything is let go of (listeners, the press, the swiping mark, the click guard's claim, the surface's mark)
  // before the sink hears the teardown cancel, so a teardown called again from inside it does nothing.
  return (): void => {
    if (torn) return;
    torn = true;
    const p = press;
    const swiping = p?.phase === "swiping";
    const event = p !== null && swiping ? cancelEvent(p, "teardown") : null;
    if (p !== null) p.phase = "spent";
    endPress();
    clearClaims();
    methodOf(surface, "removeEventListener").call(surface, "pointerdown", onPointerDown as EventListener, { capture: true });
    unmark();
    if (p !== null && event !== null) p.sink.onCancel?.(event);
  };
}

/** One press as a composed sink sees it: how many of its slots heard the start, and whether it has ended. */
interface PressState {
  /** Slots `0 .. started - 1` heard the start, in order. */
  started: number;
  closed: boolean;
  /** The cancel that ended it, kept for a slot whose start was still running when it came. */
  closedEvent?: MouseSwipeCancelEvent;
}

/**
 * One sink that calls each of `sinks` in turn (nullish ones are skipped; a composed sink given here is spread into
 * its own sinks), keeping each one's swipe whole: a sink hears a swipe's moves and its end or cancel only if it heard
 * its start. Presses are kept apart, so two bindings on one surface may share it. A swipe that ends inside a call (a
 * sink that tears the swipe down, so the cancel comes at once) ends there: the sink whose start was running hears the
 * cancel when its start returns, later sinks never hear the start, and no move follows. A sink whose start throws
 * cancels the swipe ("teardown") for the sinks that heard it, and the error goes on.
 */
export function composeSinks(...sinks: ReadonlyArray<MouseSwipeSink | null | undefined>): MouseSwipeSink {
  const list: MouseSwipeSink[] = [];
  for (const s of sinks) {
    if (s == null) continue;
    const inner = (s as { readonly [COMPOSED_SINKS]?: readonly MouseSwipeSink[] })[COMPOSED_SINKS];
    if (inner === undefined) list.push(s);
    else list.push(...inner);
  }
  Object.freeze(list);
  const states = new WeakMap<object, PressState>();

  /** Ends `key`'s press, if it is still under way, and returns how many slots heard its start. */
  const close = (key: object, event?: MouseSwipeCancelEvent): number => {
    const state = states.get(key);
    if (state === undefined || state.closed) return 0;
    state.closed = true;
    if (event !== undefined) state.closedEvent = event;
    states.delete(key);
    return state.started;
  };

  const sink: MouseSwipeSink = {
    onStart: (event) => {
      const key = pressOf(event);
      const state: PressState = { started: 0, closed: false };
      states.set(key, state);
      for (let i = 0; i < list.length; i += 1) {
        if (state.closed || states.get(key) !== state) break;
        try {
          list[i]!.onStart?.(event);
        } catch (error) {
          if (!state.closed) {
            state.closed = true;
            states.delete(key);
            const rollback: MouseSwipeCancelEvent = { target: event.target, surface: event.surface, axis: event.axis, reason: "teardown" };
            const token = (event as { readonly [PRESS_TOKEN]?: object })[PRESS_TOKEN];
            if (token !== undefined) withPress(rollback, token);
            for (let j = 0; j < state.started; j += 1) {
              try {
                list[j]!.onCancel?.(rollback);
              } catch {
                // The start's error is the one that goes on.
              }
            }
          }
          throw error;
        }
        state.started = i + 1;
        // The swipe was cancelled inside this start: this slot heard the start, so it hears the cancel too.
        if (state.closed) {
          if (state.closedEvent !== undefined) list[i]!.onCancel?.(state.closedEvent);
          break;
        }
      }
    },
    onMove: (event) => {
      const key = pressOf(event);
      const state = states.get(key);
      if (state === undefined || state.closed) return;
      for (let i = 0; i < state.started; i += 1) {
        if (state.closed || states.get(key) !== state) break;
        list[i]!.onMove?.(event);
      }
    },
    onEnd: (event) => {
      const started = close(pressOf(event));
      for (let i = 0; i < started; i += 1) list[i]!.onEnd?.(event);
    },
    onCancel: (event) => {
      const started = close(pressOf(event), event);
      for (let i = 0; i < started; i += 1) list[i]!.onCancel?.(event);
    },
  };
  Object.defineProperty(sink, COMPOSED_SINKS, { value: list });
  return sink;
}

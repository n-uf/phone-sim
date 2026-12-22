// The click a swipe's press and release make, swallowed. One guard per window holds a claim for each binding whose
// swipe armed it (nested surfaces, or several bindings on the same element), so a binding that lets go of its own
// claim leaves the others armed; a single click clears the whole guard and no listener outlives it.

/** ms after a swipe's release during which its click is swallowed. */
export const CLICK_SWALLOW_MS = 100;

/** ms past the swallow window after which an unused guard takes its listeners off the window. */
const EXPIRY_SLACK_MS = 16;

/** One binding's hold on a window's click guard: a click on `surface` (or holding it) by `until` is swallowed. */
export interface Claim {
  readonly surface: HTMLElement;
  /** An event timestamp. */
  readonly until: number;
}

interface Guard {
  /** The latest `until` of its claims. */
  until: number;
  readonly controller: AbortController;
  readonly claims: Set<Claim>;
  timer: number | undefined;
}

const guards = new WeakMap<Window, Guard>();

/** The guard pending on `view`, if any. */
export const pendingSwallow = (view: Window): object | undefined => guards.get(view);

/** Takes `guard`'s listeners and timer off `view`, if it is still `view`'s guard. */
function dispose(view: Window, guard: Guard): void {
  guard.controller.abort();
  if (guard.timer !== undefined && typeof view.clearTimeout === "function") view.clearTimeout(guard.timer);
  guard.timer = undefined;
  guard.claims.clear();
  if (guards.get(view) === guard) guards.delete(view);
}

/**
 * With `claim`: lets go of that claim only; the guard stays armed for the claims left and goes with the last one.
 * Without: clears `view`'s whole guard.
 */
export function clearClickSwallow(view: Window, claim?: Claim): void {
  const guard = guards.get(view);
  if (guard === undefined) return;
  if (claim === undefined) {
    dispose(view, guard);
    return;
  }
  if (!guard.claims.delete(claim)) return;
  if (guard.claims.size === 0) dispose(view, guard);
  else guard.until = Math.max(...Array.from(guard.claims, (c) => c.until));
}

/** Takes the guard's listeners off once its window has passed, whether or not a click came. */
function scheduleExpiry(view: Window, guard: Guard): void {
  if (typeof view.setTimeout !== "function") return;
  if (guard.timer !== undefined && typeof view.clearTimeout === "function") view.clearTimeout(guard.timer);
  guard.timer = view.setTimeout(() => dispose(view, guard), CLICK_SWALLOW_MS + EXPIRY_SLACK_MS);
}

const isNode = (value: unknown): value is Node => typeof value === "object" && value !== null && typeof (value as { nodeType?: unknown }).nodeType === "number";

/** The shadow host of `root`, if `root` is a shadow root. */
const hostOf = (root: Node): Node | null => {
  const host = (root as { host?: unknown }).host;
  return isNode(host) ? host : null;
};

/**
 * Whether `event` (a click seen on the window) is one on `surface`: inside it, or on an element that holds it. A
 * surface in a shadow root is seen through its hosts: a click retargeted to a host it sits in (a closed root, or a
 * release outside it) is its own, while a click on another element of an open root it sits in is not.
 */
function matchesSurface(event: MouseEvent, surface: HTMLElement): boolean {
  const path = typeof event.composedPath === "function" ? event.composedPath() : [];
  if (path.includes(surface)) return true;
  const inner = path.length > 0 && isNode(path[0]) ? path[0] : isNode(event.target) ? event.target : null;
  if (inner === null) return false;
  if (surface.contains(inner) || inner.contains(surface)) return true;
  // `getRootNode()` reaches a closed root from inside it, where the click's path cannot.
  let root: Node = surface.getRootNode();
  for (let host = hostOf(root); host !== null; host = hostOf(root)) {
    // An open root the click went through: the click is on another of its elements.
    if (path.includes(root)) return false;
    if (host === inner || inner.contains(host)) return true;
    root = host.getRootNode();
  }
  return false;
}

/** A plain primary left mouse press. */
const isPrimaryMouse = (event: PointerEvent): boolean => event.pointerType === "mouse" && event.button === 0 && event.isPrimary !== false;

/**
 * Swallows the next counted click on `surface` (or on an element holding it, where the browser sends a click whose
 * press and release were on different elements) if it comes by `until` (an event timestamp). A click from the keyboard
 * or from `element.click()` (no count) passes and leaves the guard armed; a click elsewhere passes too. The guard
 * removes itself on the click it swallows, on the first click after all its claims' `until`, on the next left mouse
 * press, and a little after its window passes. Returns this binding's claim, so its owner can let go of it alone.
 */
export function armClickSwallow(view: Window, until: number, surface: HTMLElement): Claim {
  const claim: Claim = { surface, until };
  const existing = guards.get(view);
  if (existing !== undefined) {
    existing.claims.add(claim);
    existing.until = Math.max(existing.until, until);
    scheduleExpiry(view, existing);
    return claim;
  }
  const guard: Guard = { until, controller: new AbortController(), claims: new Set([claim]), timer: undefined };
  guards.set(view, guard);
  const options = { capture: true, signal: guard.controller.signal };
  view.addEventListener(
    "click",
    (event: MouseEvent) => {
      // A claim whose limit has passed is spent: a click after it is the user's own.
      for (const c of guard.claims) if (c.until < event.timeStamp) guard.claims.delete(c);
      if (guard.claims.size === 0) {
        dispose(view, guard);
        return;
      }
      guard.until = Math.max(...Array.from(guard.claims, (c) => c.until));
      // A click from the keyboard or from `element.click()` has no count; the release's own click may still come.
      if (event.detail === 0) return;
      let ours = false;
      for (const c of guard.claims) if (matchesSurface(event, c.surface)) ours = true;
      if (!ours) return;
      dispose(view, guard);
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    options,
  );
  view.addEventListener(
    "pointerdown",
    (event: PointerEvent) => {
      if (isPrimaryMouse(event)) dispose(view, guard);
    },
    options,
  );
  scheduleExpiry(view, guard);
  return claim;
}

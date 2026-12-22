// The click a swipe's press and release make, swallowed. One guard per window, however many surfaces (nested or on
// the same element) took the press, so a single click clears it and no listener outlives it.

/** ms after a swipe's release during which its click is swallowed. */
export const CLICK_SWALLOW_MS = 100;

/** ms past the swallow window after which an unused guard takes its listeners off the window. */
const EXPIRY_SLACK_MS = 16;

interface Guard {
  until: number;
  readonly controller: AbortController;
  /** The surfaces whose swipe armed it: only a click on one of them, or on an element holding one, is swallowed. */
  readonly surfaces: Set<HTMLElement>;
  timer: number | undefined;
}

const guards = new WeakMap<Window, Guard>();

/** The guard pending on `view`, if any. */
export const pendingSwallow = (view: Window): object | undefined => guards.get(view);

/** Clears `view`'s guard; with `only`, only if it is still that guard. */
export function clearClickSwallow(view: Window, only?: object): void {
  const guard = guards.get(view);
  if (guard === undefined || (only !== undefined && guard !== only)) return;
  guard.controller.abort();
  if (guard.timer !== undefined && typeof view.clearTimeout === "function") view.clearTimeout(guard.timer);
  guard.timer = undefined;
  guards.delete(view);
}

/** Takes the guard's listeners off once its window has passed, whether or not a click came. */
function scheduleExpiry(view: Window, guard: Guard): void {
  if (typeof view.setTimeout !== "function") return;
  if (guard.timer !== undefined && typeof view.clearTimeout === "function") view.clearTimeout(guard.timer);
  guard.timer = view.setTimeout(() => clearClickSwallow(view, guard), CLICK_SWALLOW_MS + EXPIRY_SLACK_MS);
}

const isNode = (value: unknown): value is Node => typeof value === "object" && value !== null && typeof (value as { nodeType?: unknown }).nodeType === "number";

/** Whether a click on `target` is one of `surfaces`' own: inside one, or on an element that holds one. */
function onArmedSurface(target: EventTarget | null, surfaces: ReadonlySet<HTMLElement>): boolean {
  if (!isNode(target)) return false;
  for (const surface of surfaces) if (surface.contains(target) || target.contains(surface)) return true;
  return false;
}

/**
 * Swallows the next counted click on `surface` (or on an element holding it, where the browser sends a click whose
 * press and release were on different elements) if it comes by `until` (an event timestamp). A click from the keyboard
 * or from `element.click()` (no count) passes and leaves the guard armed; a click elsewhere passes too. The guard
 * removes itself on the click it swallows, on the first click after `until`, on the next left mouse press, and a little
 * after its window passes. Returns the guard, so its owner can clear it.
 */
export function armClickSwallow(view: Window, until: number, surface: HTMLElement): object {
  const existing = guards.get(view);
  if (existing !== undefined) {
    existing.until = Math.max(existing.until, until);
    existing.surfaces.add(surface);
    scheduleExpiry(view, existing);
    return existing;
  }
  const guard: Guard = { until, controller: new AbortController(), surfaces: new Set([surface]), timer: undefined };
  guards.set(view, guard);
  const options = { capture: true, signal: guard.controller.signal };
  view.addEventListener(
    "click",
    (event: MouseEvent) => {
      // One after the limit is the user's own.
      if (event.timeStamp > guard.until) {
        clearClickSwallow(view, guard);
        return;
      }
      // A click from the keyboard or from `element.click()` has no count; the release's own click may still come.
      if (event.detail === 0) return;
      if (!onArmedSurface(event.target, guard.surfaces)) return;
      clearClickSwallow(view, guard);
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    options,
  );
  view.addEventListener(
    "pointerdown",
    (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button === 0) clearClickSwallow(view, guard);
    },
    options,
  );
  scheduleExpiry(view, guard);
  return guard;
}

// The click a swipe's press and release make, swallowed. One guard per window, however many surfaces (nested or on
// the same element) took the press, so a single click clears it and no listener outlives it.

interface Guard {
  until: number;
  readonly controller: AbortController;
}

const guards = new WeakMap<Window, Guard>();

/** The guard pending on `view`, if any. */
export const pendingSwallow = (view: Window): object | undefined => guards.get(view);

/** Clears `view`'s guard; with `only`, only if it is still that guard. */
export function clearClickSwallow(view: Window, only?: object): void {
  const guard = guards.get(view);
  if (guard === undefined || (only !== undefined && guard !== only)) return;
  guard.controller.abort();
  guards.delete(view);
}

/**
 * Swallows the next counted click on `view` if it comes by `until` (an event timestamp). The guard removes itself on
 * the next click (swallowed or not) and on the next `pointerdown`. Returns the guard, so its owner can clear it.
 */
export function armClickSwallow(view: Window, until: number): object {
  const existing = guards.get(view);
  if (existing !== undefined) {
    existing.until = Math.max(existing.until, until);
    return existing;
  }
  const guard: Guard = { until, controller: new AbortController() };
  guards.set(view, guard);
  const options = { capture: true, signal: guard.controller.signal };
  view.addEventListener(
    "click",
    (event: MouseEvent) => {
      const limit = guard.until;
      clearClickSwallow(view, guard);
      // A click from the keyboard has no count, and one after the limit is the user's own.
      if (event.detail === 0 || event.timeStamp > limit) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    options,
  );
  view.addEventListener("pointerdown", () => clearClickSwallow(view, guard), options);
  return guard;
}

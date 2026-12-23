// Options for attachMouseSwipe that read their values from a callback at each press, so renderers attach once and
// prop changes still apply. Internal.
import { attachMouseSwipe, type AttachMouseSwipeOptions, type MouseSwipeSink } from "../dom/attach.js";

/** {@link AttachMouseSwipeOptions} with an optional sink (no sink: nothing attaches) and an on/off switch. */
export interface MouseSwipeBinding extends Omit<AttachMouseSwipeOptions, "sink"> {
  readonly sink?: MouseSwipeSink | null;
  /** Default `true`. */
  readonly enabled?: boolean;
}

/** Whether a binding asks for a mouse swipe now. */
export const bindingWants = (binding: MouseSwipeBinding | null | undefined): boolean => binding != null && binding.enabled !== false && binding.sink != null;

/** Options whose every field is read from `read()` when used. */
export function liveSwipeOptions(read: () => MouseSwipeBinding): AttachMouseSwipeOptions {
  return {
    get axis() {
      return read().axis;
    },
    get exclusions() {
      return read().exclusions;
    },
    get decidePx() {
      return read().decidePx;
    },
    get holdToSelectMs() {
      return read().holdToSelectMs;
    },
    get minCommitPx() {
      return read().minCommitPx;
    },
    get axisRatio() {
      return read().axisRatio;
    },
    getScale: () => read().getScale?.() ?? 1,
    get toLocal() {
      return read().toLocal;
    },
    // The sink itself, not a wrapper that reads it at each call: attachMouseSwipe keeps the one read at the press, so a
    // swipe ends on the sink it started with. Nullish here means the press stays native.
    get sink(): MouseSwipeSink {
      return read().sink as MouseSwipeSink;
    },
  };
}

/**
 * A mouse swipe on whichever element `update` last gave, attached while the binding wants one. Renderers drive it from
 * their effects.
 */
export function createSwipeBinding(): { update(element: HTMLElement | null | undefined, binding: MouseSwipeBinding | null | undefined): void; destroy(): void } {
  let current: MouseSwipeBinding = {};
  let attachedTo: HTMLElement | null = null;
  let detach: (() => void) | null = null;
  /** Counts `update` and `destroy` calls, so one resumed after a reentrant call made inside it stops. */
  let generation = 0;
  const live = liveSwipeOptions(() => current);
  /** Published before the swipe's teardown cancel runs: the sink may update or destroy the binding inside it. */
  const stop = (): void => {
    const stopSwipe = detach;
    detach = null;
    attachedTo = null;
    stopSwipe?.();
  };
  return {
    update(element, binding) {
      const mine = ++generation;
      const target = bindingWants(binding) && element != null ? element : null;
      // A swipe under way keeps the sink it read at its press, so the new options can apply first.
      current = binding ?? {};
      if (target !== attachedTo) {
        stop();
        if (generation !== mine) return;
      }
      if (target !== null && attachedTo === null) {
        attachedTo = target;
        detach = attachMouseSwipe(target, live);
      }
    },
    destroy() {
      generation += 1;
      stop();
    },
  };
}

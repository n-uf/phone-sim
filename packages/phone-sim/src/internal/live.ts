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
  const live = liveSwipeOptions(() => current);
  const destroy = (): void => {
    detach?.();
    detach = null;
    attachedTo = null;
  };
  return {
    update(element, binding) {
      const target = bindingWants(binding) && element != null ? element : null;
      // Detach before the new options apply: a swipe under way is cancelled on the sink it started with.
      if (target !== attachedTo) destroy();
      current = binding ?? {};
      if (target !== null && target !== attachedTo) {
        detach = attachMouseSwipe(target, live);
        attachedTo = target;
      }
    },
    destroy,
  };
}

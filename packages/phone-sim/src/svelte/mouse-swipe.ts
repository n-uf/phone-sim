import type { Action } from "svelte/action";
import { createSwipeBinding, type MouseSwipeBinding } from "../internal/live.js";

/** Options of {@link mouseSwipe}: `attachMouseSwipe`'s, with an optional sink and an `enabled` switch. */
export type MouseSwipeActionOptions = MouseSwipeBinding;

/**
 * `use:mouseSwipe={options}`: `attachMouseSwipe` on the element while `enabled` (default `true`) and a sink is given.
 * Other options are read at each press, so updating them does not re-attach.
 */
export const mouseSwipe: Action<HTMLElement, MouseSwipeActionOptions | undefined> = (node, options) => {
  const binding = createSwipeBinding();
  binding.update(node, options);
  return {
    update: (next) => binding.update(node, next),
    destroy: () => binding.destroy(),
  };
};

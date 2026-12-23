/**
 * `@n-uf/phone-sim/dom`: mouse drags that swipe as a finger does, on any element, with or without the phone frame.
 * Uses the DOM only; no animation library and no framework.
 */
export { attachMouseSwipe, composeSinks } from "./dom/attach.js";
export type {
  AttachMouseSwipeOptions,
  LocalPoint,
  MouseSwipeCancelEvent,
  MouseSwipeCancelReason,
  MouseSwipeEndEvent,
  MouseSwipeMoveEvent,
  MouseSwipeSink,
  MouseSwipeStartEvent,
  ToLocal,
} from "./dom/attach.js";
export { DEFAULT_EXCLUDE_SELECTOR, DEFAULT_KEEP_ATTRIBUTES } from "./dom/exclusions.js";
export type { MouseSwipeExclusions } from "./dom/exclusions.js";
export { lockOverscroll } from "./dom/markers.js";
export type { MouseSwipeThresholds, SwipeAxis } from "./core/types.js";

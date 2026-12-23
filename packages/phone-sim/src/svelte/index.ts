/**
 * `@n-uf/phone-sim/svelte`: `<PhoneSim>` and the `mouseSwipe` action for Svelte 5. Needs the optional peer `svelte`.
 */
export { default as PhoneSim } from "./PhoneSim.svelte";
export { mouseSwipe } from "./mouse-swipe.js";
export type { MouseSwipeActionOptions } from "./mouse-swipe.js";
export type { PhoneSimChangeDetail, PhoneSimOptions, PhoneSimOverscroll } from "../internal/view.js";
export type { MouseSwipeSink } from "../dom/attach.js";

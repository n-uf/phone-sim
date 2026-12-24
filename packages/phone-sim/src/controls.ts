/**
 * `@n-uf/phone-sim/controls`: light around the phone. The ways to hold it as small models, words and a grip on the ring
 * of `./3d`, fine arcs for tilt and fold, and a switch of two models. Uses the DOM only; the words are the page's.
 * Each piece stands alone, so a bundler drops the ones that aren't used.
 */
export { postureAt, posturesFor } from "./controls/postures.js";
export type { HeldPhone, Posture, PostureId } from "./controls/postures.js";
export { posturePicker } from "./controls/picker.js";
export type { PostureItem, PosturePickerOptions } from "./controls/picker.js";
export { ringGrip } from "./controls/ring.js";
export type { RingGripOptions, RingWords } from "./controls/ring.js";
export { foldArc, tiltArc } from "./controls/arcs.js";
export type { FoldArcOptions, TiltArcOptions } from "./controls/arcs.js";
export { modelSwitch } from "./controls/switch.js";
export type { ModelSwitchOptions, SwitchItem } from "./controls/switch.js";
export type { ClickOptions } from "./controls/tick.js";
export type { Choice } from "./controls/radios.js";
export type { Control, ControlledPhone, ControlledPhoneState } from "./controls/dom.js";

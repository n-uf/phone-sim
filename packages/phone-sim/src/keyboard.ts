/**
 * `@n-uf/phone-sim/keyboard`: the phone's on-screen keyboard, over a page in the frame, and the push it gives that page.
 * Uses the DOM only; `keyboard.css` is its look.
 */
export { attachKeyboard } from "./keyboard/attach.js";
export type { KeyboardState, PhoneKeyboard, PhoneKeyboardOptions } from "./keyboard/attach.js";
export type { KeyboardWords } from "./keyboard/keys.js";

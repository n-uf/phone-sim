/**
 * `@n-uf/phone-sim/element`: `<phone-sim>`, the phone frame as a light-DOM custom element. Importing this module
 * defines nothing; call `definePhoneSimElement()` or import `@n-uf/phone-sim/element/register`.
 */
export { PhoneSimElement, definePhoneSimElement } from "./element/phone-sim-element.js";
export type { PhoneSimChangeDetail, PhoneSimOptions, PhoneSimOverscroll } from "./internal/view.js";

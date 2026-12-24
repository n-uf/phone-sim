/** `@n-uf/phone-sim/element/register`: defines `<phone-sim>` once (a no-op on a server or when already defined). */
import { definePhoneSimElement } from "./phone-sim-element.js";
// Brings the tag and its event into a page's types, which this import alone would not.
export type { PhoneSimElement } from "./phone-sim-element.js";

definePhoneSimElement();

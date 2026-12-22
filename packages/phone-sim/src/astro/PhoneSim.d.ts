// Types of `@n-uf/phone-sim/astro`, written by hand: they import nothing from Astro, so they hold across Astro 5 to 7.
import type { PhoneSimOptions } from "../internal/view.js";

/** Props of the Astro `<PhoneSim>`: the shared options except `sink` (a server cannot pass functions), and attributes. */
export interface PhoneSimAstroProps extends Omit<PhoneSimOptions, "sink"> {
  readonly class?: string;
  readonly id?: string;
  readonly style?: string;
  readonly title?: string;
  readonly role?: string;
  readonly [attribute: `data-${string}`]: string | number | boolean | undefined;
  readonly [attribute: `aria-${string}`]: string | number | boolean | undefined;
}

/** The phone frame as server-rendered `<phone-sim>`. Slots: default (the screen) and `header`. */
declare function PhoneSim(props: PhoneSimAstroProps): unknown;
export default PhoneSim;

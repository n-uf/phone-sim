// Types of `@n-uf/phone-sim/astro/motion`, written by hand: they import nothing from Astro.
import type { PhoneSimAstroProps } from "./PhoneSim.js";

/** Props of `<MotionPhoneSim>`: the same as `<PhoneSim>`. */
export type MotionPhoneSimAstroProps = PhoneSimAstroProps;

/** `<PhoneSim>` whose mouse swipes go to `@n-uf/motion`'s paged swipe. Slots: default and `header`. */
declare function MotionPhoneSim(props: MotionPhoneSimAstroProps): unknown;
export default MotionPhoneSim;

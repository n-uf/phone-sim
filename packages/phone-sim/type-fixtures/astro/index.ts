// Astro, with only astro installed: the components' types import nothing from Astro.
import type PhoneSim from "@n-uf/phone-sim/astro";
import type { PhoneSimAstroProps } from "@n-uf/phone-sim/astro";
import type MotionPhoneSim from "@n-uf/phone-sim/astro/motion";

const props: PhoneSimAstroProps = { preset: "android", interactive: false, class: "frame", "data-demo": "1", overscroll: "none" };
const fromComponent: Parameters<typeof PhoneSim>[0] = props;
const fromMotion: Parameters<typeof MotionPhoneSim>[0] = { ...props, interactive: true };
export { fromComponent, fromMotion };

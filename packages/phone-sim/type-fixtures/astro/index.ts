// Astro, with only astro installed: the components' types import nothing from Astro.
import type PhoneSim from "@n-uf/phone-sim/astro";
import type { PhoneSimAstroExclusions, PhoneSimAstroProps } from "@n-uf/phone-sim/astro";
import type MotionPhoneSim from "@n-uf/phone-sim/astro/motion";

const exclusions: PhoneSimAstroExclusions = { selector: ".map", includeDefaults: false, keepAttributes: ["data-keep"], excludeAxisScrollers: false, excludeScrollbarGutters: false };
// A server cannot send a function.
// @ts-expect-error shouldExclude is client-only
const withPredicate: PhoneSimAstroExclusions = { shouldExclude: () => true };
const props: PhoneSimAstroProps = { preset: "android", interactive: false, class: "frame", "data-demo": "1", overscroll: "none", finish: "orange", viewportFit: "cover", statusBar: "auto", fold: 0, exclusions };
export { withPredicate };
const fromComponent: Parameters<typeof PhoneSim>[0] = props;
const fromMotion: Parameters<typeof MotionPhoneSim>[0] = { ...props, interactive: true };
export { fromComponent, fromMotion };

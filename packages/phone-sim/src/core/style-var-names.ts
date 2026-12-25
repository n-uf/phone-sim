import type { PhoneStyleVar } from "./style-vars.js";

/**
 * Every custom property `toPhoneStyleVars` can emit, so a renderer can clear the ones a new geometry drops. A file of its
 * own: renderers whose framework clears them itself don't carry the list.
 */
export const PHONE_STYLE_VAR_NAMES: readonly PhoneStyleVar[] = Object.freeze(
  (
    "width height radius bezel inset fold glass " +
    "safe-top safe-right safe-bottom safe-left pad-top pad-right pad-bottom pad-left beside-top beside-right beside-bottom " +
    "status-height status-track status-padding-bottom status-padding-top status-start status-end status-corner status-gap status-time " +
    "cutout-x cutout-y cutout-width cutout-height cutout-radius cutout-left cutout-top " +
    "home-width home-height home-offset metal back shine metal-width curve body slice"
  )
    .split(" ")
    .map((name): PhoneStyleVar => `--phone-sim-${name}`),
);

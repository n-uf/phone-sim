import * as fc from "fast-check";
import { DEVICE_PRESET_IDS } from "../../src/index.js";
import type { PhoneSimOptions } from "../../src/internal/view.js";

/** Generated props shared by every renderer (no sink: servers and static frames). */
export const optionsArb: fc.Arbitrary<PhoneSimOptions & { header: boolean }> = fc.record(
  {
    active: fc.boolean(),
    preset: fc.constantFrom(...DEVICE_PRESET_IDS),
    orientation: fc.constantFrom("portrait" as const, "landscape" as const),
    statusBar: fc.boolean(),
    homeIndicator: fc.boolean(),
    surface: fc.constantFrom("auto" as const, "light" as const, "dark" as const),
    fit: fc.constantFrom("contain" as const, "scale" as const, "none" as const),
    time: fc.constantFrom("9:41", "12:30", "<b>&"),
    header: fc.boolean(),
  },
  { requiredKeys: ["header"] },
);

/** The options without the test-only `header` flag. */
export const withoutHeader = ({ header: _, ...options }: PhoneSimOptions & { header: boolean }): PhoneSimOptions => options;

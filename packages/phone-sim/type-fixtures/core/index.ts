// The core entry with no DOM library at all: its types must not need one.
import {
  DEFAULT_PHONE_TIME,
  DEFAULT_SWIPE_THRESHOLDS,
  DEVICE_PRESETS,
  PHONE_ICONS,
  decidePress,
  defineDevicePreset,
  resolvePhoneGeometry,
  shouldCommitSwipe,
  toPhoneStyleVars,
  type DevicePreset,
  type PhoneGeometry,
  type PressDecision,
} from "@n-uf/phone-sim";

const custom: DevicePreset = defineDevicePreset({ id: "tablet", width: 600, height: 900 });
const geometry: PhoneGeometry = resolvePhoneGeometry(DEVICE_PRESETS.iphone, { orientation: "landscape" });
const vars: Record<`--phone-sim-${string}`, string> = toPhoneStyleVars(resolvePhoneGeometry(custom));
const decision: PressDecision = decidePress({ dx: 10, dy: 1, heldMs: 30, axis: "x" }, DEFAULT_SWIPE_THRESHOLDS);
const commit: boolean = shouldCommitSwipe({ dx: 30, dy: 0 });
const time: string = DEFAULT_PHONE_TIME;
const paths: number = PHONE_ICONS.battery.shapes.length;
export { commit, decision, geometry, paths, time, vars };

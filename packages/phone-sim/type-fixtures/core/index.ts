// The core entry with no DOM library at all: its types must not need one.
import {
  DEFAULT_PHONE_TIME,
  DEFAULT_SWIPE_THRESHOLDS,
  DEVICE_PRESETS,
  PHONE_FINISHES,
  PHONE_ICONS,
  decidePress,
  defineDevicePreset,
  resolvePhoneGeometry,
  shouldCommitSwipe,
  toPhoneStyleVars,
  type DevicePreset,
  type PhoneFinishId,
  type PhoneGeometry,
  type PhoneOrientation,
  type PressDecision,
} from "@n-uf/phone-sim";

const custom: DevicePreset = defineDevicePreset({ id: "tablet", width: 600, height: 900 });
const foldable: DevicePreset = defineDevicePreset({
  id: "book",
  width: 800,
  height: 600,
  body: { width: 830, height: 630, cornerRadius: 40, buttons: [{ id: "side", edge: "right", offset: 100, length: 60 }], cover: { width: 400, height: 600, cutout: { kind: "none" } } },
  body3d: { depth: 20, anything: [1, 2] },
  landscape: { statusBar: true, insets: "both" },
});
const ids: readonly PhoneFinishId[] = PHONE_FINISHES.map((finish) => finish.id);
const words: readonly PhoneOrientation[] = ["portrait-primary", "portrait-secondary", "landscape-primary", "landscape-secondary"];
const closed: PhoneGeometry = resolvePhoneGeometry(foldable, { fold: 0, finish: "navy", statusBar: "auto", viewportFit: "cover" });
export { closed, ids, words };
const geometry: PhoneGeometry = resolvePhoneGeometry(DEVICE_PRESETS.iphone, { orientation: "landscape" });
const vars: Record<`--phone-sim-${string}`, string> = toPhoneStyleVars(resolvePhoneGeometry(custom));
const decision: PressDecision = decidePress({ dx: 10, dy: 1, heldMs: 30, axis: "x" }, DEFAULT_SWIPE_THRESHOLDS);
const commit: boolean = shouldCommitSwipe({ dx: 30, dy: 0 });
const time: string = DEFAULT_PHONE_TIME;
const paths: number = PHONE_ICONS.battery.shapes.length;
export { commit, decision, geometry, paths, time, vars };

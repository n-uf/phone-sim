/**
 * `@n-uf/phone-sim`: the pure core. Device presets, finishes, orientation and safe-area geometry, the frame's CSS
 * custom properties, the status bar's icons, and the mouse swipe's press rules. No DOM, no host globals, no dependencies.
 */
export type {
  DevicePreset,
  DevicePresetId,
  MouseSwipeThresholds,
  PhoneBody,
  PhoneBody3D,
  PhoneButton,
  PhoneCover,
  PhoneCutout,
  PhoneEdge,
  PhoneFinish,
  PhoneFinishId,
  PhoneFit,
  PhoneHomeIndicator,
  PhoneLandscape,
  PhoneOrientation,
  PhoneSurface,
  PhoneViewportFit,
  PressDecision,
  SwipeAxis,
} from "./core/types.js";
export { DEFAULT_HOME_INDICATOR, DEVICE_PRESET_IDS, DEVICE_PRESETS, isDevicePresetId, resolvePhoneBody } from "./core/presets.js";
export { defineDevicePreset } from "./core/define-preset.js";
export type { DevicePresetInput } from "./core/define-preset.js";
export { PHONE_FINISHES, resolvePhoneFinish } from "./core/finishes.js";
export { LANDSCAPE_STATUS_BAR_HEIGHT, resolveDevicePreset, resolvePhoneGeometry } from "./core/geometry.js";
export type { PhoneBand, PhoneCutoutBox, PhoneGeometry, PhoneGeometryOptions, PhoneSafeArea, PhoneStatusBarBox } from "./core/geometry.js";
export { PHONE_STYLE_VAR_NAMES } from "./core/style-var-names.js";
export { toPhoneStyleVars } from "./core/style-vars.js";
export type { PhoneStyleVar } from "./core/style-vars.js";
export { DEFAULT_PHONE_TIME, PHONE_ICONS } from "./core/icons.js";
export type { PhoneIcon, PhoneIconShape } from "./core/icons.js";
export { DEFAULT_SWIPE_THRESHOLDS, decidePress, resolveSwipeThresholds, shouldCommitSwipe } from "./core/swipe.js";
export type { PressSample, ReleaseSample } from "./core/swipe.js";

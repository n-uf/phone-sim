/**
 * `@n-uf/phone-sim`: the pure core. Device presets, orientation and safe-area geometry, the frame's CSS custom
 * properties, the status bar's icons, and the mouse swipe's press rules. No DOM, no host globals, no dependencies.
 */
export type {
  DevicePreset,
  DevicePresetId,
  MouseSwipeThresholds,
  PhoneCutout,
  PhoneFit,
  PhoneHomeIndicator,
  PhoneOrientation,
  PhoneSurface,
  PressDecision,
  SwipeAxis,
} from "./core/types.js";
export { DEFAULT_HOME_INDICATOR, DEVICE_PRESET_IDS, DEVICE_PRESETS, defineDevicePreset, isDevicePresetId } from "./core/presets.js";
export type { DevicePresetInput } from "./core/presets.js";
export { LANDSCAPE_STATUS_BAR_HEIGHT, PHONE_STYLE_VAR_NAMES, resolveDevicePreset, resolvePhoneGeometry, toPhoneStyleVars } from "./core/geometry.js";
export type { PhoneCutoutBox, PhoneGeometry, PhoneGeometryOptions, PhoneSafeArea, PhoneStyleVar } from "./core/geometry.js";
export { DEFAULT_PHONE_TIME, PHONE_ICONS } from "./core/icons.js";
export type { PhoneIcon, PhoneIconShape } from "./core/icons.js";
export { DEFAULT_SWIPE_THRESHOLDS, decidePress, resolveSwipeThresholds, shouldCommitSwipe } from "./core/swipe.js";
export type { PressSample, ReleaseSample } from "./core/swipe.js";

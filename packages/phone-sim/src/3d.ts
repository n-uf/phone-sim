/**
 * `@n-uf/phone-sim/3d`: a realistic body, drawn with WebGL2 around the live page of a light frame, that turns and folds.
 * Uses the DOM only; no framework and no 3D library. Without WebGL2 the light frame stays as it is.
 */
export { attachPhone3D } from "./3d/attach.js";
export type { Phone3D, Phone3DOptions, Phone3DState, PhoneHoverDetail, PhonePaneId, PhoneShapeDetail, PhoneTapDetail } from "./3d/attach.js";
export { PHONE_POSTURES } from "./3d/poses.js";
export type { PhoneAngles, PhonePose, PhonePosture, PhonePostureId } from "./3d/poses.js";
export type { PhoneMark } from "./3d/mark.js";
export type { PhoneAxis, PhoneTapPart } from "./3d/turning.js";

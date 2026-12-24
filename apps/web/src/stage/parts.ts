// What every phone of this site takes of the library around its frame: the controls, whose stylesheet comes with their script
// (./style.ts), and the 3D body, which loads by itself. The bridge and the keyboard are only the stage's.
import controls from "@n-uf/phone-sim/controls.css?inline";
import phone3DAddress from "virtual:phone-3d-address";
import { again } from "./again";
import { addStyle } from "./style";

addStyle(controls);

export { foldArc, modelSwitch, postureAt, posturePicker, posturesFor, ringGrip, tiltArc } from "@n-uf/phone-sim/controls";
export type { Control, ModelSwitchOptions, Posture, PostureId } from "@n-uf/phone-sim/controls";
export type { Phone3D } from "@n-uf/phone-sim/3d";

export const loadPhone3D = () => again(() => import("./phone-3d"), phone3DAddress, ({ attachPhone3D }) => typeof attachPhone3D === "function");

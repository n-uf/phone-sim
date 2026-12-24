// The library's parts around a framed page, in one place. The controls come from the library already. The bridge, the
// keyboard and the change of weight are still being built there; ./parts/* stands in for them under the same names and
// signatures. When an entry is released, its line here becomes an import from the package and its stand-in goes:
//
//   connectPage     "@n-uf/phone-sim/bridge"
//   attachKeyboard  "@n-uf/phone-sim/keyboard", with "@n-uf/phone-sim/keyboard.css"
//   loadPhone3D     () => import("@n-uf/phone-sim/3d"), once it takes `weight` and has `subscribe`
//
// Their stylesheets come with their scripts (./style.ts).
import controls from "@n-uf/phone-sim/controls.css?inline";
import phone3DAddress from "virtual:phone-3d-address";
import { again } from "./again";
import { addStyle } from "./style";

addStyle(controls);

export { foldArc, modelSwitch, postureAt, posturePicker, posturesFor, ringGrip, tiltArc } from "@n-uf/phone-sim/controls";
export type { Control, ModelSwitchOptions, Posture, PostureId } from "@n-uf/phone-sim/controls";
export { connectPage } from "./parts/bridge";
export type { PageBridge } from "./parts/bridge";
export { attachKeyboard } from "./parts/keyboard";
export type { PhoneKeyboard } from "./parts/keyboard";
export type { WeightedPhone, WeightedPhoneOptions } from "./parts/phone-3d";

/** The 3D body, which loads apart from everything else. */
export const loadPhone3D = () => again(() => import("./parts/phone-3d"), phone3DAddress, ({ attachPhone3D }) => typeof attachPhone3D === "function");

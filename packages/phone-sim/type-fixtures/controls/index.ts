// The controls around the phone, with the real 3D handle and a stand-in, and with no framework or motion types installed.
import type { Phone3D } from "@n-uf/phone-sim/3d";
import { foldArc, modelSwitch, postureAt, posturePicker, posturesFor, ringGrip, tiltArc, type Control, type ControlledPhone, type ControlledPhoneState, type ModelSwitchOptions, type PostureId, type PostureItem, type TiltArcOptions } from "@n-uf/phone-sim/controls";

const host: HTMLElement = document.createElement("div");
const frame: HTMLElement = document.createElement("div");
declare const real: Phone3D;
const phone: ControlledPhone = real;
const standIn: ControlledPhone = {
  state: { weight: "3d", moving: false, yaw: 0, pitch: 0, ring: null },
  set() {}, hold() {}, turn() {}, letGo() {},
  subscribe: (_run: (state: ControlledPhoneState) => void) => () => {},
};
const words: Readonly<Record<PostureId, string>> = { front: "Front", angle: "Upright", landscape: "On its side", layers: "Layers", open: "Open", upright: "Upright", half: "Half open", laptop: "Laptop", standing: "Standing", closed: "Closed" };
const items: PostureItem[] = posturesFor("iphone-duo", "3d").map((posture) => ({ ...posture, label: words[posture.id] }));
const picker = posturePicker(host, { items: [...items, { id: "book", label: "Book", fold: 90, orientation: "portrait", pose: { yaw: 0, pitch: 0 } }], value: null, onPick: (id: string) => console.log(id) });
picker.set({ value: postureAt("iphone-duo", 90, { orientation: frame.dataset.orientation, weight: "light" }) });
for (const { pose, exploded } of posturesFor({ id: "mine", label: "", width: 300, height: 600, cornerRadius: 0, bezelWidth: 1, insetPadding: 0, statusBarHeight: 20, trackWidth: 90, cutout: { kind: "none" }, homeIndicator: null }, "light")) real.set({ pose, exploded });
const tilt: Control<TiltArcOptions> = tiltArc(host, null, { label: "Tilt" });
tilt.set({ phone: standIn, disabled: true, haptic: false, onSnap: (value: number) => console.log(value) });
foldArc(host, frame, undefined, { label: "Fold", onFold: (fold: number, done: boolean) => console.log(fold, done) }).set({ phone });
ringGrip(frame, phone, { label: "Turn", words: { front: "Front", side: "Side", back: "Back" } }).destroy();
modelSwitch(host, { label: "View", items: [{ id: "light", label: "2D" }, { id: "site", label: "Site", element: host }], value: "light", onPick: (id) => console.log(id) });
// What is picked has the type of the ids that were given, with no word of the page's for it.
const depth: Control<ModelSwitchOptions> = modelSwitch(host, { items: [{ id: "light", label: "2D" }, { id: "3d", label: "3D" }], value: real.state.weight, onPick: (weight) => real.set({ weight }) });
depth.set({ value: "site", items: [{ id: "light", label: "2D" }, { id: "site", label: "Site", element: host }] });
posturePicker(host, { items: posturesFor("android", "3d").map((posture) => ({ ...posture, label: words[posture.id] })), value: null, onPick: (id) => console.log(words[id]) });
// @ts-expect-error a site is no weight
modelSwitch(host, { items: [{ id: "light", label: "2D" }, { id: "site", label: "Site", element: host }], value: "light", onPick: (weight) => real.set({ weight }) });
// @ts-expect-error a switch has two models
modelSwitch(host, { items: [{ id: "light", label: "2D" }], value: "light", onPick() {} });
// @ts-expect-error a phone has the methods of the 3D handle
tiltArc(host, { state: standIn.state }, { label: "Tilt" });

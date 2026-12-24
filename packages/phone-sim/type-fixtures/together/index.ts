// Every entry of a page that uses them all: what each declares for the whole page stands beside the others', once.
import { connectPage } from "@n-uf/phone-sim/bridge";
import { modelSwitch } from "@n-uf/phone-sim/controls";
import { attachPhone3D, type PhoneShapeDetail } from "@n-uf/phone-sim/3d";
import { definePhoneSimElement, type PhoneSimChangeDetail, type PhoneSimElement } from "@n-uf/phone-sim/element";
import "@n-uf/phone-sim/element/register";
import { attachKeyboard, type KeyboardState } from "@n-uf/phone-sim/keyboard";

definePhoneSimElement();
const phone: PhoneSimElement = document.createElement("phone-sim");
const phone3d = attachPhone3D(phone);
const keyboard = attachKeyboard(phone);
const iframe = phone.appendChild(document.createElement("iframe"));
connectPage(iframe, phone, { onPage: (page) => keyboard.watch(page) });
modelSwitch(document.body, { items: [{ id: "light", label: "2D" }, { id: "3d", label: "3D" }], value: phone3d.state.weight, onPick: (weight) => phone3d.set({ weight }) });
phone.addEventListener("phone-sim-change", ({ detail }) => ((_: PhoneSimChangeDetail) => {})(detail));
phone.addEventListener("phone-sim-shape", ({ detail }) => ((_: PhoneShapeDetail) => {})(detail));
phone.addEventListener("phone-sim-keyboard", ({ detail }) => ((_: KeyboardState) => {})(detail));
export { phone };

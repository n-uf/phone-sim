// The phones one can choose, by name and with their size, and the small models over the words of a switch. The same on the
// stage and beside an article.
import { DEVICE_PRESETS, type DevicePresetId } from "@n-uf/phone-sim";
import css from "./models.css?inline";
import { addStyle } from "./style";

addStyle(css);

const PHONES = { "iphone-18-pro": "iPhone 18 Pro", "iphone-18-pro-max": "iPhone 18 Pro Max", "iphone-air": "iPhone Air", android: "Android", "iphone-duo": "iPhone Duo" } satisfies Partial<Record<DevicePresetId, string>>;
export type PhoneId = keyof typeof PHONES;
export const PHONE_IDS = Object.keys(PHONES) as PhoneId[];

/** A model of the thing itself; ./models.css draws it. */
export const model = (name: string): HTMLElement => {
  const el = document.createElement("span");
  el.className = name;
  el.append(document.createElement("i"));
  return el;
};

/** Puts a word for each phone into `host`. Returns what marks the one that is there. */
export function phoneTabs(host: HTMLElement, ids: readonly PhoneId[], onPick: (id: PhoneId) => void): (id: DevicePresetId) => void {
  const tabs = ids.map((id) => {
    const tab = document.createElement("button");
    const small = document.createElement("small");
    small.textContent = `${DEVICE_PRESETS[id].width} × ${DEVICE_PRESETS[id].height}`;
    tab.type = "button";
    tab.className = "tab";
    tab.dataset.model = id;
    tab.append(PHONES[id], small);
    tab.addEventListener("click", () => onPick(id));
    return tab;
  });
  host.append(...tabs);
  return (chosen) => tabs.forEach((tab) => tab.setAttribute("aria-pressed", String(tab.dataset.model === chosen)));
}

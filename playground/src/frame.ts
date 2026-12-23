// One <phone-sim> and a control for everything that says what it draws; the address holds the same values.
import "@n-uf/phone-sim/styles.css";
import { DEVICE_PRESET_IDS, PHONE_FINISHES } from "@n-uf/phone-sim";
import "@n-uf/phone-sim/element/register";
import type { PhoneSimElement } from "@n-uf/phone-sim/element";

const phone = document.getElementById("phone") as PhoneSimElement;
const form = document.getElementById("controls") as HTMLFormElement;
const query = new URLSearchParams(location.search);

/** Attribute (or `page`, `theme`), label, choices; the first one is the default and leaves the attribute out. */
const CHOICES: ReadonlyArray<readonly [name: string, label: string, values: readonly string[]]> = [
  ["preset", "Phone", DEVICE_PRESET_IDS],
  ["orientation", "Held", ["portrait", "landscape", "landscape-secondary"]],
  ["finish", "Finish", ["none", ...PHONE_FINISHES.map((finish) => finish.id)]],
  ["surface", "Screen", ["auto", "light", "dark"]],
  ["viewport-fit", "Page", ["contain", "cover"]],
  ["status-bar", "Status bar", ["auto", "true", "false"]],
  ["home-indicator", "Home bar", ["preset's", "true", "false"]],
  ["fit", "Size", ["scale", "contain", "none"]],
  ["page", "Background", ["frame's", "own"]],
  ["theme", "Around it", ["light", "dark"]],
];

const apply = (name: string, value: string, standard: string): void => {
  if (name === "page" || name === "theme") document.documentElement.dataset[name] = value;
  else if (value === standard && name !== "fit") phone.removeAttribute(name);
  else phone.setAttribute(name, value);
  if (value === standard) query.delete(name);
  else query.set(name, value);
  history.replaceState(null, "", `?${query}`);
};

for (const [name, text, values] of CHOICES) {
  const label = document.createElement("label");
  const select = document.createElement("select");
  select.name = name;
  select.append(...values.map((value) => new Option(value)));
  label.append(text, select);
  form.append(label);
  const standard = values[0] ?? "";
  select.value = query.get(name) ?? standard;
  apply(name, select.value, standard);
  select.addEventListener("change", () => apply(name, select.value, standard));
}

const fold = Object.assign(document.createElement("input"), { type: "range", min: "0", max: "180", step: "5", name: "fold", value: query.get("fold") ?? "180" });
const foldLabel = document.createElement("label");
foldLabel.append("Fold (foldable only)", fold);
form.append(foldLabel);
apply("fold", fold.value, "180");
fold.addEventListener("input", () => apply("fold", fold.value, "180"));
if (query.has("bare")) form.hidden = true;

let counted = 0;
document.getElementById("count")?.addEventListener("click", (event) => {
  counted += 1;
  const number = (event.currentTarget as HTMLElement).querySelector("span");
  if (number !== null) number.textContent = String(counted);
});
document.getElementById("rows")?.append(
  ...Array.from({ length: 24 }, (_, i) => Object.assign(document.createElement("li"), { textContent: `Stop ${i + 1}: ${["the mill", "the bridge", "the long field", "the ferry"][i % 4]}` })),
);

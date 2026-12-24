// Pure helpers of the phones page's demo (no DOM writes); tested by apps/web/scripts/demo-phones.test.mjs.
import { DEVICE_PRESET_IDS } from "@n-uf/phone-sim";

export const PRESET_IDS = DEVICE_PRESET_IDS;

/** What the phones are called; the markup says their ids. @type {Readonly<Record<string, string>>} */
export const PRESET_NAMES = Object.freeze({
  iphone: "iPhone",
  "iphone-max": "iPhone Max",
  "iphone-notch": "iPhone, notch",
  "iphone-se": "iPhone SE",
  android: "Android",
  "iphone-18-pro": "iPhone 18 Pro",
  "iphone-18-pro-max": "iPhone 18 Pro Max",
  "iphone-air": "iPhone Air",
  "iphone-duo": "iPhone Duo",
});

export const THEME_VAR_NAMES = Object.freeze(["--phone-sim-bg", "--phone-sim-ink", "--phone-sim-cutout-bg"]);

/** The colours to choose: values for {@link THEME_VAR_NAMES}; `default` sets none, and the app has the finish's. */
export const THEMES = Object.freeze({
  default: Object.freeze({ label: "From the finish", vars: Object.freeze({}) }),
  graphite: Object.freeze({ label: "Graphite", vars: Object.freeze({ "--phone-sim-bg": "#1c1e24", "--phone-sim-ink": "#f1f2f6", "--phone-sim-cutout-bg": "#000000" }) }),
  sand: Object.freeze({ label: "Sand", vars: Object.freeze({ "--phone-sim-bg": "#f6efe2", "--phone-sim-ink": "#3b3022", "--phone-sim-cutout-bg": "#17130d" }) }),
  ocean: Object.freeze({ label: "Ocean", vars: Object.freeze({ "--phone-sim-bg": "#0f2a3f", "--phone-sim-ink": "#e3f2ff", "--phone-sim-cutout-bg": "#02080d" }) }),
});

/** The phone that folds: it is held in ways of its own. */
export const FOLDABLE = "iphone-duo";

/** Its ways to be held, as the library has them on the home page (the test compares the two). */
export const FOLDS = Object.freeze({
  open: Object.freeze({ label: "Open", fold: 180, orientation: "portrait" }),
  upright: Object.freeze({ label: "Upright", fold: 180, orientation: "landscape" }),
  half: Object.freeze({ label: "Half open", fold: 122, orientation: "portrait" }),
  closed: Object.freeze({ label: "Closed", fold: 0, orientation: "portrait" }),
});

/**
 * @typedef {object} PhonesState
 * @property {string} preset
 * @property {"portrait" | "landscape"} orientation how any other phone is held
 * @property {keyof typeof FOLDS} folded how the {@link FOLDABLE} is
 * @property {boolean} statusBar
 * @property {"preset" | "on" | "off"} homeIndicator
 * @property {keyof typeof THEMES} theme
 * @property {boolean} active
 */

/** @type {Readonly<PhonesState>} */
export const DEFAULT_STATE = Object.freeze({ preset: "iphone-18-pro", orientation: "portrait", folded: "open", statusBar: true, homeIndicator: "preset", theme: "default", active: true });

/** The choices: field name, legend and `[value, label]`. Two of them share the row "Position", one for each kind of phone. */
export const CONTROLS = Object.freeze([
  { name: "preset", legend: "Phone", choices: PRESET_IDS.map((id) => [id, PRESET_NAMES[id] ?? id]) },
  { name: "orientation", legend: "Position", choices: [["portrait", "Upright"], ["landscape", "On its side"]] },
  { name: "folded", legend: "Position", choices: Object.entries(FOLDS).map(([id, { label }]) => [id, label]) },
  { name: "statusBar", legend: "Status bar", choices: [["on", "Shown"], ["off", "Hidden"]] },
  { name: "homeIndicator", legend: "Home bar", choices: [["preset", "Default"], ["on", "Shown"], ["off", "Hidden"]] },
  { name: "theme", legend: "Colors", choices: Object.entries(THEMES).map(([id, theme]) => [id, theme.label]) },
  { name: "active", legend: "Frame", choices: [["on", "On"], ["off", "Off"]] },
]);

/** The value a control starts at for {@link DEFAULT_STATE}. @param {string} name */
export function defaultChoice(name) {
  const value = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (DEFAULT_STATE))[name];
  return typeof value === "boolean" ? (value ? "on" : "off") : String(value);
}

/**
 * The state the choices ask for. Unknown or missing values fall back to the defaults.
 * @param {(name: string) => unknown} get a field's chosen value
 * @returns {PhonesState}
 */
export function readState(get) {
  const values = Object.fromEntries(
    CONTROLS.map(({ name, choices }) => {
      const value = get(name);
      return [name, choices.some(([choice]) => choice === value) ? String(value) : defaultChoice(name)];
    }),
  );
  return /** @type {PhonesState} */ (/** @type {unknown} */ ({ ...values, statusBar: values.statusBar === "on", active: values.active === "on" }));
}

/**
 * What the element is told of how the phone is held. Only the {@link FOLDABLE} minds the fold.
 * @param {PhonesState} state
 * @returns {{ orientation: "portrait" | "landscape", fold: number }}
 */
export function heldAs({ preset, orientation, folded }) {
  if (preset !== FOLDABLE) return { orientation, fold: 180 };
  const way = FOLDS[folded];
  return { orientation: /** @type {"portrait" | "landscape"} */ (way.orientation), fold: way.fold };
}

/** The element's `home-indicator` for a choice; `null` leaves it to the phone. @param {PhonesState["homeIndicator"]} choice */
export const homeIndicatorValue = (choice) => (choice === "preset" ? null : String(choice === "on"));

/**
 * The markup that draws the same phone: only what differs from the element's own defaults.
 * @param {PhonesState} state
 * @param {string} finish
 */
export function elementSnippet(state, finish) {
  const attributes = [`preset="${state.preset}"`, `finish="${finish}"`];
  const { orientation, fold } = heldAs(state);
  if (orientation !== "portrait") attributes.push(`orientation="${orientation}"`);
  if (fold !== 180) attributes.push(`fold="${fold}"`);
  if (!state.statusBar) attributes.push('status-bar="false"');
  const home = homeIndicatorValue(state.homeIndicator);
  if (home !== null) attributes.push(`home-indicator="${home}"`);
  if (!state.active) attributes.push('active="false"');
  const style = Object.entries(THEMES[state.theme].vars)
    .map(([name, value]) => `${name}: ${value}`)
    .join("; ");
  if (style !== "") attributes.push(`style="${style}"`);
  return `<phone-sim ${attributes.join(" ")}>…</phone-sim>`;
}

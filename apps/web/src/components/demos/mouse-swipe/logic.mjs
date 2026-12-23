// Pure helpers of the two demos (no DOM writes); tested by apps/web/scripts/demo-mouse-swipe.test.mjs.
import { DEFAULT_SWIPE_THRESHOLDS, DEVICE_PRESETS, DEVICE_PRESET_IDS } from "@n-uf/phone-sim";

/** The phones a narrow column has room for: every one but the foldable, which is wider than it is high. */
export const UPRIGHT_PRESET_IDS = DEVICE_PRESET_IDS.filter((id) => DEVICE_PRESETS[id].width < DEVICE_PRESETS[id].height);

/* ---- The mouse swipe demo ---- */

export const PAGE_TITLES = Object.freeze(["Today", "Compose", "Snippets"]);
export const PAGE_COUNT = PAGE_TITLES.length;

/** A mouse swipe shorter than this goes back: the frame's own rule, read from the library. */
export const MIN_COMMIT_PX = DEFAULT_SWIPE_THRESHOLDS.minCommitPx;

/**
 * The share of the page a swipe must cover to commit, where the main pointer is a mouse. The frame already cancels
 * drags under {@link MIN_COMMIT_PX}, so on a phone-wide page this makes every longer mouse swipe commit.
 */
export const MOUSE_COMMIT_FRACTION = 0.05;

/**
 * The pager's config. With a touch screen as the main pointer, fingers keep the paged swipe's own defaults.
 * @param {boolean} finePointer
 * @returns {{ commitFraction?: number }}
 */
export const pagerConfig = (finePointer) => (finePointer ? { commitFraction: MOUSE_COMMIT_FRACTION } : {});

/**
 * @param {number} page zero-based
 * @param {number} [count]
 */
export const clampPage = (page, count = PAGE_COUNT) => Math.min(count - 1, Math.max(0, Math.trunc(page) || 0));

/**
 * @param {number} page zero-based
 * @param {number} [count]
 */
export const pageLabel = (page, count = PAGE_COUNT) => `${clampPage(page, count) + 1} / ${count}`;

/** @typedef {"field" | "keep" | "scroller" | "code" | "button" | "plain"} PressKind */

/**
 * What a press went down on, as far as the demo's readout cares.
 * @param {{ closest(selector: string): unknown } | null} target
 * @param {{ codeKept: boolean }} options `codeKept`: inline code is added to the exclusions.
 * @returns {PressKind}
 */
export function pressKind(target, { codeKept }) {
  if (target === null) return "plain";
  if (target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return "field";
  if (target.closest("[data-swipe-keep]")) return "keep";
  if (target.closest("[data-demo-chips]")) return "scroller";
  if (target.closest(codeKept ? "pre, code" : "pre")) return "code";
  if (target.closest("[data-demo-tap]")) return "button";
  return "plain";
}

/**
 * The readout for a press that never became a swipe. What keeps the press is named before any selection: a field's
 * own selection can outlive a later press that leaves it alone.
 * @param {{ kind: PressKind, selected: number, moved: boolean, taps: number }} press
 */
export function describePress({ kind, selected, moved, taps }) {
  if (kind === "field") return "Native: the text field has the press";
  if (kind === "keep") return "Native: data-swipe-keep holds the press";
  if (kind === "scroller") return "Native: the chip strip keeps the press";
  if (kind === "button" && !moved) return `Native click: counter at ${taps}`;
  if (selected > 0) return `Native: ${selected} ${selected === 1 ? "character" : "characters"} selected`;
  if (kind === "code") return "Native: code keeps the press";
  if (moved) return "Native drag: held or slanted, no swipe";
  return "Native click";
}

/** @param {number} page zero-based: the page the swipe landed on */
export const describeCommit = (page) => `Swipe committed: page ${pageLabel(page)}`;

/** @param {string} reason a mouse swipe's cancel reason */
export function describeCancel(reason) {
  if (reason === "short-drag") return `Swipe cancelled: under ${MIN_COMMIT_PX} px`;
  if (reason === "escape") return "Swipe cancelled: Escape";
  return `Swipe cancelled: ${reason.replace(/-/g, " ")}`;
}

/**
 * The readout for a swipe the frame let through but the pager did not turn into a page.
 * @param {number} page zero-based: the current page
 * @param {-1 | 1} direction the sign of the travel; negative heads to the next page
 */
export function describeUnmoved(page, direction) {
  const atEnd = direction < 0 ? page >= PAGE_COUNT - 1 : page <= 0;
  return atEnd ? "Swipe: no page that way" : "Swipe: the page was still settling";
}

/* ---- The preset playground ---- */

export const PRESET_IDS = DEVICE_PRESET_IDS;

export const THEME_VAR_NAMES = Object.freeze(["--phone-sim-bg", "--phone-sim-ink", "--phone-sim-border-color", "--phone-sim-cutout-bg"]);

/** Theme presets: values for {@link THEME_VAR_NAMES}; `default` sets none. */
export const THEMES = Object.freeze({
  default: Object.freeze({ label: "Default", vars: Object.freeze({}) }),
  graphite: Object.freeze({
    label: "Graphite",
    vars: Object.freeze({ "--phone-sim-bg": "#1c1e24", "--phone-sim-ink": "#f1f2f6", "--phone-sim-border-color": "#555a68", "--phone-sim-cutout-bg": "#000000" }),
  }),
  sand: Object.freeze({
    label: "Sand",
    vars: Object.freeze({ "--phone-sim-bg": "#f6efe2", "--phone-sim-ink": "#3b3022", "--phone-sim-border-color": "#bca97f", "--phone-sim-cutout-bg": "#17130d" }),
  }),
  ocean: Object.freeze({
    label: "Ocean",
    vars: Object.freeze({ "--phone-sim-bg": "#0f2a3f", "--phone-sim-ink": "#e3f2ff", "--phone-sim-border-color": "#4a7fa6", "--phone-sim-cutout-bg": "#02080d" }),
  }),
});

/**
 * @typedef {object} PlaygroundState
 * @property {string} preset
 * @property {"portrait" | "landscape"} orientation
 * @property {"auto" | "light" | "dark"} surface
 * @property {"contain" | "scale" | "none"} fit
 * @property {boolean} statusBar
 * @property {"preset" | "on" | "off"} homeIndicator
 * @property {keyof typeof THEMES} theme
 * @property {boolean} active
 */

/** @type {Readonly<PlaygroundState>} */
export const DEFAULT_PLAYGROUND_STATE = Object.freeze({
  preset: "iphone",
  orientation: "portrait",
  surface: "auto",
  fit: "contain",
  statusBar: true,
  homeIndicator: "preset",
  theme: "default",
  active: true,
});

/** The playground's controls: field name, legend and `[value, label]` choices. */
export const CONTROLS = Object.freeze([
  { name: "preset", legend: "Preset", choices: PRESET_IDS.map((id) => [id, id]) },
  { name: "orientation", legend: "Orientation", choices: [["portrait", "Portrait"], ["landscape", "Landscape"]] },
  { name: "surface", legend: "Surface", choices: [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]] },
  { name: "fit", legend: "Fit", choices: [["contain", "contain"], ["scale", "scale"], ["none", "none"]] },
  { name: "statusBar", legend: "Status bar", choices: [["on", "On"], ["off", "Off"]] },
  { name: "homeIndicator", legend: "Home indicator", choices: [["preset", "Preset"], ["on", "On"], ["off", "Off"]] },
  { name: "theme", legend: "Theme", choices: Object.entries(THEMES).map(([id, theme]) => [id, theme.label]) },
  { name: "active", legend: "Frame (active)", choices: [["on", "On"], ["off", "Off"]] },
]);

/**
 * The value a control starts at for {@link DEFAULT_PLAYGROUND_STATE}.
 * @param {string} name
 */
export function defaultChoice(name) {
  const value = /** @type {Record<string, unknown>} */ (DEFAULT_PLAYGROUND_STATE)[name];
  return typeof value === "boolean" ? (value ? "on" : "off") : String(value);
}

/**
 * The state the controls ask for. Unknown or missing values fall back to the defaults.
 * @param {(name: string) => unknown} get a field's chosen value
 * @returns {PlaygroundState}
 */
export function readPlaygroundState(get) {
  const values = Object.fromEntries(
    CONTROLS.map(({ name, choices }) => {
      const value = get(name);
      return [name, choices.some(([choice]) => choice === value) ? String(value) : defaultChoice(name)];
    }),
  );
  return /** @type {PlaygroundState} */ (/** @type {unknown} */ ({ ...values, statusBar: values.statusBar === "on", active: values.active === "on" }));
}

/**
 * The element's `homeIndicator` for a choice; `undefined` leaves it to the preset.
 * @param {PlaygroundState["homeIndicator"]} choice
 */
export const homeIndicatorValue = (choice) => (choice === "on" ? true : choice === "off" ? false : undefined);

/**
 * The markup that draws the same frame: only what differs from the defaults.
 * @param {PlaygroundState} state
 */
export function elementSnippet(state) {
  const attributes = [`preset="${state.preset}"`];
  if (state.orientation !== "portrait") attributes.push(`orientation="${state.orientation}"`);
  if (state.surface !== "auto") attributes.push(`surface="${state.surface}"`);
  if (state.fit !== "contain") attributes.push(`fit="${state.fit}"`);
  if (!state.statusBar) attributes.push('status-bar="false"');
  if (state.homeIndicator !== "preset") attributes.push(`home-indicator="${state.homeIndicator === "on"}"`);
  if (!state.active) attributes.push('active="false"');
  const style = Object.entries(THEMES[state.theme].vars)
    .map(([name, value]) => `${name}: ${value}`)
    .join("; ");
  if (style !== "") attributes.push(`style="${style}"`);
  return `<phone-sim ${attributes.join(" ")}>…</phone-sim>`;
}

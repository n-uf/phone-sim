// Two small models on a line of light, with a bead under the one in use.
import { html, type Control } from "./dom.js";
import { radios, type Choice, type ChoiceOptions } from "./radios.js";

export interface SwitchItem extends Choice {
  /** `"light"` and `"3d"` have a model here: an outline, and a body with depth. Any other brings an `element`. */
  readonly id: string;
}

export interface ModelSwitchOptions extends ChoiceOptions<SwitchItem> {
  readonly items: readonly [SwitchItem, SwitchItem];
}

/** Two views to choose from, each a small model over its word. A radio group. */
export function modelSwitch(host: HTMLElement, options: ModelSwitchOptions): Control<ModelSwitchOptions> {
  return radios<SwitchItem, ModelSwitchOptions>(host, "switch", options, [
    html(`<svg viewBox="0 0 156 20" aria-hidden="true"><path d="M6 5A521 521 0 0 0 150 5"/><path data-phone-sim-part="notches" d="M39.5 5v6M116.5 5v6"/></svg>`),
    html(`<i data-phone-sim-part="bead" aria-hidden="true"></i>`),
  ], ({ id, element }) => (element ? ["", 0, ""] : id === "light" ? ["outline", 1, ""] : ["deep", 3, "--_x:8;--_y:-44"]));
}

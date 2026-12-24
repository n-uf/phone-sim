// The ways to hold a phone as small models, each turned and folded by its own numbers: a posture of the page's own is drawn
// like the built-in ones.
import { cos, type Control } from "./dom.js";
import type { Posture } from "./postures.js";
import { radios, type Choice, type ChoiceOptions, type Look } from "./radios.js";

/** A posture as {@link posturesFor} gives it, with its word. One of the page's own needs no more than this. */
export interface PostureItem<Id extends string = string> extends Choice<Id>, Pick<Posture, "fold" | "orientation" | "pose"> {
  readonly exploded?: boolean;
}

export type PosturePickerOptions<Id extends string = string> = ChoiceOptions<PostureItem<Id>>;

/** Half a small foldable's width, in its own font size. */
const HALF = 1.56;

/**
 * How a foldable's halves are turned at `fold` degrees, and how far its middle then is from the hinge, in half its width,
 * as the 3D body has them: upright both turn alike, on its side the lower half lies in front, and folded far with the left
 * half above it stands on its two free edges.
 */
export function bend(fold: number, orientation: string): readonly [left: number, right: number, shift: number] {
  const shut = Math.max(0, (99 - fold) / 99);
  const bias = orientation === "portrait" ? shut * shut * (3 - 2 * shut) : orientation === "landscape" ? 0.62 + 0.38 * shut : fold < 90 ? 180 / (180 - fold) : -0.62;
  const left = ((180 - fold) * (1 + bias)) / 2;
  const right = left - 180 + fold;
  // The right half never leaves its side; the left one may come over to it.
  return [left, right, (Math.max(cos(left), 0) - cos(right)) / 2];
}
const halves = (fold: number, orientation: string, to: string): string => {
  const [left, right, shift] = bend(fold, orientation);
  return `--_l${to}:${left}deg;--_r${to}:${right}deg;--_s${to}:${shift * HALF}em;`;
};

// The rest is the stylesheet's: under the pointer a slab turns to its other side, and a foldable moves its hinge.
function look({ fold, orientation, pose, exploded }: PostureItem, items: readonly PostureItem[]): Look {
  const { yaw, pitch } = pose === "front" ? { yaw: 0, pitch: 0 } : pose;
  const base = `--_x:${pitch};--_y:${yaw};--_z:${orientation === "portrait" ? 0 : orientation === "landscape" ? -90 : 90}deg;`;
  if (items.some((item) => item.fold < 180)) return ["halves", 2, base + halves(fold, orientation, "") + halves(fold > 90 ? fold - 34 : fold + 30, orientation, "2")];
  return exploded ? ["sheets", 3, base] : ["slab", 1, base];
}

/** Each way to hold the phone as a small model over its word; the one in use has its screen lit. A radio group. */
export function posturePicker<Id extends string>(host: HTMLElement, options: PosturePickerOptions<Id>): Control<PosturePickerOptions> {
  return radios(host, "postures", options as unknown as PosturePickerOptions, [], look);
}

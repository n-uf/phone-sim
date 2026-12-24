// Where the frame and an entry that draws it another way (`./3d`) meet, by the frame's root element. The root's
// attributes, custom properties and `phone-sim-change` say what a page may know; this holds what does not fit in them:
// the options as objects, and the function that maps the mouse onto the glass. A module both import, not a global.
// Internal: import it by relative path.
import type { PhoneGeometry } from "../core/geometry.js";
import type { DevicePreset } from "../core/types.js";
import type { ToLocal } from "../dom/attach.js";
import type { PhoneSimOptions } from "./view.js";

/** What the frame draws now. `geometry` is `null` while it is inactive. */
export interface FrameState {
  readonly options: PhoneSimOptions;
  /** The preset `options.preset` names, as the whole object: its `body` and `body3d` are here for every phone. */
  readonly preset: DevicePreset;
  readonly geometry: PhoneGeometry | null;
}

/** What an entry that draws the frame says of itself. */
export interface FrameLink {
  readonly weight: "light" | "3d";
  /** How one looks at the phone, as given to `phone-sim-change`. */
  readonly pose?: unknown;
  /** Maps a window point onto the glass; the frame's own mouse swipe reads it at each press. */
  readonly toLocal?: ToLocal;
}

interface Entry {
  state: FrameState | null;
  link: FrameLink | null;
  /** The frame's controller: brings the root in step with the link and tells the page. */
  announce: (() => void) | null;
}

const entries = new WeakMap<Element, Entry>();

export function entryOf(root: Element): Entry {
  let entry = entries.get(root);
  if (entry === undefined) entries.set(root, (entry = { state: null, link: null, announce: null }));
  return entry;
}

/** What the frame at `root` draws now, or `null` when no frame runs there. Changes are told by `phone-sim-change`. */
export const frameStateOf = (root: Element): FrameState | null => entries.get(root)?.state ?? null;

/** How a window point is mapped onto the glass of the frame at `root` now; `undefined` without a frame drawn that way. */
export const glassOf = (root: Element): ToLocal | undefined => entries.get(root)?.link?.toLocal;

/**
 * Links an entry to the frame at `root`, or changes what it said before; `null` lets go. The frame sets
 * `data-phone-sim-weight` and fires `phone-sim-change` if the weight or the pose is a new one, so call it with a pose at
 * rest, not in every frame of a movement.
 */
export function linkFrame(root: Element, link: FrameLink | null): void {
  const entry = entryOf(root);
  entry.link = link;
  entry.announce?.();
}

// The ways to hold a phone, as plain data. Pure; no DOM. The angles are those of `./3d`, which this entry never imports;
// a test holds the two against each other.
import type { DevicePreset, DevicePresetId } from "../core/types.js";

export type PostureId = "front" | "angle" | "landscape" | "layers" | "open" | "upright" | "half" | "laptop" | "standing" | "closed";

/** A way to hold a phone: `fold` and `orientation` for the frame, `pose` and `exploded` for the 3D body. */
export interface Posture {
  readonly id: PostureId;
  /** `180` on a phone that doesn't fold. */
  readonly fold: number;
  readonly orientation: "portrait" | "landscape" | "landscape-secondary";
  /** `"front"` faces the viewer; anything else is an angle in degrees. */
  readonly pose: "front" | { readonly yaw: number; readonly pitch: number };
  /** The page, the frame's chrome and the glass taken apart. */
  readonly exploded: boolean;
  /** The light frame can't show it. */
  readonly needs3d: boolean;
  /** It can't be shown in the weight that was asked about: {@link needs3d}, in the light frame. */
  readonly disabled: boolean;
  /** What comes closest: on this phone when it is `disabled`, else on the other kind of phone. Always one that can be shown. */
  readonly nearest: PostureId;
}

/** How a phone is held besides its fold, for {@link postureAt}. */
export interface HeldPhone {
  /** Default `"portrait"`. */
  readonly orientation?: string;
  /** Default `"3d"`. */
  readonly weight?: "light" | "3d";
}

type Row = readonly [id: PostureId, fold: number, orientation: Posture["orientation"], yaw: number, pitch: number, other: PostureId, flat?: PostureId];

/**
 * Straight on, for every phone; three for a slab; and those of a foldable. The last two of a row: what comes closest on the
 * other kind of phone, and in the light frame where that can't show it.
 */
const ROWS: readonly Row[] = [
  ["front", 180, "portrait", 0, 0, "front"],
  ["angle", 180, "portrait", -32, 6, "open", "front"],
  ["landscape", 180, "landscape", 16, 9, "upright"],
  ["layers", 180, "portrait", -40, 15, "half", "front"],
  ["open", 180, "portrait", -14, 7, "angle", "front"],
  ["upright", 180, "landscape", -16, 6, "landscape"],
  ["half", 122, "portrait", -9, 7, "angle"],
  ["laptop", 104, "landscape", 20, -9, "landscape", "upright"],
  ["standing", 56, "landscape-secondary", 27, -7, "landscape", "upright"],
  ["closed", 0, "portrait", -26, 6, "angle"],
];

type Preset = DevicePresetId | DevicePreset | (string & {});
/** The built-in phones with a cover, by id: all the presets for that one fact would weigh more than this whole file. A test holds the list. */
const FOLDABLES: readonly string[] = ["iphone-duo"];
const folds = (preset: Preset): boolean => (typeof preset === "string" ? FOLDABLES.includes(preset) : preset.body?.cover !== undefined);

/** What the light frame shows for a posture. */
const flatOf = (id: PostureId): PostureId => ROWS.find((row) => row[0] === id)?.[6] ?? id;

/** The ways to hold the phone `preset` in one weight, each of them always in its place: what needs the 3D body is `disabled` in `"light"`. */
export function posturesFor(preset: Preset, weight: "light" | "3d"): Posture[] {
  const light = weight === "light";
  return (folds(preset) ? [ROWS[0], ...ROWS.slice(4)] : ROWS.slice(0, 4)).map(([id, fold, orientation, yaw, pitch, other, flat]) => ({
    id, fold, orientation,
    pose: id === "front" ? id : { yaw, pitch },
    exploded: id === "layers",
    needs3d: !!flat,
    disabled: light && !!flat,
    nearest: light ? flat ?? flatOf(other) : other,
  }));
}

/** The posture a phone is in once its fold was let go at `fold` degrees, one that its weight can show. */
export function postureAt(preset: Preset, fold: number, { orientation = "portrait", weight = "3d" }: HeldPhone = {}): PostureId {
  const lies = orientation.startsWith("landscape");
  const id: PostureId = !folds(preset)
    ? lies ? "landscape" : "angle"
    : fold > 172 ? (lies ? "upright" : "open")
    : fold < 8 ? "closed"
    : !lies ? "half"
    : fold < 90 && orientation.endsWith("secondary") ? "standing" : "laptop";
  return weight === "light" ? flatOf(id) : id;
}

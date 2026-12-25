import type { PhoneFinish, PhoneFinishId } from "./types.js";

/** A finish's id is its label in small letters. */
const finish = (label: Capitalize<PhoneFinishId>, metal: string, back: string): PhoneFinish & { readonly id: PhoneFinishId } =>
  Object.freeze({ id: label.toLowerCase() as PhoneFinishId, label, metal, back });

/** The built-in finishes, in catalogue order: all a colour picker needs. */
export const PHONE_FINISHES: ReadonlyArray<PhoneFinish & { readonly id: PhoneFinishId }> = Object.freeze([
  finish("Burgundy", "#7c3b49", "#4d232c"),
  finish("Glacier", "#a9b9d6", "#9dadca"),
  finish("Silver", "#d9d9d8", "#d4d4d2"),
  finish("Black", "#3a3a3d", "#222224"),
  finish("Orange", "#e8722c", "#e07a3c"),
  finish("Navy", "#3a4568", "#2e3754"),
  finish("Sage", "#a4b38c", "#a3b28f"),
  finish("Lavender", "#c9b6dc", "#cbbade"),
]);

/** A string, not only what the pattern reads as one: `["#fff"]` from a page's JSON is no colour. */
const isHex = (colour: unknown): boolean => typeof colour === "string" && /^#(?:[\da-f]{3}){1,2}$/i.test(colour);

/**
 * The finish `finish` names, or `finish` itself. `null` (the thin outline) for none, an unknown id, or an object whose
 * `metal` or `back` is not an sRGB hex colour.
 */
export function resolvePhoneFinish(finish: PhoneFinishId | PhoneFinish | string | undefined | null): PhoneFinish | null {
  if (finish == null) return null;
  if (typeof finish !== "object") return PHONE_FINISHES.find((known) => known.id === finish) ?? null;
  return typeof finish.id === "string" && isHex(finish.metal) && isHex(finish.back) ? finish : null;
}

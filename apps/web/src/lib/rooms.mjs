// The site in the colour of each finish: the nine steps of ./colour.mjs for every hue, as one block of CSS per finish.
// `data-colour` on <html> picks one; without it the site is burgundy (src/styles/tokens.css). The base layout writes this
// into every page, so a finish picked on the phone colours the docs too.
import { PHONE_FINISHES } from "@n-uf/phone-sim";
import { hex, room } from "./colour.mjs";

/** The hue of the room each finish stands in, and how strong it is. */
export const ROOMS = {
  burgundy: { hue: 12, chroma: 1 },
  glacier: { hue: 262, chroma: 1.12 },
  silver: { hue: 205, chroma: 0.55 },
  black: { hue: 285, chroma: 0 },
  orange: { hue: 25, chroma: 1.1 },
  navy: { hue: 274, chroma: 1.25 },
  sage: { hue: 158, chroma: 0.75 },
  lavender: { hue: 302, chroma: 1.2 },
};
export const DEFAULT_FINISH = "burgundy";

/** What a comment in code has, on white and on the dark ground: a quieter step of the same hue. @param {{ hue: number, chroma: number }} colour */
export const commentColours = ({ hue, chroma }) => ({ "comment-light": hex(0.54, 0.075 * chroma, hue), "comment-dark": hex(0.68, 0.075 * chroma, hue) });

/**
 * CSS filters that give a grey picture the hue: what a phone's shadow on white is tinted with. Sepia is a hue of some 60
 * degrees, from which it is turned to the room's.
 * @param {{ hue: number, chroma: number }} colour
 */
const shadeOf = ({ hue, chroma }) => `sepia(1) saturate(${Number((3.4 * chroma).toFixed(2))}) hue-rotate(${hue - 60}deg)`;

/** Every custom property of one finish. @param {string} id */
export function roomOf(id) {
  const finish = PHONE_FINISHES.find((known) => known.id === id);
  if (finish === undefined || !(id in ROOMS)) throw new Error(`no room for the finish ${id}`);
  const colour = ROOMS[/** @type {keyof typeof ROOMS} */ (id)];
  return { ...room(colour), ...commentColours(colour), metal: finish.metal, shade: shadeOf(colour) };
}

/** The stylesheet for every finish but the default one, which tokens.css holds. */
export const roomsCss = () =>
  Object.keys(ROOMS)
    .filter((id) => id !== DEFAULT_FINISH)
    .map((id) => `:root[data-colour="${id}"]{${Object.entries(roomOf(id)).map(([name, value]) => `--${name}:${value}`).join(";")}}`)
    .join("");

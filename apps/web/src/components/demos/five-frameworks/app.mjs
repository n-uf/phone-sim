// The app that every framework runs in the phone, so that the five compare like for like: a name, a number that goes up, and
// a word on who counts.

export const ACTION = "Add one";

/** @type {Readonly<Record<import("./renderers.mjs").RendererId, { name: string, line: string }>>} */
export const APPS = Object.freeze({
  html: { name: "HTML", line: "counted by a few lines of script" },
  react: { name: "React", line: "counted in React state" },
  vue: { name: "Vue", line: "counted in a Vue ref" },
  svelte: { name: "Svelte", line: "counted in a Svelte rune" },
  astro: { name: "Astro", line: "bytes of script: the server drew it" },
});

/** The disc behind the number grows with it, up to a size. @param {number} count */
export const disc = (count) => `--n: ${Math.min(count, 9)}`;

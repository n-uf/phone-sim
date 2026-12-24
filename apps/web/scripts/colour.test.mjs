// The site's colours: tokens.css holds what src/lib/colour.mjs computes, and every text colour can be read on every
// ground it stands on (WCAG AA, 4.5 to 1), in both themes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PHONE_FINISHES } from "@n-uf/phone-sim";
import { CODE_THEMES } from "../src/lib/code-theme.mjs";
import { contrast, hex, room } from "../src/lib/colour.mjs";
import { DEFAULT_FINISH, roomOf, ROOMS, roomsCss } from "../src/lib/rooms.mjs";

const css = readFileSync(new URL("../src/styles/tokens.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const blocks = [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)].map(([, selector, body]) => ({
  selector: selector.trim(),
  vars: Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()])),
}));
const roots = Object.assign({}, ...blocks.filter(({ selector }) => selector === ":root").map(({ vars }) => vars));
const dark = blocks.find(({ selector }) => selector === ':root[data-theme="dark"]').vars;

/** A token's value as #rrggbb, through any `var()`. */
const resolve = (vars, name) => {
  const value = vars[name];
  const inner = value.match(/^var\((--[\w-]+)\)$/);
  return inner ? resolve(vars, inner[1]) : value;
};

/** The custom properties of a finish, by name. */
const varsOf = (id) => Object.fromEntries(Object.entries(roomOf(id)).map(([name, value]) => [`--${name}`, value]));

test("tokens.css holds the room of the site's own finish, and the pages carry one for every other", () => {
  for (const [name, value] of Object.entries(varsOf(DEFAULT_FINISH))) assert.equal(roots[name], value, name);
  assert.deepEqual(Object.keys(ROOMS), PHONE_FINISHES.map(({ id }) => id));
  assert.deepEqual([...roomsCss().matchAll(/data-colour="([^"]+)"/g)].map((m) => m[1]), Object.keys(ROOMS).filter((id) => id !== DEFAULT_FINISH));
});

test("the system's dark and the toggle's dark are the same", () => {
  const system = blocks.find(({ selector }) => selector.endsWith(':root:not([data-theme="light"])')).vars;
  assert.deepEqual(system, dark);
});

test("text and code reach 4.5 to 1 on their ground, light and dark, in every finish", () => {
  for (const id of Object.keys(ROOMS)) {
    const own = { ...roots, ...varsOf(id) };
    for (const [theme, vars] of [["light", own], ["dark", { ...own, ...dark }]]) {
      const reads = (text, ground, what) => {
        const ratio = contrast(text, ground);
        assert.ok(ratio >= 4.5, `${id}, ${theme}: ${what} is ${ratio.toFixed(2)}`);
      };
      const grounds = { page: resolve(vars, "--site-bg"), screen: resolve(vars, "--site-elev"), surface: resolve(vars, "--site-surface") };
      // the dark pages start darker at the top, and the wall behind the phone is brightest in its middle
      if (theme === "dark") Object.assign(grounds, { sky: own["--deep"], stage: own["--lit"] });
      for (const [ground, colour] of Object.entries(grounds)) {
        for (const text of ["--site-ink", "--site-copy", "--site-muted", "--site-accent-ink"]) reads(resolve(vars, text), colour, `${text} on ${ground}`);
      }
      reads(resolve(vars, "--site-on-accent"), resolve(vars, "--site-accent"), "text on the accent");
      reads(resolve(vars, "--site-accent"), grounds.page, "the accent on the page");
      for (const { settings } of CODE_THEMES[theme].settings) reads(resolve({ ...vars, code: settings.foreground }, "code"), grounds.page, `code in ${settings.foreground}`);
    }
  }
});

test("a colour is cut off where sRGB ends, and no chroma gives a neutral room", () => {
  assert.equal(hex(1, 0, 0), "#ffffff");
  assert.equal(hex(0, 0, 0), "#000000");
  assert.equal(room({ hue: 285, chroma: 0 }).deep, "#000000");
  assert.equal(contrast("#ffffff", "#000000"), 21);
});

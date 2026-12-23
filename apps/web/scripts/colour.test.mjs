// The site's colours: tokens.css holds what src/lib/colour.mjs computes, and every text colour can be read on every
// ground it stands on (WCAG AA, 4.5 to 1), in both themes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CODE_COMMENT } from "../src/lib/code-theme.mjs";
import { contrast, hex, room, SITE_COLOUR } from "../src/lib/colour.mjs";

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

test("tokens.css holds the nine steps of the site's hue", () => {
  for (const [name, value] of Object.entries(SITE_COLOUR)) assert.equal(roots[`--${name}`], value, name);
});

test("the system's dark and the toggle's dark are the same", () => {
  const system = blocks.find(({ selector }) => selector.endsWith(':root:not([data-theme="light"])')).vars;
  assert.deepEqual(system, dark);
});

test("text reaches 4.5 to 1 on its ground, light and dark", () => {
  for (const [theme, vars] of [["light", roots], ["dark", { ...roots, ...dark }]]) {
    const grounds = { page: resolve(vars, "--site-bg"), screen: resolve(vars, "--site-elev"), surface: resolve(vars, "--site-surface") };
    // the dark pages start darker at the top, and a demo's stage is brightest in its middle
    if (theme === "dark") Object.assign(grounds, { sky: roots["--deep"], stage: roots["--lit"] });
    for (const [ground, colour] of Object.entries(grounds)) {
      for (const text of ["--site-ink", "--site-copy", "--site-muted", "--site-accent-ink"]) {
        const ratio = contrast(resolve(vars, text), colour);
        assert.ok(ratio >= 4.5, `${theme}: ${text} on ${ground} is ${ratio.toFixed(2)}`);
      }
    }
    for (const [text, ground] of [[resolve(vars, "--site-on-accent"), resolve(vars, "--site-accent")], [resolve(vars, "--site-accent"), grounds.page], [CODE_COMMENT[theme], grounds.page]]) {
      assert.ok(contrast(text, ground) >= 4.5, `${theme}: ${text} on ${ground} is ${contrast(text, ground).toFixed(2)}`);
    }
  }
});

test("a colour is cut off where sRGB ends, and no chroma gives a neutral room", () => {
  assert.equal(hex(1, 0, 0), "#ffffff");
  assert.equal(hex(0, 0, 0), "#000000");
  assert.equal(room({ hue: 285, chroma: 0 }).deep, "#000000");
  assert.equal(contrast("#ffffff", "#000000"), 21);
});

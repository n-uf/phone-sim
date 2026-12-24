// What a page pays for each part of the library, measured when the site is built, so no page ever states a size by hand.
// Measured is what one gets from npm: the release that package.json names as `phone-sim-released`, not the library of this
// repository, which may be ahead of it. After a release, raise it there. Each entry is bundled and minified as an app's
// build does it, its stylesheet is added, and both are gzipped: the same sums as the package's own check
// (packages/phone-sim/scripts/check-dist.mjs).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";

const dist = dirname(fileURLToPath(import.meta.resolve("phone-sim-released")));

/** @type {Record<string, { entry: string, sheet?: string }>} */
const PARTS = {
  frame: { entry: "react.js", sheet: "styles.css" },
  "3d": { entry: "3d.js", sheet: "3d.css" },
  touch: { entry: "touch.js" },
};

const zipped = (/** @type {string} */ text) => gzipSync(text, { level: 9 }).length;

/** Bytes per part, gzipped. @returns {Promise<Record<string, number>>} */
export async function measureSizes() {
  /** @type {Record<string, number>} */
  const sizes = {};
  for (const [part, { entry, sheet }] of Object.entries(PARTS)) {
    const result = await build({
      root: dist,
      configFile: false,
      logLevel: "error",
      build: { write: false, minify: true, target: "es2022", rolldownOptions: { input: join(dist, entry), external: /^react(\/|$)/, preserveEntrySignatures: "strict" } },
    });
    const { output } = /** @type {import("vite").Rolldown.RolldownOutput} */ (result);
    if (output.length !== 1) throw new Error(`${entry} was not bundled into one file`);
    sizes[part] = zipped(output[0].code) + (sheet === undefined ? 0 : zipped(readFileSync(join(dist, sheet), "utf8")));
  }
  return sizes;
}

/** Bytes as the page says them. */
export const kilobytes = (/** @type {number} */ bytes, digits = 1) => `${(bytes / 1000).toFixed(digits)} KB`;

const ID = "virtual:library-sizes";

/** `import { sizes } from "virtual:library-sizes"`: measured once, when a page first asks. @returns {import("vite").Plugin} */
export function librarySizes() {
  /** @type {Promise<Record<string, number>> | undefined} */
  let measured;
  return {
    name: "library-sizes",
    resolveId: (id) => (id === ID ? `\0${ID}` : undefined),
    async load(id) {
      if (id !== `\0${ID}`) return undefined;
      return `export const sizes = ${JSON.stringify(await (measured ??= measureSizes()))};`;
    },
  };
}

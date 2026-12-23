// Builds dist/ one file per source file, so no declaration is shared between entries:
//   1. tsc: the core, the DOM layer, the motion bridge, the custom element, React and Vue (JS and .d.ts).
//   2. @sveltejs/package: the Svelte component and action (dist/svelte, TypeScript stripped).
//   3. The Astro components and their hand-written types, copied as they are, and styles.css without its comments and
//      needless spaces: a site may deliver it as it is.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const bin = (name) => join(root, "node_modules", ".bin", name);
const run = (command, args) => execFileSync(command, args, { cwd: root, stdio: "inherit" });

rmSync(dist, { recursive: true, force: true });

run(bin("tsc"), ["-p", "tsconfig.build.json"]);
run(bin("svelte-package"), ["-i", "src/svelte", "-o", "dist/svelte", "--tsconfig", "tsconfig.svelte.json"]);

mkdirSync(join(dist, "astro"), { recursive: true });
for (const file of readdirSync(join(root, "src/astro"))) {
  if (file.endsWith(".astro") || file.endsWith(".d.ts")) cpSync(join(root, "src/astro", file), join(dist, "astro", file));
}

/** CSS on one line. Spaces stay where they mean something: between selectors and words, and around `+` and `-`. */
const squeezeCss = (css) =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .replace(/ ?([{};,>]) ?/g, "$1")
    .replace(/([(:]) | (?=\))/g, "$1")
    .replace(/;}/g, "}")
    .trim();
writeFileSync(join(dist, "styles.css"), `${squeezeCss(readFileSync(join(root, "src/styles.css"), "utf8"))}\n`);

for (const required of ["index.js", "svelte/index.js", "svelte/PhoneSim.svelte", "astro/PhoneSim.astro", "styles.css"]) {
  if (!existsSync(join(dist, required))) throw new Error(`build: dist/${required} is missing`);
}
console.log("build: dist/ ready");

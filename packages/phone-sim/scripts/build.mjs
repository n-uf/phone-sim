// Builds dist/ one file per source file, so no declaration is shared between entries:
//   1. tsc: the core, the DOM layer, the motion bridge, the custom element, React and Vue (JS and .d.ts).
//   2. @sveltejs/package: the Svelte component and action (dist/svelte, TypeScript stripped).
//   3. The Astro components and their hand-written types, copied as they are, and the stylesheets without their comments
//      and needless spaces: a site may deliver them as they are.
//   4. The 3D entry's shaders without their comments and spaces, which no JavaScript minifier may touch.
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
    .replace(/ ~ /g, "~")
    .replace(/="([a-z][a-z-]*)"\]/g, "=$1]")
    .replace(/(?<![\w.])0\.(?=\d)/g, ".")
    .trim();
for (const [from, to] of [["styles.css", "styles.css"], ["3d/3d.css", "3d.css"], ["controls/controls.css", "controls.css"], ["keyboard/keyboard.css", "keyboard.css"]]) writeFileSync(join(dist, to), `${squeezeCss(readFileSync(join(root, "src", from), "utf8"))}\n`);

/** GLSL without comments and needless spaces; `#version` keeps its line. */
const squeezeGlsl = (glsl) =>
  glsl
    .replace(/\/\/.*$/gm, "")
    .split("\n")
    .map((line) => (line.startsWith("#") ? `${line.trim()}\n` : `${line.trim()} `))
    .join("")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?([-+*/=<>!&|?:;,(){}[\]]) ?/g, "$1")
    .replace(/(\.\d*[1-9])0+\b/g, "$1")
    .trim();
const shaders = join(dist, "3d/shader.js");
writeFileSync(shaders, readFileSync(shaders, "utf8").replace(/`[^`]*`/g, (text) => (text.startsWith("`#version") ? `\`${squeezeGlsl(text.slice(1, -1))}\`` : text)));

for (const required of ["index.js", "3d.js", "3d.css", "controls.js", "controls.css", "svelte/index.js", "svelte/PhoneSim.svelte", "astro/PhoneSim.astro", "styles.css"]) {
  if (!existsSync(join(dist, required))) throw new Error(`build: dist/${required} is missing`);
}
console.log("build: dist/ ready");

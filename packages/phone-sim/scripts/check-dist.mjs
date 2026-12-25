#!/usr/bin/env node
// Checks the built package as consumers get it:
//   1. every export resolves to a file, `"svelte"` only under ./svelte, no .vue files, zero dependencies, peers optional;
//   2. the core entry (and everything it imports) has no DOM types and no host globals;
//   3. no entry reaches another framework's (or motion's) types or code: each sees only its own optional peer;
//   4. no touch events outside ./touch, which no other entry imports, "use client" on the React entry, no private names or work-item codes;
//   5. the entries Node can load import cleanly without a DOM;
//   6. isolated `tsc --noEmit --skipLibCheck false` fixtures (core without the DOM library, vanilla, touch, 3D, the
//      controls, the bridge, the keyboard, the defining entry alone, all of these together, motion, React, Vue, Svelte, Astro), each installed with copies of only its own peer and that peer's own `dependencies` (no
//      links into the workspace, so nothing next to them in the store can be found), plus a red control: a React type
//      leaked into vue.d.ts must fail the Vue fixture;
//   7. vue.d.ts types the component as a one-argument `DefineComponent<…>`, which every Vue from 3.3 accepts (the
//      expanded form a newer Vue's compiler writes has more type arguments than older Vues declare);
//   8. each part a page can take on its own stays within its weight, minified and gzipped (the table in section 8);
//   9. the 3D entry meets the frame only in `internal/registry`, takes the measure of a throw from `internal/pace`,
//      nothing else reaches it, and its arithmetic has no DOM types and no host globals;
//  10. the controls reach no other entry, share only `internal/pace` with ./3d, and each piece comes without the others'
//      script;
//  11. the bridge and the keyboard reach no other entry.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { scanText } from "../../../scripts/public-words.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
let failures = 0;
const fail = (message) => {
  failures += 1;
  console.error(`FAIL ${message}`);
};
const ok = (message) => console.log(`ok   ${message}`);

const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const files = walk(dist);
const read = (file) => readFileSync(file, "utf8");
const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\/|(^|[^:])\/\/.*$/gm, "$1");

// 1. Manifest and exports.
{
  const expected = [".", "./dom", "./touch", "./motion", "./3d", "./controls", "./bridge", "./keyboard", "./element", "./element/register", "./react", "./vue", "./svelte", "./astro", "./astro/motion", "./styles.css", "./3d.css", "./controls.css", "./keyboard.css", "./package.json"];
  const keys = Object.keys(pkg.exports);
  if (JSON.stringify(keys) !== JSON.stringify(expected)) fail(`exports are ${keys.join(" ")}`);
  for (const [key, target] of Object.entries(pkg.exports)) {
    const targets = typeof target === "string" ? { default: target } : target;
    for (const [condition, path] of Object.entries(targets)) {
      if (!existsSync(join(root, path))) fail(`exports["${key}"].${condition} → ${path} is missing`);
      if (condition === "svelte" && key !== "./svelte") fail(`"svelte" condition on ${key}`);
    }
    if (key !== "./package.json" && !key.endsWith(".css") && targets.types === undefined) fail(`exports["${key}"] has no types`);
  }
  if (pkg.exports["."].svelte !== undefined) fail('root "svelte" condition');
  if (Object.keys(pkg.dependencies ?? {}).length !== 0) fail("runtime dependencies");
  for (const peer of Object.keys(pkg.peerDependencies)) if (pkg.peerDependenciesMeta?.[peer]?.optional !== true) fail(`peer ${peer} is not optional`);
  if (files.some((file) => file.endsWith(".vue"))) fail(".vue file in dist");
  if (JSON.stringify(pkg.sideEffects) !== JSON.stringify(["*.css", "./dist/element/register.js"])) fail("sideEffects");
  for (const file of ["LICENSE", "README.md"]) {
    if (read(join(root, file)) !== read(join(root, "../..", file))) fail(`${file} differs from the repository's`);
  }
  ok(`manifest: ${keys.length} exports resolve, zero dependencies, ${Object.keys(pkg.peerDependencies).length} optional peers`);
}

// The module graph: relative imports per file, bare imports collected.
const importsOf = (file) => {
  const text = read(file);
  const specs = [];
  for (const m of text.matchAll(/(?:import|export)\s[^;]*?from\s*["']([^"']+)["']|import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)) specs.push(m[1] ?? m[2] ?? m[3]);
  return specs;
};
const resolveRelative = (from, spec) => {
  const base = resolve(dirname(from), spec);
  const candidates = from.endsWith(".d.ts") || from.endsWith(".svelte.d.ts") ? [base.replace(/\.js$/, ".d.ts"), `${base}.d.ts`, base] : [base];
  return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
};
function reach(entries) {
  const seen = new Set();
  const bare = new Set();
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const spec of importsOf(file)) {
      if (spec.startsWith(".")) {
        const target = resolveRelative(file, spec);
        if (target === undefined) fail(`${relative(dist, file)}: unresolved ${spec}`);
        else queue.push(target);
      } else bare.add(spec);
    }
  }
  return { seen, bare };
}

// 2. The core: no DOM types, no host globals.
{
  const { seen, bare } = reach([join(dist, "index.js"), join(dist, "index.d.ts")]);
  if (bare.size > 0) fail(`core imports ${[...bare].join(", ")}`);
  const DOM_TYPES = /\b(HTMLElement|Element|Document|Window|EventTarget|PointerEvent|MouseEvent|Event|Node|CSSStyleDeclaration|DOMRect|ResizeObserver|AbortController|AbortSignal)\b/;
  const GLOBALS = /\b(window|document|navigator|customElements|getComputedStyle|requestAnimationFrame|ResizeObserver|HTMLElement|localStorage|matchMedia)\b/;
  for (const file of seen) {
    const code = stripComments(read(file));
    if (file.endsWith(".d.ts") && DOM_TYPES.test(code)) fail(`${relative(dist, file)} names DOM type ${code.match(DOM_TYPES)[0]}`);
    if (file.endsWith(".js") && GLOBALS.test(code)) fail(`${relative(dist, file)} reads host global ${code.match(GLOBALS)[0]}`);
  }
  ok(`core: ${seen.size} files, no DOM types, no host globals, no imports`);
}

// 3. Each entry sees only its own peer.
{
  const allowed = {
    "index.js": [],
    "dom.js": [],
    "touch.js": [],
    "3d.js": [],
    "controls.js": [],
    "bridge.js": [],
    "keyboard.js": [],
    "motion.js": ["@n-uf/motion/browser"],
    "element.js": [],
    "element/register.js": [],
    "react.js": ["react", "react/jsx-runtime"],
    "vue.js": ["vue"],
    "svelte/index.js": ["svelte", "svelte/action", "svelte/elements", "svelte/internal/client", "svelte/internal/disclose-version"],
    "astro/PhoneSim.astro": [],
    "astro/MotionPhoneSim.astro": ["@n-uf/motion/browser"],
  };
  for (const [entry, peers] of Object.entries(allowed)) {
    const js = join(dist, entry);
    const types = entry.endsWith(".astro") ? js.replace(/\.astro$/, ".d.ts") : entry.endsWith("index.js") && entry.startsWith("svelte") ? join(dist, "svelte/index.d.ts") : js.replace(/\.js$/, ".d.ts");
    const starts = [js, types].filter((file) => existsSync(file));
    // Svelte components import their own script dependencies.
    if (entry.startsWith("svelte")) starts.push(join(dist, "svelte/PhoneSim.svelte"));
    const { bare } = reach(starts);
    const extra = [...bare].filter((spec) => !peers.includes(spec));
    if (extra.length > 0) fail(`${entry} reaches ${extra.join(", ")}`);
  }
  ok("isolation: every entry reaches only its own peer");
}

// 4. Hygiene.
{
  // Only the finger makes touch events, and nothing but its own entry reaches it.
  const isTouch = (file) => /^touch(\/|\.)/.test(relative(dist, file));
  const others = files.filter((file) => /\.(js|d\.ts|astro|svelte)$/.test(file) && !isTouch(file));
  for (const file of others) if (importsOf(file).some((spec) => /(^|\/)touch(\/|\.js$)/.test(spec))) fail(`${relative(dist, file)} imports ./touch`);
  for (const file of files) {
    const text = read(file);
    if (!isTouch(file) && /TouchEvent|touchstart|touchmove|touchend|touchcancel/.test(text)) fail(`${relative(dist, file)} mentions touch events`);
    for (const hit of scanText(text)) fail(`${relative(dist, file)} ${hit}`);
  }
  for (const file of ["README.md", "CHANGELOG.md", "package.json"]) for (const hit of scanText(read(join(root, file)))) fail(`${file} ${hit}`);
  if (!read(join(dist, "react.js")).startsWith('"use client";')) fail('dist/react.js does not start with "use client"');
  const css = stripComments(read(join(dist, "styles.css")));
  if (/@layer/.test(css)) fail("styles.css uses @layer");
  if (/\bmargin\s*:\s*auto|align-self\s*:\s*center/.test(css)) fail("styles.css centres the frame");
  for (const file of ["astro/PhoneSim.d.ts", "astro/MotionPhoneSim.d.ts", "astro/PhoneSim.astro"]) {
    if (/from\s+["']astro/.test(stripComments(read(join(dist, file))))) fail(`${file} imports from astro`);
  }
  if (/@n-uf\/motion|\.\.\/motion\.js/.test(stripComments(read(join(dist, "astro/PhoneSim.astro"))))) fail("astro/PhoneSim.astro imports motion");
  ok(`hygiene: ${files.length} files, no touch events outside ./touch, no private words, "use client", unlayered CSS, Astro types free of Astro internals`);
}

// 5. Node loads the entries it can (Svelte and Astro need their compilers) with no DOM.
{
  const specs = ["@n-uf/phone-sim", "@n-uf/phone-sim/dom", "@n-uf/phone-sim/touch", "@n-uf/phone-sim/motion", "@n-uf/phone-sim/3d", "@n-uf/phone-sim/controls", "@n-uf/phone-sim/bridge", "@n-uf/phone-sim/keyboard", "@n-uf/phone-sim/element", "@n-uf/phone-sim/element/register", "@n-uf/phone-sim/react", "@n-uf/phone-sim/vue"];
  const script = `for (const s of ${JSON.stringify(specs)}) { const m = await import(s); if (Object.keys(m).length === 0 && !s.endsWith("register")) throw new Error(s + " exports nothing"); } if (typeof document !== "undefined") throw new Error("document");`;
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", script], { cwd: root, encoding: "utf8" });
  if (run.status !== 0) fail(`node import: ${run.stderr}`);
  else ok(`node import: ${specs.length} entries load without a DOM`);
}

// 6. Isolated type checks.
const tsc = join(root, "node_modules", ".bin", "tsc");

/** Where Node would find package `name` from directory `from`, as a real path, or `null`. */
function findPackage(from, name) {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return realpathSync(candidate);
    if (dirname(dir) === dir) return null;
  }
}

/**
 * Copies `peers` (found from the package) and, transitively, each one's own `dependencies` (found from where that
 * package really lives) into `modules`: flat where the name is free, nested under its dependent where another version
 * holds it. Links are followed and copied as files; nothing else from the workspace comes along. Returns the names.
 */
function installPeers(modules, peers) {
  const placed = new Map();
  const names = new Set();
  const queue = peers.map((name) => ({ name, from: root, parent: null }));
  while (queue.length > 0) {
    const { name, from, parent } = queue.shift();
    const source = findPackage(from, name);
    if (source === null) throw new Error(`check-dist: cannot find ${name} from ${from}`);
    const flat = join(modules, name);
    let target = flat;
    if (placed.has(flat)) {
      if (placed.get(flat) === source) continue;
      target = join(parent, "node_modules", name);
      if (placed.has(target)) continue;
    }
    placed.set(target, source);
    names.add(name);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(source, target, { recursive: true, dereference: true, filter: (path) => !relative(source, path).split(/[\\/]/).includes("node_modules") });
    const manifest = JSON.parse(readFileSync(join(source, "package.json"), "utf8"));
    for (const dependency of Object.keys(manifest.dependencies ?? {})) queue.push({ name: dependency, from: source, parent: target });
  }
  return names;
}

function fixture(name, peers, { lib = ["ES2022", "DOM", "DOM.Iterable"], mutate, absent = [] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), `phone-sim-${name}-`));
  try {
    const modules = join(dir, "node_modules");
    const own = join(modules, "@n-uf/phone-sim");
    mkdirSync(own, { recursive: true });
    cpSync(join(root, "package.json"), join(own, "package.json"));
    cpSync(dist, join(own, "dist"), { recursive: true });
    mutate?.(own);
    const installed = installPeers(modules, peers);
    // Nothing outside the fixture is reachable: no package above it, and what must be missing is missing.
    for (let up = dirname(dir); ; up = dirname(up)) {
      if (existsSync(join(up, "node_modules"))) return { ok: false, output: `${up}/node_modules sits above the fixture` };
      if (dirname(up) === up) break;
    }
    for (const missing of absent) {
      if (installed.has(missing) || findPackage(dir, missing) !== null) return { ok: false, output: `${missing} is reachable from the ${name} fixture` };
    }
    const source = readdirSync(join(root, "type-fixtures", name)).find((file) => /^index\.tsx?$/.test(file));
    cpSync(join(root, "type-fixtures", name, source), join(dir, source));
    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "bundler",
          strict: true,
          noEmit: true,
          skipLibCheck: false,
          lib,
          types: [],
          typeRoots: ["./node_modules/@types"],
          jsx: "react-jsx",
          verbatimModuleSyntax: true,
        },
        files: [source],
      }),
    );
    const run = spawnSync(tsc, ["-p", join(dir, "tsconfig.json"), "--noEmit", "--skipLibCheck", "false"], { cwd: dir, encoding: "utf8" });
    return { ok: run.status === 0, output: `${run.stdout}${run.stderr}`.trim() };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
{
  const cases = [
    ["core", [], { lib: ["ES2022"] }],
    ["vanilla", []],
    ["touch", []],
    ["3d", []],
    ["controls", []],
    ["bridge", []],
    ["keyboard", []],
    ["register", []],
    ["together", []],
    ["motion", ["@n-uf/motion"]],
    ["react", ["react", "@types/react"], { absent: ["vue", "svelte", "astro"] }],
    ["vue", ["vue"], { absent: ["@types/react", "react", "svelte", "astro"] }],
    ["svelte", ["svelte"], { absent: ["@types/react", "react", "vue", "astro"] }],
    ["astro", ["astro"], { absent: ["@types/react", "react", "vue", "svelte"] }],
  ];
  for (const [name, peers, options] of cases) {
    const result = fixture(name, peers, options);
    const missing = options?.absent?.length ? `; absent: ${options.absent.join(", ")}` : "";
    if (result.ok) ok(`types: ${name} fixture (copied peers: ${peers.join(", ") || "none"}${missing}; skipLibCheck false)`);
    else fail(`types: ${name} fixture\n${result.output}`);
  }
  const leak = fixture("vue", ["vue"], {
    mutate: (own) => {
      const file = join(own, "dist/vue.d.ts");
      writeFileSync(file, `${readFileSync(file, "utf8")}\nimport type { ReactNode } from "react";\nexport type Leaked = ReactNode;\n`);
    },
  });
  if (leak.ok) fail("red control: a React type leaked into vue.d.ts passed the Vue fixture");
  else if (!/Cannot find module 'react'/.test(leak.output)) fail(`red control: the Vue fixture failed for another reason\n${leak.output}`);
  else ok("red control: a React type leaked into vue.d.ts fails the Vue fixture (react is not reachable)");
}

// 7. vue.d.ts: one-argument DefineComponent only.
/** The type arguments of each `DefineComponent<…>` in `text`, split at their top-level commas. */
function defineComponentUses(text) {
  const uses = [];
  for (let at = text.indexOf("DefineComponent<"); at >= 0; at = text.indexOf("DefineComponent<", at + 1)) {
    let depth = 0;
    let start = at + "DefineComponent<".length;
    const args = [];
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (ch === "<" || ch === "(" || ch === "{" || ch === "[") depth++;
      else if ((ch === ">" && text[i - 1] !== "=") || ch === ")" || ch === "}" || ch === "]") {
        if (depth === 0) {
          args.push(text.slice(start, i).trim());
          break;
        }
        depth--;
      } else if (ch === "," && depth === 0) {
        args.push(text.slice(start, i).trim());
        start = i + 1;
      }
    }
    uses.push(args);
  }
  return uses;
}
{
  const text = stripComments(read(join(dist, "vue.d.ts")));
  const uses = defineComponentUses(text);
  const expanded = uses.filter((args) => args.length !== 1);
  // Red control: the expanded form a newer compiler writes is caught, arrow types and nested generics included.
  const sample = defineComponentUses("declare const C: DefineComponent<{ a: () => Map<string, number> }, {}, {}, {}, {}, ComponentOptionsMixin>;");
  if (sample.length !== 1 || sample[0].length !== 6) fail(`red control: an expanded DefineComponent read as ${JSON.stringify(sample)}`);
  if (uses.length === 0) fail("vue.d.ts: no DefineComponent<…> (PhoneSim is not typed as DefineComponent<PhoneSimVueProps>)");
  else if (expanded.length > 0) fail(`vue.d.ts: DefineComponent with ${expanded.map((args) => args.length).join(", ")} type arguments (older Vues take at most 13; expected 1)`);
  else if (!/export declare const PhoneSim: DefineComponent<PhoneSimVueProps>;/.test(text)) fail("vue.d.ts: PhoneSim is not DefineComponent<PhoneSimVueProps>");
  else ok("vue: PhoneSim is DefineComponent<PhoneSimVueProps> (one type argument, Vue 3.3 and up)");
}

// 8. What a page pays for each part it can take on its own, as a site delivers it: the entry bundled and minified (React
// itself apart), and the stylesheet it needs, which the build has already squeezed, each gzipped.
{
  /** [part, entry, an export that proves it was bundled whole, stylesheet or null, limit in bytes] */
  const parts = [
    ["the light frame", "react.js", "useMouseSwipe", "styles.css", 17 * 1024],
    ["./touch", "touch.js", "attachFinger", null, 8.75 * 1024],
    ["./3d", "3d.js", "attachPhone3D", "3d.css", 20.5 * 1024],
    ["./controls", "controls.js", "modelSwitch", "controls.css", 8.5 * 1024],
    ["./bridge", "bridge.js", "connectPage", null, 3 * 1024],
    ["./keyboard", "keyboard.js", "attachKeyboard", "keyboard.css", 8 * 1024],
  ];
  const zipped = (text) => gzipSync(text, { level: 9 }).length;
  for (const [part, entry, proof, sheet, limit] of parts) {
    // As an app's build does it: the library mode of the bundler would leave the white space in.
    const { output } = await build({
      root,
      configFile: false,
      logLevel: "error",
      build: { write: false, minify: true, target: "es2022", rolldownOptions: { input: join(dist, entry), external: /^react(\/|$)/, preserveEntrySignatures: "strict" } },
    });
    if (output.length !== 1 || !output[0].exports.includes(proof)) fail(`weight: ${entry} was not bundled whole`);
    const css = sheet === null ? "" : read(join(dist, sheet));
    if (css.includes("/*")) fail(`weight: dist/${sheet} still has comments`);
    const js = zipped(output[0].code);
    const size = js + (css === "" ? 0 : zipped(css));
    const says = `${part} is ${size} bytes gzipped${css === "" ? "" : ` (${js} of script, ${size - js} of styles)`}, limit ${limit}`;
    if (size > limit) fail(`weight: ${says}`);
    else ok(`weight: ${says}`);
  }
}

// 9. The 3D entry: apart from everything else, and its arithmetic apart from the DOM.
{
  const inside = (file) => relative(dist, file).split("\\").join("/");
  const of3d = (file) => /^3d(\/|\.)/.test(file);
  const strangers = [...reach([join(dist, "3d.js"), join(dist, "3d.d.ts")]).seen].map(inside).filter((file) => !of3d(file) && !["internal/registry.js", "internal/pace.js"].includes(file));
  if (strangers.length > 0) fail(`3d.js reaches ${strangers.join(", ")}`);
  for (const entry of ["index.js", "dom.js", "touch.js", "motion.js", "element/register.js", "react.js", "vue.js", "svelte/index.js"]) {
    if ([...reach([join(dist, entry)]).seen].map(inside).some(of3d)) fail(`${entry} reaches the 3D entry`);
  }
  const pure = ["hinge", "matrix", "mesh", "models", "numbers", "paint", "plane", "poses", "ring", "springs", "tap"];
  const DOM = /\b(HTML\w*Element|Element|Document|Window|WebGL\w*|Canvas\w*|window|document|navigator|getComputedStyle|requestAnimationFrame|matchMedia)\b/;
  for (const file of pure.flatMap((name) => [`3d/${name}.js`, `3d/${name}.d.ts`])) {
    const hit = stripComments(read(join(dist, file))).match(DOM);
    if (hit !== null) fail(`${file} names ${hit[0]}`);
  }
  ok(`3d: apart from the frame and every other entry; ${pure.length} files of arithmetic without the DOM`);
}

// 10. The controls: apart from every other entry, and each piece without the others' script.
{
  const inside = (file) => relative(dist, file).split("\\").join("/");
  const strangers = [...reach([join(dist, "controls.js")]).seen].map(inside).filter((file) => !/^controls(\/|\.)/.test(file) && file !== "internal/pace.js");
  if (strangers.length > 0) fail(`controls.js reaches ${strangers.join(", ")}`);
  /** [export, the files of ./controls it may bring along] */
  const pieces = [
    ["posturesFor", ["postures"]],
    ["posturePicker", ["dom", "radios", "picker"]],
    ["modelSwitch", ["dom", "radios", "switch"]],
    ["ringGrip", ["dom", "drag", "detent", "tick", "ring"]],
    ["tiltArc", ["dom", "drag", "detent", "tick", "arcs"]],
    ["foldArc", ["dom", "drag", "detent", "tick", "arcs"]],
  ];
  for (const [name, allowed] of pieces) {
    const { output } = await build({
      root,
      configFile: false,
      logLevel: "error",
      plugins: [{ name: "piece", resolveId: (id) => (id === "piece" ? join(root, "piece.js") : null), load: (id) => (id === join(root, "piece.js") ? `export { ${name} } from ${JSON.stringify(join(dist, "controls.js"))};` : null) }],
      build: { write: false, minify: true, target: "es2022", rolldownOptions: { input: "piece", preserveEntrySignatures: "strict" } },
    });
    const brought = Object.entries(output[0].modules).filter(([file, { renderedLength }]) => renderedLength > 0 && file.startsWith(join(dist, "controls/"))).map(([file]) => inside(file).replace(/^controls\/|\.js$/g, ""));
    const extra = brought.filter((file) => !allowed.includes(file));
    if (!brought.includes(allowed.at(-1)) || extra.length > 0) fail(`controls: ${name} brings ${brought.join(", ")}`);
  }
  ok(`controls: apart from every other entry; ${pieces.length} pieces, each without the others' script`);
}

// 11. The bridge and the keyboard: each by itself. What they know of the frame they read off its root.
for (const entry of ["bridge", "keyboard"]) {
  const own = new RegExp(`^${entry}(/|\\.)`);
  const strangers = [...reach([join(dist, `${entry}.js`)]).seen].map((file) => relative(dist, file).split("\\").join("/")).filter((file) => !own.test(file));
  if (strangers.length > 0) fail(`${entry}.js reaches ${strangers.join(", ")}`);
  else ok(`${entry}: apart from every other entry`);
}

if (failures > 0) {
  console.error(`check-dist: ${failures} failure(s)`);
  process.exit(1);
}
console.log("check-dist: all checks passed");

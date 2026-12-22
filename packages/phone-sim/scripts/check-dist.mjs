#!/usr/bin/env node
// Checks the built package as consumers get it:
//   1. every export resolves to a file, `"svelte"` only under ./svelte, no .vue files, zero dependencies, peers optional;
//   2. the core entry (and everything it imports) has no DOM types and no host globals;
//   3. no entry reaches another framework's (or motion's) types or code: each sees only its own optional peer;
//   4. no touch events anywhere, "use client" on the React entry, no private names or work-item codes;
//   5. the entries Node can load import cleanly without a DOM;
//   6. seven isolated `tsc --noEmit --skipLibCheck false` fixtures (core without the DOM library, vanilla, motion, React,
//      Vue, Svelte, Astro), each installed with only its own peer, plus a red control: a React type leaked into
//      vue.d.ts must fail the Vue fixture.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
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
  const expected = [".", "./dom", "./motion", "./element", "./element/register", "./react", "./vue", "./svelte", "./astro", "./astro/motion", "./styles.css", "./package.json"];
  const keys = Object.keys(pkg.exports);
  if (JSON.stringify(keys) !== JSON.stringify(expected)) fail(`exports are ${keys.join(" ")}`);
  for (const [key, target] of Object.entries(pkg.exports)) {
    const targets = typeof target === "string" ? { default: target } : target;
    for (const [condition, path] of Object.entries(targets)) {
      if (!existsSync(join(root, path))) fail(`exports["${key}"].${condition} → ${path} is missing`);
      if (condition === "svelte" && key !== "./svelte") fail(`"svelte" condition on ${key}`);
    }
    if (key !== "./package.json" && key !== "./styles.css" && targets.types === undefined) fail(`exports["${key}"] has no types`);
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
  for (const file of files) {
    const text = read(file);
    if (/TouchEvent|touchstart|touchmove|touchend|touchcancel/.test(text)) fail(`${relative(dist, file)} mentions touch events`);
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
  ok(`hygiene: ${files.length} files, no touch events, no private words, "use client", unlayered CSS, Astro types free of Astro internals`);
}

// 5. Node loads the entries it can (Svelte and Astro need their compilers) with no DOM.
{
  const specs = ["@n-uf/phone-sim", "@n-uf/phone-sim/dom", "@n-uf/phone-sim/motion", "@n-uf/phone-sim/element", "@n-uf/phone-sim/element/register", "@n-uf/phone-sim/react", "@n-uf/phone-sim/vue"];
  const script = `for (const s of ${JSON.stringify(specs)}) { const m = await import(s); if (Object.keys(m).length === 0 && !s.endsWith("register")) throw new Error(s + " exports nothing"); } if (typeof document !== "undefined") throw new Error("document");`;
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", script], { cwd: root, encoding: "utf8" });
  if (run.status !== 0) fail(`node import: ${run.stderr}`);
  else ok(`node import: ${specs.length} entries load without a DOM`);
}

// 6. Isolated type checks.
const tsc = join(root, "node_modules", ".bin", "tsc");
const linkPeer = (modules, name) => {
  const source = realpathSync(join(root, "node_modules", name));
  mkdirSync(dirname(join(modules, name)), { recursive: true });
  symlinkSync(source, join(modules, name), "dir");
};
function fixture(name, peers, { lib = ["ES2022", "DOM", "DOM.Iterable"], mutate } = {}) {
  const dir = mkdtempSync(join(tmpdir(), `phone-sim-${name}-`));
  try {
    const modules = join(dir, "node_modules");
    const own = join(modules, "@n-uf/phone-sim");
    mkdirSync(own, { recursive: true });
    cpSync(join(root, "package.json"), join(own, "package.json"));
    cpSync(dist, join(own, "dist"), { recursive: true });
    mutate?.(own);
    for (const peer of peers) linkPeer(modules, peer);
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
    ["motion", ["@n-uf/motion"]],
    ["react", ["react", "@types/react"]],
    ["vue", ["vue"]],
    ["svelte", ["svelte"]],
    ["astro", ["astro"]],
  ];
  for (const [name, peers, options] of cases) {
    const result = fixture(name, peers, options);
    if (result.ok) ok(`types: ${name} fixture (peers: ${peers.join(", ") || "none"}; skipLibCheck false)`);
    else fail(`types: ${name} fixture\n${result.output}`);
  }
  const leak = fixture("vue", ["vue"], {
    mutate: (own) => {
      const file = join(own, "dist/vue.d.ts");
      writeFileSync(file, `${readFileSync(file, "utf8")}\nimport type { ReactNode } from "react";\nexport type Leaked = ReactNode;\n`);
    },
  });
  if (leak.ok) fail("red control: a React type leaked into vue.d.ts passed the Vue fixture");
  else ok("red control: a React type leaked into vue.d.ts fails the Vue fixture");
}

if (failures > 0) {
  console.error(`check-dist: ${failures} failure(s)`);
  process.exit(1);
}
console.log("check-dist: all checks passed");

// The code on the docs pages, taken from their text as it is printed, and built against the library as npm has it
// (`phone-sim-released` in package.json). ./samples.test.mjs builds and type-checks it, ./stage-spec.mjs runs it.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PIECES } from "../src/components/demos/controls/pieces.mjs";

const src = fileURLToPath(new URL("../src", import.meta.url));
export const RELEASED = dirname(dirname(fileURLToPath(import.meta.resolve("phone-sim-released"))));
const NAME = "@n-uf/phone-sim";
/** The library's name leads to the release. */
export const alias = [{ find: new RegExp(`^${NAME}(?=/|$)`), replacement: "phone-sim-released" }];

/** Every page with code, `docs/x.md` or `content/x/y.md`. */
export const PAGES = ["docs", "content"].flatMap((folder) => readdirSync(join(src, folder), { recursive: true }).filter((name) => name.endsWith(".md")).map((name) => `${folder}/${name}`)).sort();

/** The pieces of code of a page, in order. @param {string} page @returns {{ lang: string, code: string }[]} */
export const samplesOf = (page) => [...readFileSync(join(src, page), "utf8").matchAll(/^```(\w+)\n(.*?)^```$/gms)].map(([, lang, code]) => ({ lang, code }));

/** The new names that a piece of code brings to the top of its module. */
const namesOf = (code) => [...code.matchAll(/^(?:const|let) (?:(\w+)|\{([^}]+)\})/gm)].flatMap(([, one, several]) => (one ? [one] : several.split(",").map((name) => name.trim())));
const IMPORT = /^import\s+(?:(\{[^}]*\}|\w+)\s+from\s+)?"([^"]+)";\n/gm;

/**
 * A page's JavaScript as somebody has it who follows the page from top to bottom: one module, each name imported once. A
 * piece that shows another way to do the same, and so makes a name again, stands in a block of its own.
 * @param {readonly string[]} pieces
 */
export function inOneModule(pieces) {
  /** @type {Map<string, Set<string>>} */
  const imports = new Map();
  const known = new Set();
  const bodies = pieces.map((code) => {
    const body = code.replace(IMPORT, (_, what, from) => {
      const names = imports.get(from) ?? new Set();
      for (const name of (what ?? "").replace(/[{}]/g, "").split(",").map((one) => one.trim()).filter(Boolean)) {
        names.add(name);
        known.add(name);
      }
      imports.set(from, names);
      return "";
    });
    const names = namesOf(body);
    const again = names.some((name) => known.has(name));
    if (!again) for (const name of names) known.add(name);
    return again ? `{\n${body}}\n` : body;
  });
  const head = [...imports].map(([from, names]) => (names.size > 0 ? `import { ${[...names].join(", ")} } from "${from}";\n` : `import "${from}";\n`));
  return `${head.join("")}\n${bodies.join("\n")}`;
}

/** What the pages of the library's parts leave to the reader's own page. */
const OWN = {
  "docs/3d.md": '<phone-sim preset="iphone-18-pro" finish="burgundy"><main>Your page</main></phone-sim>',
  "docs/keyboard.md": '<phone-sim preset="iphone-18-pro"><form><input name="email" type="email" /></form></phone-sim>',
  "docs/mouse-as-finger.md": '<phone-sim preset="iphone-18-pro"><main>Your page</main></phone-sim><iframe srcdoc="A page"></iframe><div class="map" style="width: 200px; height: 200px"></div>',
};
/** Makes `<phone-sim>` known, which these pages have from the page they start from. */
const ELEMENT = 'import "@n-uf/phone-sim/styles.css";\nimport "@n-uf/phone-sim/element/register";\n';

/**
 * The pages that can be followed from top to bottom: what they say to put into the page, and their code. The code of the
 * pieces beside the phone on the controls' page uses what the first two of its text make, so it comes after them.
 * @type {readonly { readonly name: string, readonly page: string, readonly html: string, readonly code: string }[]}
 */
export const WALKS = ["docs/3d.md", "docs/controls.md", "docs/keyboard.md", "docs/mouse-as-finger.md", "docs/whole-site.md"].map((page) => {
  const samples = samplesOf(page);
  const js = samples.filter(({ lang }) => lang === "js").map(({ code }) => code);
  if (page === "docs/controls.md") js.splice(2, 0, ...PIECES.map(({ snippet }) => `${snippet}\n`));
  return { name: page.slice(5, -3), page, html: OWN[page] ?? samples.find(({ lang }) => lang === "html")?.code ?? "", code: inOneModule([ELEMENT, ...js]) };
});

/** Builds modules, given by name, in the browser's own language; without `outDir` nothing is written. */
export async function build(modules, outDir) {
  const { build: bundle } = await import("vite");
  const id = (name) => `sample:${name}`;
  const warnings = [];
  await bundle({
    configFile: false,
    root: join(src, ".."),
    logLevel: "silent",
    publicDir: false,
    resolve: { alias },
    plugins: [{ name: "samples", enforce: "pre", resolveId: (name) => (name.startsWith("sample:") ? `\0${name}.tsx` : undefined), load: (name) => (name.startsWith("\0sample:") ? modules[name.slice(8, -4)] : undefined) }],
    build: {
      write: outDir !== undefined,
      ...(outDir !== undefined && { outDir, emptyOutDir: true }),
      target: "esnext",
      minify: false,
      cssCodeSplit: false, // one style.css for them all
      rollupOptions: { external: (id, from, found) => !found && (/^(react|react-dom|vue|svelte|astro)(\/|$)/.test(id) || (/^\.{1,2}\//.test(id) && from?.startsWith("\0sample:") === true)), input: Object.fromEntries(Object.keys(modules).map((name) => [name, id(name)])), output: { entryFileNames: "[name].js", assetFileNames: "[name][extname]" }, onwarn: (warning) => warnings.push(warning.message) },
    },
  });
  return warnings;
}

/**
 * What TypeScript has to say of modules, with the release's own types: a wrong option is a fault here, and so is a name that
 * nobody has given.
 * @param {Readonly<Record<string, string>>} modules
 */
export async function typeFaults(modules) {
  const { default: ts } = await import("typescript");
  const files = new Map(Object.entries(modules).map(([name, code]) => [join(src, `${name}.sample.js`), code]));
  const options = {
    allowJs: true, checkJs: true, noEmit: true, strict: false, skipLibCheck: true, noUncheckedSideEffectImports: false, types: [],
    target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, lib: ["lib.esnext.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
    paths: { [NAME]: [join(RELEASED, "dist/index.d.ts")], [`${NAME}/*`]: [join(RELEASED, "dist/*.d.ts")] },
  };
  const host = ts.createCompilerHost(options);
  const [exists, read] = [host.fileExists, host.readFile];
  host.fileExists = (file) => files.has(file) || exists(file);
  host.readFile = (file) => files.get(file) ?? read(file);
  host.getSourceFile = (file, target) => { const text = host.readFile(file); return text === undefined ? undefined : ts.createSourceFile(file, text, target, true); };
  // `element/register` doesn't bring the types of the element it defines.
  const program = ts.createProgram([join(RELEASED, "dist/element.d.ts"), ...files.keys()], options, host);
  return ts.getPreEmitDiagnostics(program).map(({ file, start, messageText }) => {
    const { line } = file?.getLineAndCharacterOfPosition(start ?? 0) ?? { line: 0 };
    return `${file?.fileName.split("/").at(-1)}: ${file?.text.split("\n")[line].trim()}: ${ts.flattenDiagnosticMessageText(messageText, " ")}`;
  });
}

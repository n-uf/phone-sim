#!/usr/bin/env node
// Prints which check sets of nuf.yaml a change of the site needs, by the table in ../README.md: their names on one line, and
// on the error output why.
//
//   node apps/web/scripts/sets.mjs [base]        what this branch has changed since it left base (default: origin/main)
//   git diff --name-only … | node apps/web/scripts/sets.mjs -
//   --all                                        every set that could notice something: once, before a release of the package
//
// Without `--all` it is never more than six. All of them for every version was 800 runs in two days, of which most said again
// what was known.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
/** The parts that stage-spec.mjs cuts in pieces, and in how many. */
export const PIECES = { slow: 2, demos: 2, tools: 2, apps: 3 };
const piecesOf = (part) => (part in PIECES ? Array.from({ length: PIECES[part] }, (_, i) => `${part}-${i + 1}`) : [part]);

/** A file pattern as an expression: `*` is anything within a folder, `**` over folders too, `{a,b}` one of them. */
export const matcher = (glob) =>
  new RegExp(`^${glob.replace(/\*\*|[*{},]|[.+?^$()|[\]\\]/g, (sign) => ({ "**": ".*", "*": "[^/]*", "{": "(?:", "}": ")", ",": "|" })[sign] ?? `\\${sign}`)}$`);

/**
 * The rows of the table: `parts` is `null` where only a person can say, and empty where none is needed.
 * @returns {{ files: RegExp[], parts: string[] | null, why: string }[]}
 */
export const rowsOf = (readme = read("../README.md")) =>
  [...readme.matchAll(/^\| (`.+`) \| (.+?) \| (.+?) \|$/gm)].map(([, files, parts, why]) => ({
    files: [...files.matchAll(/`([^`]+)`/g)].map(([, glob]) => matcher(glob)),
    parts: parts === "by hand" ? null : parts === "none" ? [] : parts.split(", ").flatMap(piecesOf),
    why,
  }));

/** The site's sets and the parts each runs. @returns {{ name: string, parts: string[] }[]} */
export const setsOf = (settings = read("../../../nuf.yaml")) =>
  [...settings.matchAll(/^ {4}- \{ name: (site-[\w-]+), .*?\bPARTS=([\w,-]+)/gm)].map(([, name, parts]) => ({ name, parts: parts.split(",").flatMap(piecesOf) }));

/** What the files of a change need. `everything` names those that no row fits. */
export function needs(files, rows = rowsOf(), sets = setsOf()) {
  const all = new Set(sets.flatMap(({ parts }) => parts));
  const [parts, everything, byHand, why] = [new Set(), [], [], new Map()];
  for (const file of files) {
    const row = rows.find((one) => one.files.some((is) => is.test(file)));
    if (row === undefined) everything.push(file);
    else if (row.parts === null) byHand.push(file);
    else for (const part of row.parts) parts.add(part);
    if (row !== undefined) why.set(row.why, [...(why.get(row.why) ?? []), file]);
  }
  const wanted = everything.length > 0 ? all : parts;
  return {
    sets: sets.filter((set) => set.parts.some((part) => wanted.has(part))).map(({ name }) => name),
    /** Those that no set runs in Chromium: they need a graphics card there. */
    card: [...wanted].filter((part) => !sets.some((set) => set.name.startsWith("site-chromium-") && set.parts.includes(part))),
    everything, byHand, why,
  };
}

/** What a change of the whole site, or of its home page, gets: that page and the real phone, in every engine. */
export const CORE = ["home", "pocket"];
const MOST = 6;
/** The few of the sets that a usual change runs: the core, or, for a page or two, what is about them in Chromium. */
export function usual({ sets: wanted, everything }, sets = setsOf()) {
  const core = sets.filter(({ parts }) => CORE.some((part) => parts.includes(part))).map(({ name }) => name);
  if (everything.length > 0 || CORE.every((part) => wanted.includes(`site-chromium-${part}`))) return core;
  const about = wanted.filter((name) => name.startsWith("site-chromium-"));
  // Of what comes in pieces the first one, where there are too many.
  const first = about.length <= MOST ? about : about.filter((name) => !/-[2-9]$/.test(name));
  return first.length <= MOST ? first : core;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const all = process.argv.includes("--all");
  const [base = "origin/main"] = process.argv.slice(2).filter((word) => word !== "--all");
  const text = base === "-" ? readFileSync(0, "utf8") : execFileSync("git", ["diff", "--name-only", `${base}...HEAD`], { encoding: "utf8", cwd: fileURLToPath(new URL("../../..", import.meta.url)) });
  const found = needs(text.split("\n").filter(Boolean));
  const { card, everything, byHand, why } = found;
  const sets = all ? found.sets : usual(found);
  const few = (files) => `${files.slice(0, 3).join(", ")}${files.length > 3 ? ` and ${files.length - 3} more` : ""}`;
  if (everything.length > 0) console.error(`${all ? "all parts" : "the home page and the real phone"}, for ${few(everything)}`);
  for (const [reason, files] of why) if (files.some((file) => !byHand.includes(file))) console.error(`${reason}: ${few(files)}`);
  if (byHand.length > 0) console.error(`add by hand the parts whose checks or sets have changed: ${few(byHand)}`);
  if (all && card.length > 0) console.error(`where there is a graphics card: PARTS=${card.join(",")} node apps/web/scripts/stage-spec.mjs`);
  console.error(`${sets.length} sets${all || sets.length === found.sets.length ? "" : `; ${found.sets.length} with --all, once, before a release of the package`}`);
  console.log(sets.join(" "));
}

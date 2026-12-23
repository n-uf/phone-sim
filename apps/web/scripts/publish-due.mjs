#!/usr/bin/env node
// Scheduled publishing: go live by flipping `draft: true` to `draft: false`.
//
// A finished page is merged to main with `draft: true` and its go-live day in `published` (YYYY-MM-DD, UTC).
// Production builds don't render drafts. This script, run daily by .github/workflows/publish.yml before anything is
// installed (Node standard library only), looks at every .md under apps/web/src/content/blog and use-cases and, for
// each draft whose `published` day is today (UTC) or earlier, changes that one line to `draft: false` and nothing else
// in the file. It prints one `<section>/<slug>` per line, e.g. `blog/mouse-swipe`.
//
// What it reads: `draft: true|True|TRUE`, `published:` as a date or a timestamp's UTC day, a leading UTF-8 byte-order
// mark, CRLF line ends, and only top-level keys.
// Exit code: 0 whether or not anything is due; 3 if some file has a `draft:` line, or a draft's `published:` line, it
// can't read (the other due pages are still flipped and listed; that file is left untouched and named on stderr); 2
// for any other error the script catches.
//
//   node apps/web/scripts/publish-due.mjs [--dry-run] [--today YYYY-MM-DD] [--root <dir>]
//     --dry-run  list the due pages, change nothing
//     --today    the date to compare with (default: today in UTC); for tests
//     --root     the repository root (default: the one this script is in)
//
// To undo a publish: revert the publish commit, or set `draft: true` again and move `published` to a later day.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DIRS = ["apps/web/src/content/blog", "apps/web/src/content/use-cases"];

function parseArgs(argv) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const opts = { dryRun: false, today: new Date().toISOString().slice(0, 10), root };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--today") opts.today = argv[++i] ?? "";
    else if (a === "--root") opts.root = resolve(argv[++i] ?? "");
    else throw new Error(`unknown option ${a}`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.today)) throw new Error(`--today must be YYYY-MM-DD, got "${opts.today}"`);
  return opts;
}

/** A `draft:` or `published:` line (or the front matter) this script can't read; the message names no file. */
export class FrontMatterError extends Error {}

const BOMS = ["\uFEFF", "\u00ef\u00bb\u00bf"]; // a UTF-8 byte-order mark, as read as utf8 or as latin1

// Astro reads front matter as YAML 1.2, where only these are booleans
const BOOLEANS = new Map([["true", true], ["True", true], ["TRUE", true], ["false", false], ["False", false], ["FALSE", false]]);

/**
 * The value of one top-level `key:` line of the front matter, with its offsets in the file (a trailing comment and the
 * spaces around the value left out), or null. Indented lines belong to another key's block. Two such lines are an error.
 */
function findKey(lines, key) {
  const re = new RegExp(`^(["']?)${key}\\1[ \\t]*:(?=[ \\t]|$)(.*)$`);
  let found = null;
  for (const { text, offset } of lines) {
    const m = text.match(re);
    if (!m) continue;
    if (found) throw new FrontMatterError(`the front matter has more than one \`${key}:\` line`);
    const rest = m[2];
    const v = rest.match(/^([ \t]*)(.*?)(?:[ \t]+#.*)?[ \t]*$/);
    const start = text.length - rest.length + v[1].length;
    found = { start: offset + start, end: offset + start + v[2].length, raw: v[2], line: text };
  }
  return found;
}

/** The UTC day of a YAML date or timestamp value; null if it isn't one. */
function utcDay(raw) {
  const m = raw.match(/^(["']?)(\d{4})-(\d{2})-(\d{2})(?:(?:[Tt]|[ \t]+)(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?[ \t]*(Z|z|[+-]\d{1,2}(?::?\d{2})?)?)?\1$/);
  if (!m) return null;
  const [, , y, mo, d, hh, mi, ss, zone] = m;
  if (hh === undefined) {
    const day = `${y}-${mo}-${d}`;
    const date = new Date(`${day}T00:00:00Z`);
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day ? null : day;
  }
  let tz = "Z"; // a timestamp with no zone is UTC in YAML
  if (zone && !/^[Zz]$/.test(zone)) {
    const z = zone.match(/^([+-])(\d{1,2}):?(\d{2})?$/);
    tz = `${z[1]}${z[2].padStart(2, "0")}:${z[3] ?? "00"}`;
  }
  const date = new Date(`${y}-${mo}-${d}T${hh.padStart(2, "0")}:${mi}:${ss ?? "00"}${tz}`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

/**
 * The new text of a file whose draft is due, or null if it isn't a due draft. Only the value of the `draft:` line
 * changes. Throws FrontMatterError when a `draft:` line, or a draft's `published:` line, can't be read.
 */
export function flip(text, today) {
  const bom = BOMS.find((b) => text.startsWith(b))?.length ?? 0;
  const fm = text.slice(bom).match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  if (!fm) return null;
  const base = bom + fm[0].indexOf("\n") + 1; // where the front matter body starts in the file
  const lines = [];
  for (let offset = 0; ;) {
    const nl = fm[1].indexOf("\n", offset);
    const raw = nl < 0 ? fm[1].slice(offset) : fm[1].slice(offset, nl);
    lines.push({ text: raw.replace(/\r$/, ""), offset: base + offset });
    if (nl < 0) break;
    offset = nl + 1;
  }

  const draft = findKey(lines, "draft");
  if (!draft) return null; // no draft line: a live page
  if (!BOOLEANS.has(draft.raw)) throw new FrontMatterError(`can't read \`${draft.line.trim()}\`: draft must be true or false`);
  if (!BOOLEANS.get(draft.raw)) return null;

  const published = findKey(lines, "published");
  if (!published) throw new FrontMatterError("a draft with no `published:` line, so its go-live date is unknown");
  const day = utcDay(published.raw);
  if (!day) throw new FrontMatterError(`can't read \`${published.line.trim()}\`: published must be a date like 2026-11-01 (a timestamp is read as its UTC day)`);
  if (day > today) return null;
  return text.slice(0, draft.start) + "false" + text.slice(draft.end);
}

function main() {
  const { dryRun, today, root } = parseArgs(process.argv.slice(2));
  const due = [], errors = [];
  for (const dir of DIRS) {
    const full = join(root, dir);
    if (!existsSync(full)) continue;
    for (const name of readdirSync(full).filter((f) => f.endsWith(".md")).sort()) {
      const file = join(full, name);
      let next;
      try {
        // latin1 keeps every byte as it is, so the rest of the file is written back unchanged
        next = flip(readFileSync(file, "latin1"), today);
      } catch (e) {
        if (!(e instanceof FrontMatterError)) throw e;
        errors.push(`${dir}/${name}: ${e.message}`);
        continue;
      }
      if (next === null) continue;
      if (!dryRun) writeFileSync(file, next, "latin1");
      due.push(`${basename(dir)}/${name.slice(0, -3)}`);
    }
  }
  for (const page of due) console.log(page);
  if (errors.length > 0) {
    for (const line of errors) console.error(`publish-due: ${line}`);
    console.error(`publish-due: ${errors.length} file(s) skipped because their front matter can't be read; fix them, they stay drafts until then`);
    process.exitCode = 3; // not 1, which Node itself uses when a script fails to load
  }
}

// run only as a script, so the tests can import flip()
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (e) {
    console.error(`publish-due: ${e.message}`);
    process.exit(2);
  }
}

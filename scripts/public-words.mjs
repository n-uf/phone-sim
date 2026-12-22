#!/usr/bin/env node
// Keeps the repository and the published package free of private project names and work-item codes. The names are
// stored as SHA-256 prefixes, so this file names none of them. Run from the repo root: `node scripts/public-words.mjs`
// scans every tracked or new file; `scanText` is used by the package's dist check.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const HASHED = new Set([
  "e3af796382941ee4",
  "d0c3ef1607e354e5",
  "40108bfe5126f405",
  "5a43c676311a072e",
  "8b6ed0d0b4b5638c",
  "0e344837d283e019",
  "c8ec03ed9ce7765f",
  "46d6f1153934e234",
  "3d001075a761693f",
  "f0bde7b485fc3738",
  "9731632ec638eae4",
  "3f1c1ca65acafb6d",
  "5ae073a3a8e68455",
  "a0c7ec73f6d7f2b4",
  "3567dd408c98adb2",
  "9bdf18ce038e8a01",
  "19818c00e27a5381",
  "a8e1865a6b574300",
  "7aeb3d12abe08cb7",
  "3c853ae44b23394c",
  "b09e00c25f8f2996",
  "2b9d8ec4ce3ed8fa",
]);

/** Work-item and planning codes: an `i` and digits, dashed capitals with digits, numbered stages, rounds, consumers. */
const PATTERNS = [/\bi\d{3,5}\b/, /\b[A-Z]{1,2}-[A-Z]{1,3}\d+\b/, /\bStage \d\b/, /\bRound \d\b/, /\bConsumer #\d\b/];

const hash = (token) => createHash("sha256").update(token).digest("hex").slice(0, 16);

/** The private names and codes in `text`, one entry per line hit. */
export function scanText(text) {
  const hits = [];
  text.split("\n").forEach((line, index) => {
    for (const token of line.toLowerCase().split(/[^a-z0-9_-]+/)) {
      if (token === "") continue;
      const parts = [token, ...token.split("-"), ...token.split("_")];
      if (parts.some((part) => part !== "" && HASHED.has(hash(part)))) hits.push(`line ${index + 1}: private name`);
    }
    for (const pattern of PATTERNS) if (pattern.test(line)) hits.push(`line ${index + 1}: code ${line.match(pattern)[0]}`);
  });
  return hits;
}

const BINARY = /\.(png|jpe?g|gif|webp|ico|woff2?|tgz|pdf)$/i;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { cwd: root, encoding: "utf8" })
    .split("\n")
    .filter((file) => file !== "" && !BINARY.test(file) && file !== "pnpm-lock.yaml");
  let bad = 0;
  for (const file of files) {
    let text;
    try {
      text = readFileSync(join(root, file), "utf8");
    } catch {
      continue;
    }
    for (const hit of scanText(text)) {
      bad += 1;
      console.error(`${relative(root, join(root, file))} ${hit}`);
    }
  }
  if (bad > 0) {
    console.error(`public-words: ${bad} hit(s)`);
    process.exit(1);
  }
  console.log(`public-words: ${files.length} files clean`);
}

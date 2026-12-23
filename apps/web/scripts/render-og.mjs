#!/usr/bin/env node
// Draws the site's icons and its share image into apps/web/public, in a local headless Chromium:
//   favicon.svg, favicon-48.png, favicon-96.png, favicon-192.png, favicon.ico (16, 32 and 48), apple-touch-icon.png
//   (180) and og.png (1200x630).
//
//   node apps/web/scripts/render-og.mjs
//
// Everything is plain geometry and system fonts: no logo and no product photo. After a change, raise ASSET_VERSION in
// src/lib/site.mjs so browsers and share previews fetch the new files. It needs the Chromium playwright-core finds in
// ~/Library/Caches/ms-playwright (or PHONE_SIM_SPEC_CHROMIUM); playwright-core is the playground's.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hex, SITE_COLOUR } from "../src/lib/colour.mjs";

const app = fileURLToPath(new URL("..", import.meta.url));
const out = join(app, "public");
const { chromium } = createRequire(resolve(app, "../../playground/package.json"))("playwright-core");

function findChromium() {
  if (process.env.PHONE_SIM_SPEC_CHROMIUM) return process.env.PHONE_SIM_SPEC_CHROMIUM;
  const cache = resolve(homedir(), "Library/Caches/ms-playwright");
  if (!existsSync(cache)) return undefined;
  const dirs = readdirSync(cache)
    .filter((dir) => dir.startsWith("chromium_headless_shell-"))
    .sort((a, b) => Number(b.split("-").pop()) - Number(a.split("-").pop()));
  return dirs
    .flatMap((dir) => ["arm64", "x64"].map((cpu) => resolve(cache, dir, `chrome-headless-shell-mac-${cpu}/chrome-headless-shell`)))
    .find((path) => existsSync(path));
}

const { lit, wall, deep, line, tint, soft, vivid, strong } = SITE_COLOUR;
/** Halfway between the two accents: a tab bar can be white or near black, and this reads 4 to 1 on both. */
const ICON = hex(0.62, 0.2, 12);

/** The mark: a phone outline in a 32x32 box. `stroke` is wider for the smallest sizes. */
const mark = (stroke = 2.6, colour = ICON) => {
  const inset = 1 + stroke / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none"><rect x="${6 + inset}" y="${inset}" width="${20 - 2 * inset}" height="${32 - 2 * inset}" rx="4.4" stroke="${colour}" stroke-width="${stroke}"/><rect x="12.8" y="5.6" width="6.4" height="2.4" rx="1.2" fill="${colour}"/></svg>`;
};

/** An .ico file holding PNG images. */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    header.writeUInt8(size, at);
    header.writeUInt8(size, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(png.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map(({ png }) => png)]);
}

const share = `<!doctype html><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; }
  body { position: relative; width: 1200px; height: 630px; overflow: hidden; background: radial-gradient(660px 600px at 958px 300px, ${lit}, color-mix(in oklab, ${lit} 45%, ${wall}) 36%, ${wall} 62%, ${deep}); color: ${tint}; font-family: ui-sans-serif, system-ui, sans-serif; }
  .text { position: absolute; left: 72px; top: 64px; width: 700px; height: 502px; display: flex; flex-direction: column; }
  .name { display: flex; align-items: center; gap: 14px; font-size: 32px; font-weight: 650; letter-spacing: -0.01em; }
  .name svg { width: 46px; height: 46px; margin-left: -8px; }
  h1 { margin-top: auto; font-size: 68px; line-height: 1.06; letter-spacing: -0.034em; font-weight: 700; text-wrap: balance; }
  p { margin-top: 26px; font-size: 25px; line-height: 1.42; color: ${soft}; }
  .host { display: block; margin-top: 6px; font-size: 22px; }
  .phone { position: absolute; left: 792px; top: 35px; }
</style>
<div class="text">
  <div class="name">${mark(2.2, tint)}phone-sim</div>
  <h1>CSS phone frame for web pages, with mouse swipe</h1>
  <p>One package for HTML, React, Vue, Svelte and Astro<span class="host">phone-sim.n-uf.com</span></p>
</div>
<svg class="phone" width="332" height="560" viewBox="0 0 332 560" fill="none" stroke="${tint}" stroke-width="2">
  <defs>
    <linearGradient id="screen" x1="0.1" y1="0" x2="0.5" y2="1"><stop stop-color="${strong}"/><stop offset="0.5" stop-color="${wall}"/><stop offset="1" stop-color="${deep}"/></linearGradient>
    <linearGradient id="picture" x1="0" y1="0" x2="1" y2="0.7"><stop stop-color="#ffffff"/><stop offset="0.36" stop-color="${vivid}"/><stop offset="1" stop-color="${strong}"/></linearGradient>
  </defs>
  <rect x="32" y="8" width="268" height="544" rx="46" fill="url(#screen)" stroke-width="2.5"/>
  <rect x="124" y="25" width="84" height="25" rx="12.5" fill="#000000" stroke="none"/>
  <rect x="116" y="533" width="100" height="4" rx="2" fill="${tint}" stroke="none"/>
  <rect x="54" y="80" width="224" height="172" rx="20" fill="url(#picture)" stroke="none"/>
  <g stroke="${line}">
    <rect x="55" y="273" width="104" height="90" rx="16"/>
    <rect x="173" y="273" width="104" height="90" rx="16"/>
    <path d="M55 396H277M55 430H277"/>
  </g>
  <path d="M221 166H111M133 144L111 166L133 188" stroke="${deep}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  <g stroke="none"><rect x="140" y="482" width="28" height="8" rx="4" fill="${tint}"/><circle cx="182" cy="486" r="4" fill="${line}"/><circle cx="198" cy="486" r="4" fill="${line}"/></g>
</svg>`;

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
try {
  const page = await browser.newPage();
  const draw = async (html, width, height, omitBackground = false) => {
    await page.setViewportSize({ width, height });
    await page.setContent(html);
    return page.screenshot({ omitBackground });
  };
  const icon = (size, stroke) => draw(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${mark(stroke)}`, size, size, true);

  const files = { "favicon.svg": `${mark()}\n` };
  for (const size of [48, 96, 192]) files[`favicon-${size}.png`] = await icon(size);
  files["favicon.ico"] = ico([
    { size: 16, png: await icon(16, 3.4) },
    { size: 32, png: await icon(32, 3) },
    { size: 48, png: files["favicon-48.png"] },
  ]);
  // a home screen shows this one as a filled square
  files["apple-touch-icon.png"] = await draw(`<style>*{margin:0}body{display:grid;place-items:center;height:180px;background:radial-gradient(circle at 34% 22%,${lit},${wall} 78%)}svg{width:124px}</style>${mark(2.2, tint)}`, 180, 180);
  files["og.png"] = await draw(share, 1200, 630);
  for (const [name, data] of Object.entries(files)) {
    writeFileSync(join(out, name), data);
    console.log(`${name}: ${data.length} bytes`);
  }
} finally {
  await browser.close();
}

#!/usr/bin/env node
// Draws the site's icons and its share image into apps/web/public, in a local headless Chromium:
//   favicon.svg, favicon-48.png, favicon-96.png, favicon-192.png, favicon.ico (16, 32 and 48), apple-touch-icon.png
//   (180) and og.png (1200x630).
//
//   pnpm web:build && node apps/web/scripts/render-og.mjs [icons | share]
//
// The icons are plain geometry. The share image is the built home page's own phone, in 3D on its ring with the page to play
// with on the glass, beside a few words: so it needs the build, and a machine that draws WebGL2. No logo and no product
// photo. After a change, raise ASSET_VERSION in src/lib/site.mjs so browsers and share previews fetch the new files. It needs
// the Chromium playwright-core finds in ~/Library/Caches/ms-playwright (or PHONE_SIM_SPEC_CHROMIUM); playwright-core is the
// playground's.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hex, SITE_COLOUR } from "../src/lib/colour.mjs";

const app = fileURLToPath(new URL("..", import.meta.url));
const out = join(app, "public");
const dist = join(app, "dist");
const only = process.argv[2];
const { chromium } = createRequire(resolve(app, "../../playground/package.json"))("playwright-core");
/** Astro's own, for the pictures of a site. */
const sharp = createRequire(import.meta.resolve("astro"))("sharp");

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

const { lit, wall, tint } = SITE_COLOUR;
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

/* ---------- the share image: the home page without its words and controls, its phone larger and at the right ---------- */
const [WIDTH, HEIGHT] = [1200, 630];
const SHARE_CSS = `
  #site, #switches, .notice, .bay, [data-phone-sim-control="ring"] { display: none !important; }
  #stage { --_x: 334px !important; }
  #stage .wall { --_x: 334px !important; }
  #place { left: 934px !important; top: 0 !important; height: ${HEIGHT}px !important; scale: 0.535 !important; translate: 0 -44px !important; transition: none !important; }
  .share { position: fixed; left: 68px; top: 60px; z-index: 5; display: flex; flex-direction: column; width: 640px; height: 508px; color: var(--tint); font-family: var(--site-sans); }
  .share .name { display: flex; align-items: center; gap: 14px; font-size: 34px; font-weight: 650; letter-spacing: -0.01em; }
  .share .name svg { width: 48px; height: 48px; margin-left: -9px; }
  .share h1 { margin: auto 0 0; font-size: 66px !important; font-weight: 720; line-height: 1.03; letter-spacing: -0.036em; text-wrap: balance; }
  .share p { margin: 26px 0 0; color: var(--soft); font-size: 26px; line-height: 1.42; }
  .share p b { display: block; margin-top: 4px; color: var(--tint); font-weight: 600; }
`;
const SHARE_WORDS = `<div class="name">${mark(2.2, "currentColor")}phone-sim</div><h1>CSS phone frame for your live web page</h1><p>In 2D or 3D, for HTML, React, Vue, Svelte and Astro<b>phone-sim.n-uf.com</b></p>`;

async function drawShare(browser) {
  if (!existsSync(join(dist, "index.html"))) throw new Error("the share image shows the built home page: run `pnpm web:build` first");
  const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url, "http://x").pathname);
    const file = join(dist, path.endsWith("/") ? `${path}index.html` : path);
    if (!file.startsWith(dist) || !existsSync(file)) return response.writeHead(404).end();
    return response.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  try {
    // Higher than the picture: the stage is only there from a certain height on.
    const page = await browser.newPage({ viewport: { width: WIDTH, height: 800 }, colorScheme: "dark" });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForSelector("#phone iframe[data-here]", { state: "attached" });
    await page.waitForFunction(() => document.querySelector("#phone").dataset.phoneSimWeight === "3d");
    await page.addStyleTag({ content: SHARE_CSS });
    await page.evaluate((words) => {
      const box = document.createElement("div");
      box.className = "share";
      box.innerHTML = words;
      document.body.append(box);
    }, SHARE_WORDS);
    await page.waitForTimeout(3000); // the phone has turned to its place
    const picture = await page.screenshot({ clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT } });
    // 256 colours, mixed where the light falls off: a third of the size, and nobody sees it.
    return await sharp(picture).png({ palette: true, quality: 100, dither: 1, effort: 10, compressionLevel: 9 }).toBuffer();
  } finally {
    server.close();
  }
}

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium(), args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  const files = {};
  if (only !== "share") {
    const page = await browser.newPage();
    const draw = async (html, width, height, omitBackground = false) => {
      await page.setViewportSize({ width, height });
      await page.setContent(html);
      return page.screenshot({ omitBackground });
    };
    const icon = (size, stroke) => draw(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${mark(stroke)}`, size, size, true);

    files["favicon.svg"] = `${mark()}\n`;
    for (const size of [48, 96, 192]) files[`favicon-${size}.png`] = await icon(size);
    files["favicon.ico"] = ico([
      { size: 16, png: await icon(16, 3.4) },
      { size: 32, png: await icon(32, 3) },
      { size: 48, png: files["favicon-48.png"] },
    ]);
    // a home screen shows this one as a filled square
    files["apple-touch-icon.png"] = await draw(`<style>*{margin:0}body{display:grid;place-items:center;height:180px;background:radial-gradient(circle at 34% 22%,${lit},${wall} 78%)}svg{width:124px}</style>${mark(2.2, tint)}`, 180, 180);
  }
  if (only !== "icons") files["og.png"] = await drawShare(browser);
  for (const [name, data] of Object.entries(files)) {
    writeFileSync(join(out, name), data);
    console.log(`${name}: ${data.length} bytes`);
  }
} finally {
  await browser.close();
}

#!/usr/bin/env node
// Draws the site's icons and its share images into apps/web/public, in a local headless Chromium:
//   favicon.svg, favicon-48.png, favicon-96.png, favicon-192.png, favicon.ico (16, 32 and 48), apple-touch-icon.png
//   (180), og.png and the og-*.png of single pages (1200x630).
//
//   pnpm web:build && node apps/web/scripts/render-og.mjs [icons | share | og-foldable-phone.png]
//
// The icons are plain geometry. A share image is a built page's own phone, in 3D with a live page on the glass, beside a few
// words: so it needs the build, and a machine that draws WebGL2. An article names its own in its front matter (`image`). No
// logo and no product photo. After a change of one that is there already, raise ASSET_VERSION in src/lib/site.mjs so browsers and share previews fetch the new files. It needs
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

/* ---------- the share images: a page without its words and controls, its phone larger and at the right ---------- */
const [WIDTH, HEIGHT] = [1200, 630];
const WORDS_CSS = `
  .share { position: fixed; left: 68px; top: 60px; z-index: 5; display: flex; flex-direction: column; width: 640px; height: 508px; color: var(--tint); font-family: var(--site-sans); }
  .share .name { display: flex; align-items: center; gap: 14px; font-size: 34px; font-weight: 650; letter-spacing: -0.01em; }
  .share .name svg { width: 48px; height: 48px; margin-left: -9px; }
  .share h1 { margin: auto 0 0; font-size: 66px !important; font-weight: 720; line-height: 1.03; letter-spacing: -0.036em; text-wrap: balance; }
  .share p { margin: 26px 0 0; color: var(--soft); font-size: 26px; line-height: 1.42; }
  .share p b { display: block; margin-top: 4px; color: var(--tint); font-weight: 600; }
`;
const words = (title, line) => `<div class="name">${mark(2.2, "currentColor")}phone-sim</div><h1>${title}</h1><p>${line}<b>phone-sim.n-uf.com</b></p>`;
/** Of each picture: the page, its words, what of it goes and where the rest stands, and what has to be there first. */
const SHARES = {
  "og.png": {
    path: "/",
    words: words("CSS phone frame for your live web page", "In 2D or 3D, for HTML, React, Vue, Svelte and Astro"),
    css: `
      #site, #switches, .notice, .bay, [data-phone-sim-control="ring"] { display: none !important; }
      #stage { --_x: 334px !important; }
      #stage .wall { --_x: 334px !important; }
      #place { left: 934px !important; top: 0 !important; height: ${HEIGHT}px !important; scale: 0.535 !important; translate: 0 -44px !important; transition: none !important; }
    `,
    async before(page) {
      await page.waitForSelector("#phone iframe[data-here]", { state: "attached" });
      await page.waitForFunction(() => document.querySelector("#phone").dataset.phoneSimWeight === "3d");
    },
  },
  "og-foldable-phone.png": {
    path: "/use-cases/foldable-phone/",
    words: words("See your website on a foldable phone", "At the page sizes of iPhone Duo,<br>live in your browser"),
    css: `
      #switches, #stage, .site-head, .site-foot, .skip, .dp-fold > :not(.dp-view), article > :not(.dp-fold) { display: none !important; }
      body::before { background: radial-gradient(64% 92% at 72% 46%, var(--lit), color-mix(in oklab, var(--lit) 45%, var(--wall)) 42%, var(--wall) 68%, var(--deep)) !important; }
      .dp-fold { position: fixed !important; inset: 0 !important; }
      .dp-fold .dp-view { height: ${HEIGHT}px !important; margin: 0 !important; }
      .dp-fold .dp-view::before { content: none !important; }
      .dp-fold .dp-place { left: 852px !important; top: 306px !important; scale: 0.64 !important; transition: none !important; }
      .share { width: 470px; }
      .share h1 { font-size: 62px !important; }
    `,
    async before(page) {
      await page.waitForFunction(() => document.querySelector(".dp-fold [data-phone-sim]").dataset.phoneSimWeight === "3d" && document.querySelector("[data-twin]").contentWindow?.walks !== undefined);
      await page.evaluate(() => document.querySelector(".dp-fold [data-phone-sim]").setAttribute("fold", "124"));
    },
  },
  // The template itself, in its own letters, with a tea in the colour nearest to this site's across the whole picture.
  "og-app-landing-page.png": {
    path: "/examples/app-landing-page/",
    words: words("An app landing page with your app running in it", "A free template: Expo, Flutter,<br>or any web build"),
    css: `
      header, .words > *, .live, footer { display: none !important; }
      :root { --tint: var(--ink); --soft: var(--ink); --site-sans: "Bricolage"; }
      main { display: block !important; height: 1600px; }
      .side { position: fixed !important; inset: 0 0 auto auto; width: 560px; height: ${HEIGHT}px !important; }
      .stand { margin: 24px 0 14px !important; }
      .share { width: 610px; }
      .share h1 { max-width: none; font-size: 72px !important; font-weight: 600; line-height: 0.98; letter-spacing: -0.03em; }
    `,
    async before(page) {
      await page.waitForFunction(() => document.documentElement.style.getPropertyValue("--app-color") !== "" && document.querySelector("#phone").dataset.phoneSimWeight === "3d");
      await page.evaluate(() => document.querySelector("#app").contentWindow.location.replace(new URL("#tea/hibiscus", document.querySelector("#app").src)));
      await page.waitForFunction(() => document.documentElement.style.getPropertyValue("--app-color") === "#c0123f");
      await page.waitForTimeout(2500); // The tea is still: Chromium 145 loses it if the phone gets another size while it moves.
    },
  },
};

async function drawShare(browser, { path: at, words, css, before }) {
  if (!existsSync(join(dist, "index.html"))) throw new Error("the share images show built pages: run `pnpm web:build` first");
  const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };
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
    await page.goto(`http://127.0.0.1:${server.address().port}${at}`);
    await before(page);
    await page.addStyleTag({ content: WORDS_CSS + css });
    await page.evaluate((html) => {
      const box = document.createElement("div");
      box.className = "share";
      box.innerHTML = html;
      document.body.append(box);
      dispatchEvent(new Event("resize")); // for what the page has drawn around the phone, which stands elsewhere now
    }, words);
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
  if (only === undefined || only === "icons") {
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
  for (const [name, share] of Object.entries(SHARES)) if ([undefined, "share", name].includes(only)) files[name] = await drawShare(browser, share);
  for (const [name, data] of Object.entries(files)) {
    writeFileSync(join(out, name), data);
    console.log(`${name}: ${data.length} bytes`);
  }
} finally {
  await browser.close();
}

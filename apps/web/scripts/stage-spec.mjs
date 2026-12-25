#!/usr/bin/env node
// Tries the built site as a visitor would, in real browsers: the phone beside the words, the way into it and back, every
// page of the site in it, and the phone above the words on a real phone, without scripts and without WebGL2. Not part of
// `pnpm test`: it needs browsers.
//
//   pnpm web:build && node apps/web/scripts/stage-spec.mjs
//
//   PW       a Playwright package (default: the playground's playwright-core, which finds its own Chromium)
//   ENGINES  chromium, firefox, webkit; a list (default: chromium)
//   PARTS    which parts to run, a list (default: all): home, phones, torch, feel, routes, faults, slow, demos, docs,
//            guides, tools, samples, apps, foldable, landing, plain, pocket (a real phone), room, contrast, pictures (only with SHOTS), load; for
//            a machine that has a time limit, slow, demos, tools and apps come in pieces too: slow-1, slow-2, demos-1, demos-2, tools-1, tools-2,
//            apps-1, apps-2, apps-3. Which of them a change needs: ../README.md
//   PACE     how much longer to wait everywhere (default: 1), for a machine that draws slowly
//   SHARE    of the windows of `docs`, `guides` and `room` only every so many, for the same: 2/6 is the second of six shares
//   HALF     1 or 2: the same as SHARE=1/2 or 2/2
//   WINDOWS  "all": `docs` and `guides` try four windows in every engine, instead of two, or one in Chromium
//   SHOTS    a folder for pictures (default: none are taken)
//   DIST     another built site, with its vercel.json beside it (default: apps/web/dist)
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const app = fileURLToPath(new URL("..", import.meta.url));
const dist = resolve(process.env.DIST ?? join(app, "dist"));
const pw = process.env.PW ? createRequire(import.meta.url)(process.env.PW) : createRequire(resolve(app, "../../playground/package.json"))("playwright-core");
const list = (name, all) => (process.env[name] ?? all).split(",").filter(Boolean);
const PIECES = { slow: 2, demos: 2, tools: 2, apps: 3 };
const PARTS = list("PARTS", "home,phones,torch,feel,routes,faults,slow,demos,docs,guides,tools,samples,apps,foldable,landing,plain,pocket,room,contrast,pictures,load").flatMap((part) => (part in PIECES ? Array.from({ length: PIECES[part] }, (_, i) => `${part}-${i + 1}`) : part));
const PACE = Number(process.env.PACE ?? 1);
const [NTH, SHARES] = (process.env.SHARE ?? (process.env.HALF ? `${process.env.HALF}/2` : "1/1")).split("/").map(Number);
/** What of a list is this run's to try. One of rows, each `row` long, begins one further in each, so that no run gets a column. */
const share = (all, row = all.length) => all.filter((_, i) => (i + Math.floor(i / row)) % SHARES === NTH - 1);
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

/* ---------- the site, served as it is hosted: folders with a slash, compressed, with the headers of vercel.json ---------- */
const HEADERS = JSON.parse(readFileSync(join(dist, "../vercel.json"), "utf8")).headers;
const headersFor = (path) => Object.fromEntries(HEADERS.filter(({ source }) => new RegExp(`^${source}$`).test(path)).flatMap(({ headers }) => headers.map(({ key, value }) => [key.toLowerCase(), value])));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".xml": "application/xml", ".txt": "text/plain; charset=utf-8" };
/** `bare`: without the headers, as another host might send it. */
const serve = (bare) => createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, "http://x").pathname);
  const file = join(dist, path.endsWith("/") ? `${path}index.html` : path);
  if (!file.startsWith(dist) || !existsSync(file)) return response.writeHead(404, { "content-type": TYPES[".html"], ...(bare ? {} : headersFor(path)) }).end(readFileSync(join(dist, "404.html")));
  if (statSync(file).isDirectory()) return response.writeHead(308, { location: `${path}/` }).end();
  const body = readFileSync(file);
  const text = /\.(html|js|css|svg|xml|txt)$/.test(file);
  const headers = { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "public, max-age=0, must-revalidate", ...(bare ? {} : headersFor(path)) };
  response.writeHead(200, text ? { ...headers, "content-encoding": "gzip" } : headers).end(text ? gzipSync(body) : body);
});
/** Another site, which shows ours in a frame and calls it as our own phone does. */
const stranger = createServer((request, response) => {
  const src = new URL(request.url, "http://x").searchParams.get("src") ?? "about:blank";
  response.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><title>another site</title><iframe name="phone-sim-site" src="${src}" width="1200" height="800"></iframe>`);
});
const listen = async (one) => {
  await new Promise((done) => one.listen(0, "127.0.0.1", done));
  return `http://127.0.0.1:${one.address().port}`;
};
const servers = [serve(false), serve(true), stranger];
const [SITE, BARE, STRANGER] = [await listen(servers[0]), await listen(servers[1]), await listen(servers[2])];
const ROUTES = [...readFileSync(join(dist, "sitemap-0.xml"), "utf8").matchAll(/<loc>https:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1]);

/** The file with the 3D part, however it is asked for. */
const PART = /\/phone-3d\.[^/]*\.js/;
/** Chromium's way to WebGL2: the graphics card on a Mac, its own software drawing on a machine without one. */
const GPU = process.platform === "darwin" ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
/** Firefox tries the machine's drawing first, and now and then takes one without a graphics card for one that can't: it may not say no here. */
const HOW = { chromium: { args: GPU }, firefox: { firefoxUserPrefs: { "webgl.force-enabled": true } } };

let bad = 0;
let done = 0;
for (const engine of list("ENGINES", "chromium")) {
  const say = (name, good, detail) => {
    done += 1;
    if (!good) bad += 1;
    console.log(`${good ? "ok  " : "FAIL"} ${engine}: ${name}${good ? "" : `  ${JSON.stringify(detail)}`}`);
  };
  const browser = await pw[engine].launch(HOW[engine] ?? {});

  /** How long the glass buttons wait before a glint passes over them, which nobody asks for (ms). */
  const GLINT = Number(readFileSync(join(app, "src/stage/panes.ts"), "utf8").match(/\[WAITS, PASSES\] = \[(\d+)/)[1]);
  /**
   * Counts what is asked of the browser for its next picture, in every document, so that rest can be told from motion. The
   * glint would come at any moment, so it is left out: `without` is the time by which it is known.
   */
  const counting = (without) => {
    const ask = window.requestAnimationFrame.bind(window);
    const forget = window.cancelAnimationFrame.bind(window);
    window.asked = 0;
    /** What was asked for and hasn't come yet: on a slow machine one picture can take longer than one looks. */
    window.owed = new Set();
    window.requestAnimationFrame = (run) => {
      window.asked += 1;
      const id = ask((time) => {
        window.owed.delete(id);
        run(time);
      });
      window.owed.add(id);
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      window.owed.delete(id);
      forget(id);
    };
    const later = window.setTimeout.bind(window);
    window.timed = 0;
    window.setTimeout = (...given) => {
      if (given[1] === without) return 0;
      window.timed += 1;
      return later(...given);
    };
    // What each page in the phone was when it was there: the page to play with, or the whole one.
    window.addEventListener("DOMContentLoaded", () => (window.booted = `${location.pathname} ${document.documentElement.dataset.play === undefined ? "whole" : "play"}`), { once: true });
  };

  /** A browser that draws no body: the light frame is all there is of the phone. */
  const withoutWebgl = (page) =>
    page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /^webgl/.test(kind) ? null : real.call(this, kind, ...rest); };
      if (window.OffscreenCanvas) OffscreenCanvas.prototype.getContext = () => null;
    });

  /** How far the light phone reaches out of the place kept for it, and whether its button is what one meets where it is. */
  const standsClear = (frame) => {
    const w = frame === undefined ? window : document.querySelector(frame).contentWindow;
    const [place, phone, turn] = [".light", "#light", "#turn"].map((q) => w.document.querySelector(q));
    turn.scrollIntoView({ block: "center", behavior: "instant" });
    const [a, b, t] = [place, phone, turn].map((e) => e.getBoundingClientRect());
    return { over: Math.max(a.left - b.left, b.right - a.right, a.top - b.top, b.bottom - a.bottom), free: turn.contains(w.document.elementFromPoint(t.x + t.width / 2, t.y + t.height / 2)), place: [a.width, a.height], phone: [b.width, b.height] };
  };

  /** A page with the helpers every part needs. */
  async function visit({ width = 1440, height = 900, cuts = null, glints = false, ...options } = {}, before = () => {}) {
    const context = await browser.newContext({ viewport: { width, height }, colorScheme: "dark", ...options });
    const page = await context.newPage();
    // Looked at by the clock: a page the browser calls hidden, as Firefox does on a virtual screen, may ask for no picture.
    const { waitForFunction, waitForSelector } = page;
    page.waitForFunction = (run, arg, { timeout = 30000, ...more } = {}) => waitForFunction.call(page, run, arg, { polling: 100, ...more, timeout: timeout * PACE });
    page.waitForSelector = (selector, { timeout = 30000, ...more } = {}) => waitForSelector.call(page, selector, { ...more, timeout: timeout * PACE });
    const errors = [];
    /**
     * Firefox's own word about its fade from page to page, where it calls the one that goes hidden: the next is there all the
     * same. It may say so once for each document, this one's or the one's in the phone, that has a fade and is hidden, which
     * the document tells itself. The word comes a moment later, when the next one is there already.
     */
    const OWN = /^(\[JavaScript Error: ")?(InvalidStateError: )?Skipped ViewTransition due to document being hidden("\])?$/;
    let hidden = 0;
    if (engine === "firefox" && options.javaScriptEnabled !== false) {
      await page.exposeBinding("fadesHidden", () => void (hidden += 1));
      await page.addInitScript(() => {
        let fades = false;
        const tell = () => { if (!fades || !document.hidden) return; fades = false; void window.fadesHidden(); };
        for (const type of ["pageswap", "pagereveal"]) addEventListener(type, ({ viewTransition }) => { fades = Boolean(viewTransition); tell(); });
        document.addEventListener("visibilitychange", tell);
      });
    }
    /** WebKit writes down by itself that a page out of reach can't be read, which is how the library's bridge finds out. */
    const FOREIGN = /^Blocked a frame with origin "[^"]+" from accessing a frame with origin "null"/;
    const heard = (text) => (OWN.test(text) && hidden > 0 && (hidden -= 1) >= 0) || (engine === "webkit" && FOREIGN.test(text)) || errors.push(text);
    page.on("pageerror", (error) => heard(error.message));
    page.on("console", (message) => {
      // What the browser says of a file that a check cuts off by itself; an exception of the page is never one of these.
      if (message.type() === "error" && cuts !== null && cuts.test(message.location().url) && /^(Failed to load resource|Loading (failed|module)|Load failed|Cross-Origin Request Blocked)/.test(message.text())) return;
      if (message.type() === "error") heard(message.text());
    });
    if (options.javaScriptEnabled !== false) await page.addInitScript(counting, glints ? null : GLINT);
    await before(page);
    /** Waits for something to come to its end: a slow machine gets more time for it. */
    const pause = (ms) => page.waitForTimeout(ms * PACE);
    /** The time between two moves of a hand, or in which something has to be there: the same on every machine. */
    const beat = (ms) => page.waitForTimeout(ms);
    const inner = page.frameLocator("#phone iframe");
    const at = (view) => page.waitForFunction((v) => document.documentElement.dataset.view === v && document.documentElement.dataset.moving === undefined, view, { timeout: 15000 });
    const go = async (view, wait = true) => {
      await page.locator(`#view [role="radio"]`).nth(view === "mobile" ? 1 : 0).click();
      if (wait) {
        await at(view);
        await pause(1300);
        await quiet();
      }
    };
    /**
     * Until nothing asks for another picture and none is on its way, which a slow computer takes longer to come to. A page
     * that never comes to rest fails here, wherever it is waited for.
     */
    const quiet = async () => {
      const owed = () => page.evaluate(() => window.owed.size + (document.querySelector("#phone iframe")?.contentWindow?.owed?.size ?? 0));
      for (let i = 0; i < 40 * PACE; i += 1) if ((await busy(250)).every((n) => n === 0) && (await owed()) === 0) return true;
      say("the page comes to rest", false, [new URL(page.url()).pathname, await busy(250), await owed()]);
      return false;
    };
    /** It comes to rest in some seconds, and stays there. */
    const rests = async () => [await quiet(), ...(await busy())].join();
    const draw = (weight) => page.locator(`#depth [role="radio"]`).nth(weight === "3d" ? 1 : 0).click();
    /** The same, and it is there. */
    const drawn = async (weight) => {
      await draw(weight);
      await page.waitForFunction((w) => document.querySelector("#phone").dataset.phoneSimWeight === w, weight, { timeout: 20000 });
      await pause(1700);
      await quiet();
    };
    const hold = async (word) => {
      await page.locator("#postures").getByText(word, { exact: true }).click();
      await pause(1700);
      await quiet();
    };
    const model = async (id) => {
      await page.click(`[data-model="${id}"]`);
      await pause(1900);
      await quiet();
    };
    const shot = (name) => (SHOTS ? page.screenshot({ path: join(SHOTS, `${engine}-${name}.png`) }) : undefined);
    /** The page in the phone is there, and the phone has its body. */
    const ready = async () => {
      await page.waitForSelector("#phone iframe[data-here]", { state: "attached", timeout: 20000 });
      await page.waitForFunction(() => document.querySelector("#phone").dataset.phoneSimWeight === "3d", undefined, { timeout: 20000 }).catch(async () => {
        // Which of them it is: no WebGL2 here, a page the browser calls hidden, or a fault of ours.
        throw new Error(`no 3D body: ${JSON.stringify([await page.evaluate(() => ({ hidden: document.hidden, weight: document.querySelector("#phone").dataset.phoneSimWeight ?? null, dimmed: document.querySelector('#depth [aria-disabled="true"]')?.textContent ?? null, webgl2: document.createElement("canvas").getContext("webgl2") !== null, asked: window.asked })), errors])}`);
      });
      await pause(1600);
      await quiet();
    };
    /** What the page in the phone is, and how the phone is held. */
    const seen = () =>
      page.evaluate(() => {
        const w = document.querySelector("#phone iframe").contentWindow;
        const d = w.document;
        const css = w.getComputedStyle(d.documentElement);
        const edge = (name) => parseFloat(css.getPropertyValue(`--phone-sim-safe-${name}`));
        return {
          path: w.location.pathname, spot: w.sitePage.spot().id, y: Math.round(w.scrollY), count: d.querySelector("#count .n")?.textContent, width: w.innerWidth,
          over: d.documentElement.scrollWidth - w.innerWidth, same: w.stillHere === true, top: edge("top"), left: edge("left"),
          weight: document.querySelector("#phone").dataset.phoneSimWeight,
          held: document.querySelector('#postures [aria-checked="true"]')?.textContent ?? null,
          waiting: [...document.querySelectorAll('#postures [aria-disabled="true"]')].map((b) => b.textContent).join(),
          address: location.pathname, view: document.documentElement.dataset.view,
        };
      });
    /** Boxes to half a pixel, in words. */
    const boxes = (q) =>
      page.evaluate((s) => [...document.querySelectorAll(s)].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 2) / 2).join(","); }).join(" "), q);
    /** Nothing of the page in the phone is cut off at its sides. The page clips what sticks out, so its scroll width can't tell. */
    const cut = () =>
      page.evaluate(() => {
        const w = document.querySelector("#phone iframe").contentWindow;
        const scrolls = (e) => { for (let p = e.parentElement; p && p.id !== "content"; p = p.parentElement) if (/auto|scroll/.test(w.getComputedStyle(p).overflowX)) return true; return false; };
        return [...w.document.querySelectorAll("#site *")]
          .filter((e) => e.getClientRects().length && !e.closest(".panes, phone-sim, [data-phone-sim]") && !scrolls(e) && ((r) => r.width > 1 && (r.left < -0.5 || r.right > w.innerWidth + 0.5))(e.getBoundingClientRect()))
          .map((e) => `${e.tagName}.${e.className}`).slice(0, 4);
      });
    /** What was scrolled that should never be: the glass, the stage. */
    const slipped = () => page.evaluate(() => [document.querySelector("#stage"), ...document.querySelectorAll("#stage *")].filter((e) => e.scrollTop || e.scrollLeft).map((e) => `${e.tagName}#${e.id}.${e.className} ${e.scrollTop}`));
    /** How often a picture was asked for in `ms`, here and in the phone. */
    const busy = async (ms = 1000) => {
      const count = () => page.evaluate(() => [window.asked, document.querySelector("#phone iframe")?.contentWindow?.asked ?? 0]);
      const from = await count();
      await pause(ms);
      return (await count()).map((n, i) => n - from[i]);
    };
    return { context, page, errors, pause, beat, inner, at, go, draw, drawn, hold, model, shot, ready, seen, boxes, cut, slipped, busy, quiet, rests };
  }

  /* ---------- the home page and the way into the phone ---------- */
  if (PARTS.includes("home")) {
    const { context, page, errors, pause, beat, inner, at, go, draw, drawn, hold, model, shot, ready, seen, boxes, slipped, quiet, rests } = await visit();
    await page.goto(SITE);
    await ready();
    await shot("1-home");
    await page.evaluate(() => { document.querySelector("#phone iframe").contentWindow.stillHere = true; });
    const start = await seen();
    const switches = await boxes("#switches, #switches [role=radio]");
    const told = () =>
      page.evaluate(() => {
        const d = document.querySelector("#phone iframe").contentWindow.document;
        const shown = (q) => [...d.querySelectorAll(q)].some((e) => e.getClientRects().length > 0);
        return { play: shown(".tiles"), words: shown("h1, h2"), menu: shown(".site-nav a"), stage: shown("#stage, #switches") };
      });
    const plays = '{"play":true,"words":false,"menu":false,"stage":false}';
    say("beside the words the phone shows the page to play with, not the site again", JSON.stringify(await told()) === plays && start.width === 402 && start.over <= 0 && start.top > 40, [await told(), start]);
    const still1 = await rests();
    say("nothing runs while nothing moves", still1 === "true,0,0", still1);
    await inner.locator('[data-option="status-bar"]').click();
    await pause(500);
    say("its switches reach the frame", (await page.evaluate(() => document.querySelector("#phone").getAttribute("status-bar"))) === "false");
    await inner.locator('[data-option="status-bar"]').click();
    await pause(300);

    // The keyboard, which is made when a field first asks for it, and the push it gives the page.
    const typing = () =>
      page.evaluate(() => {
        const w = document.querySelector("#phone iframe").contentWindow, d = w.document, f = d.querySelector("#mark"), k = document.querySelector("[data-phone-sim-keyboard]"), r = f.getBoundingClientRect();
        return { open: k?.hasAttribute("data-open") ?? false, value: f.value, focused: d.activeElement === f, bottom: Math.round(r.bottom), sight: w.innerHeight - (k?.offsetHeight ?? 0), y: Math.round(d.scrollingElement.scrollTop), room: d.documentElement.style.getPropertyValue("--phone-sim-keyboard-height") };
      });
    const key = (k) => page.locator(`[data-phone-sim-keyboard] [data-k="${k}"]`);
    const untyped = await typing();
    await inner.locator("#mark").click();
    await pause(900);
    let typed = await typing();
    for (let i = 0; i < 20 && typed.bottom >= typed.sight; i += 1) { await pause(200); typed = await typing(); }
    await shot("k-1-open");
    say("a tapped field brings the keyboard, and the page moves up so that it stays in sight", !untyped.open && untyped.bottom > typed.sight && typed.open && typed.focused && typed.bottom < typed.sight && typed.y > 40, [untyped, typed]);
    for (const k of ["back", "shift", "x", "y"]) {
      await key(k).click();
      await beat(40);
    }
    say("its keys type in the field, which keeps the focus", (await typing()).value === "phone-siXy" && (await typing()).focused, await typing());
    const g = await key("g").boundingBox();
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    await beat(120);
    await shot("k-2-pressed");
    await page.mouse.move(g.x - 400, g.y - 500);
    await page.mouse.up();
    await key("numbers").click();
    await pause(100);
    await page.keyboard.type("z");
    await pause(60);
    say("the real keyboard goes on typing too", (await typing()).value.endsWith("z"), await typing());
    await key("enter").click();
    await pause(900);
    const shut = await typing();
    say("done closes it, and the page comes back down", !shut.open && !shut.focused && shut.y === untyped.y && shut.room === "", shut);
    await inner.locator("#mark").click();
    await pause(700);
    await inner.locator(".play-title:visible").click();
    await pause(900);
    say("so does a tap beside the field", !(await typing()).open && (await typing()).room === "", await typing());
    await inner.locator("#mark").click();
    await pause(700);
    await page.keyboard.press("Escape");
    await pause(900);
    say("Escape puts the keyboard down first, and nothing else", !(await typing()).open && (await seen()).view === "desktop", [await typing(), await seen()]);
    await inner.locator(".play-title:visible").click();

    // The story: the phone is held as each part says.
    for (const [spot, held] of [["landscape", "On its side"], ["finger", "Front"], ["frameworks", null], ["yours", "Layers"]]) {
      await page.evaluate((s) => document.querySelector(`#site [data-spot="${s}"]`).scrollIntoView({ block: "center", behavior: "instant" }), spot);
      await pause(1700);
      await shot(`2-story-${spot}`);
      say(`the story holds the phone: ${spot}`, (await seen()).held === held, await seen());
    }
    await page.click("#count");
    await page.click("#count");

    // Into the phone, from the middle of the page.
    await go("mobile", false);
    for (let i = 1; engine === "chromium" && SHOTS && i <= 4; i += 1) {
      await beat(i === 1 ? 250 : 90);
      await shot(`3-into-${i}`);
    }
    await at("mobile");
    await pause(1300);
    await shot("4-mobile");
    const inside = await seen();
    say("the phone opens at the words one was reading, with its state", inside.spot === "yours" && inside.count === "2" && inside.same, inside);
    say("in Mobile it is the site, with its words and menu, and no stage of its own", JSON.stringify(await told()) === '{"play":true,"words":true,"menu":true,"stage":false}', await told());
    say("and ready to use, not as the story held it", inside.held === "Upright", inside.held);
    const left = () => page.evaluate(() => [...document.querySelectorAll("#site, #site *")].filter((e) => getComputedStyle(e).visibility !== "hidden").map((e) => `${e.tagName}.${e.className}`).slice(0, 4));
    // The small phone further down fades its icons one within the other, which takes a slow machine longer.
    let rest = await left();
    for (let i = 0; i < 40 && rest.length > 0; i += 1) { await pause(250); rest = await left(); }
    say("only the controls are left around it", rest.length === 0, rest);
    say("the switches didn't move", (await boxes("#switches, #switches [role=radio]")) === switches, [switches, await boxes("#switches, #switches [role=radio]")]);
    const still2 = await rests();
    say("nothing runs in Mobile either", still2 === "true,0,0", still2);

    const box = await page.locator("#phone iframe").boundingBox();
    const [mx, my] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(mx, my);
    await page.mouse.down();
    for (let i = 1; i <= 12; i += 1) {
      await beat(16);
      await page.mouse.move(mx, my + i * 14);
    }
    await beat(150);
    await page.mouse.up();
    await pause(500);
    say("a drag on the glass scrolls the page", (await seen()).y < inside.y - 100, [inside.y, (await seen()).y]);

    await inner.locator(".brand-home").click();
    await pause(900);
    await inner.locator('.tile[data-finish="glacier"]').click();
    await pause(900);
    say("a finish picked in the page is the phone's and the room's", (await page.evaluate(() => [document.querySelector("#phone").getAttribute("finish"), document.documentElement.dataset.colour].join())) === "glacier,glacier");
    const ring = page.getByRole("slider", { name: "Turn the phone" });
    const yaw = async () => Number(await ring.getAttribute("aria-valuenow"));
    await inner.locator("#over").click();
    await pause(1700);
    await quiet();
    await shot("5-back");
    say("Turn over shows the back", Math.abs(((await yaw()) % 360 + 360) % 360 - 207) < 4, await yaw());
    await hold("Upright");
    const nub = await page.locator('[data-phone-sim-part="nub"]').boundingBox();
    const from = await yaw();
    await page.mouse.move(nub.x + nub.width / 2, nub.y - 14);
    await page.mouse.down();
    for (let i = 1; i <= 12; i += 1) {
      await beat(16);
      await page.mouse.move(nub.x + nub.width / 2 + i * 9, nub.y - 14);
    }
    const turned = await yaw();
    await beat(120);
    await page.mouse.up();
    await pause(900);
    say("the ring turns the phone", turned - from > 20, [from, turned]);
    await hold("On its side");
    await shot("5-side");
    const side = await page.evaluate(() => { const w = document.querySelector("#phone iframe").contentWindow; return Math.round([...w.document.querySelectorAll("h1")].find((h) => h.getClientRects().length).getBoundingClientRect().left); });
    say("on its side the page keeps clear of the camera", (await seen()).left > 40 && side >= (await seen()).left && (await seen()).top < 40, [side, await seen()]);
    await hold("Upright");

    // 2D and back.
    const around = "#switches [role=radio], #postures [role=radio], .dots-bay, #models, #tilt [role=slider]";
    const still = await boxes(around);
    await drawn("light");
    await shot("6-2d");
    const plain = await seen();
    say("2D is the light frame around the same page", plain.weight === "light" && plain.held === "Front" && plain.waiting === "Upright,Layers" && (await page.evaluate(() => [...document.querySelectorAll("#place canvas")].filter((e) => e.getClientRects().length > 0).length)) === 0, plain);
    say("and no control moved", (await boxes(around)) === still, [still, await boxes(around)]);
    await drawn("3d");
    say("3D comes back as it was", (await seen()).weight === "3d" && (await seen()).held === "Upright", await seen());
    await draw("light");
    await beat(150);
    await drawn("3d");
    say("changing one's mind on the way ends in 3D", (await seen()).weight === "3d", await seen());

    // The light phone on the page, in the phone.
    const lite = () => page.evaluate(() => { const d = document.querySelector("#phone iframe").contentDocument, b = (q) => { const r = d.querySelector(q).getBoundingClientRect(); return [r.x, r.y + d.defaultView.scrollY, r.width, r.height].map((v) => Math.round(v * 2) / 2); }; return { phone: b("#light"), turn: b("#turn"), page: d.documentElement.scrollHeight }; });
    const bring = () => inner.locator("#light").evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }));
    await bring();
    await pause(500);
    say("what comes into view in the page moves neither the glass nor the stage", (await slipped()).length === 0, await slipped());
    const tall = await lite();
    const stands = await page.evaluate(standsClear, "#phone iframe");
    say("the light phone keeps to its place, and its button is free", stands.over <= 1 && stands.free, stands);
    await inner.locator("#turn").click();
    await pause(900);
    await bring();
    await pause(200);
    await shot("7-light-side");
    const lies = await lite();
    say("the light phone fits on its side, turns about its middle, and its button stays put", lies.phone[2] > lies.phone[3] * 1.8 && Math.abs(tall.phone[0] + tall.phone[2] / 2 - lies.phone[0] - lies.phone[2] / 2) < 1 && Math.abs(tall.phone[1] + tall.phone[3] / 2 - lies.phone[1] - lies.phone[3] / 2) < 1 && tall.turn.join() === lies.turn.join() && tall.page === lies.page, [tall, lies]);
    await inner.locator("#turn").click();
    await pause(700);

    // Back, by Escape from inside the page, and half way and round.
    await page.evaluate(() => document.querySelector("#phone iframe").contentWindow.scrollTo({ top: 0, behavior: "instant" }));
    await inner.locator("h1:visible").click();
    await page.keyboard.press("Escape");
    if (engine === "chromium") {
      await beat(520);
      await shot("8-out");
    }
    await at("desktop");
    await pause(1300);
    await shot("9-home-again");
    const whole = () => page.evaluate(() => [document.documentElement.dataset.view, getComputedStyle(document.querySelector("#site")).visibility, [...document.querySelectorAll("#site .col")].filter((c) => c.style.transform || c.style.opacity).length, getComputedStyle(document.documentElement).overflowY, document.querySelector("#site").inert].join());
    say("Escape brings the desktop back, whole", (await whole()) === "desktop,visible,0,visible,false", await whole());
    say("and the focus is on the switch", (await page.evaluate(() => document.activeElement?.closest("#view") !== null && document.activeElement?.textContent)) === "Desktop");
    say("and the phone its page to play with", JSON.stringify(await told()) === plays, await told());
    await go("mobile", false);
    await beat(420);
    const midway = await page.evaluate(() => document.documentElement.dataset.moving !== undefined);
    await go("desktop", false);
    say("it can be turned round before it is there", midway);
    await at("desktop");
    say("turned round half way it ends on the desktop", (await whole()) === "desktop,visible,0,visible,false", await whole());

    // On the desktop: a foldable beside the words, and the finish on the next page.
    await model("iphone-duo");
    await shot("d-home-duo");
    await model("iphone-18-pro");
    await page.locator("#site .site-nav a").first().click();
    await page.waitForURL("**/docs/");
    await pause(900);
    say("the next page has the finish picked before", (await page.evaluate(() => document.documentElement.dataset.colour)) === "glacier");
    await shot("a-docs");
    say("no errors", errors.length === 0, errors.slice(0, 5));
    await context.close();
  }

  /* ---------- every phone, however held ---------- */
  if (PARTS.includes("phones")) {
    const { context, page, errors, pause, inner, go, drawn, hold, model, shot, ready, seen, cut, slipped } = await visit();
    await page.goto(SITE);
    await ready();
    await go("mobile");
    const above = await page.locator("#switches").boundingBox();
    const room = async () => { const b = await page.locator("#phone").boundingBox(); const k = await page.evaluate(() => parseFloat(document.querySelector("#stage").style.getPropertyValue("--k"))); return { k, top: Math.round(b.y), low: Math.round(b.y + b.height), left: Math.round(b.x), right: Math.round(b.x + b.width) }; };
    const fits = (r) => r.top > 8 && r.low < 830 && r.left > 200 && r.right < 1190 && (r.right < above.x || r.top > above.y + above.height);
    const all = {};
    all.first = await room();
    await hold("On its side");
    all.side = await room();
    await shot("p-side");
    say("nothing is cut off on its side", (await cut()).length === 0 && (await slipped()).length === 0, [await cut(), await slipped()]);
    await model("iphone-duo");
    for (const word of ["Open", "Upright", "Half open", "Laptop", "Standing", "Closed"]) {
      await hold(word);
      all[word] = await room();
      await shot(`p-duo-${word.toLowerCase().replace(" ", "-")}`);
      say(`the foldable, ${word.toLowerCase()}: the page is whole`, (await cut()).length === 0 && (await seen()).held === word, [await cut(), await seen()]);
      const list = await page.evaluate(() => { const e = document.querySelector(".other-half"); return [e.scrollHeight, e.clientHeight]; });
      if (/Half|Laptop/.test(word)) say(`the foldable, ${word.toLowerCase()}: so is the list of pages`, list[0] <= list[1], list);
    }
    say("a page at its top stays there, however the phone is held", (await seen()).y === 0, await seen());
    await hold("Half open");
    await page.locator(".other-half").getByText("3D phone").click();
    await page.waitForFunction(() => location.pathname === "/docs/3d/");
    await pause(900);
    await shot("p-duo-pages");
    say("a page picked on the other half opens on the first", (await seen()).path === "/docs/3d/" && (await page.locator('.other-half [aria-current="page"]').textContent()) === "3D phone", await seen());
    await page.locator(".other-half").getByText("Home").click();
    await page.waitForFunction(() => location.pathname === "/");
    await pause(900);
    const fold = page.getByRole("slider", { name: "Fold" });
    await fold.focus();
    for (let i = 0; i < 4; i += 1) await page.keyboard.press("ArrowUp");
    await pause(1200);
    say("the fold's arc folds it by keys", Number(await fold.getAttribute("aria-valuenow")) > 125, await fold.getAttribute("aria-valuenow"));
    await drawn("light");
    await shot("p-duo-2d");
    say("the foldable in 2D", (await seen()).weight === "light", await seen());
    await drawn("3d");
    for (const id of ["iphone-18-pro-max", "iphone-air", "android", "iphone-18-pro"]) {
      await model(id);
      await hold("Upright");
      all[id] = await room();
      await shot(`p-${id}`);
    }
    say("each phone stands whole in the window", Object.values(all).every(fits), all);
    say("a phone on its side is shown larger, and the first one comes back as it was", all.side.k > all.first.k * 1.15 && Math.abs(all["iphone-18-pro"].k - all.first.k) < 0.002, all);
    await inner.locator("h1:visible").waitFor();
    say("no errors", errors.length === 0, errors.slice(0, 5));
    await context.close();
  }

  /* ---------- the torch on the back: a tap lights it, the pointer makes it blink, and it lights the wall ---------- */
  if (PARTS.includes("torch")) {
    for (const calm of [false, true]) {
      const { context, page, errors, pause, beat, inner, go, hold, shot, ready, drawn, quiet } = await visit(calm ? { reducedMotion: "reduce" } : {});
      await page.goto(SITE);
      await ready();
      await go("mobile");
      const back = async () => {
        await inner.locator("#over").evaluate((button) => button.click());
        await pause(1700);
        await quiet();
      };
      const pool = () => page.evaluate(() => Number(document.querySelector(".pool").style.opacity || 0));
      /** Over the torch the library shows a hand. */
      const find = async () => {
        const box = await page.locator("#phone").boundingBox();
        for (let y = box.y + 20; y < box.y + 200; y += 12) for (let x = box.x + 10; x < box.x + box.width; x += 12) {
          await page.mouse.move(x, y);
          if (await page.evaluate(() => [...document.querySelectorAll("#place *")].some((e) => e.style?.cursor === "pointer"))) return [x + 4, y + 4];
        }
        return null;
      };
      /** How bright the picture of the body is around a point, once a frame. */
      const record = ([x, y], ms) =>
        page.evaluate(([px, py, time]) => new Promise((ready) => {
          const canvas = document.querySelector('[data-phone-sim-3d="body"]');
          const got = [];
          const from = performance.now();
          const look = () => {
            const box = canvas.getBoundingClientRect();
            const k = canvas.width / box.width;
            const { data } = canvas.getContext("2d").getImageData((px - box.left) * k - 8, (py - box.top) * k - 8, 16, 16);
            got.push(data.reduce((sum, v, i) => (i % 4 === 3 ? sum : sum + v), 0) / (data.length * 0.75));
            if (performance.now() - from < time) setTimeout(look, 8);
            else ready(got);
          };
          look();
        }), [x, y, ms]);
      const press = async ([x, y]) => {
        await page.mouse.move(x, y);
        await beat(60);
        await page.mouse.down();
        await beat(50);
        await page.mouse.up();
        await pause(900);
        await quiet(); // the soft light goes by the pictures, and takes a slow machine longer
      };
      const name = calm ? "torch, less motion" : "torch";
      await back();
      const at = await find();
      say(`${name}: the pointer finds it on the back`, at !== null);
      if (at !== null) {
        await page.mouse.move(200, 800);
        await pause(1200);
        await quiet(); // a slow machine may still draw the blink of the search
        const dark = (await record(at, 50))[0];
        const watch = record(at, 1600 * PACE); // to its end, which a slow machine comes to later
        await page.mouse.move(at[0], at[1]);
        await page.mouse.move(at[0] + 1, at[1]);
        const seen = await watch;
        // A blink is some 90 ms long: it takes a machine that draws more often than that, while it blinks, to see three of them.
        const rate = seen.length / (1.6 * PACE);
        const rise = Math.max(...seen) - dark;
        /** Ups that follow a down: by a third and two thirds of the way, so a wobble is none. */
        let [ups, high] = [0, false];
        for (const v of seen) {
          if (!high && v > dark + rise * 0.66) [ups, high] = [ups + 1, true];
          else if (high && v < dark + rise * 0.33) high = false;
        }
        await quiet();
        if (calm) say(`${name}: it doesn't blink`, rise < 2, rise);
        else if (rate < 40) console.log(`     ${engine}: ${name}: ${Math.round(rate)} pictures a second are too few to count blinks`);
        else say(`${name}: under the pointer it blinks three times and is dark again`, rise > 4 && ups === 3 && Math.abs(seen.at(-1) - dark) < 2, { ups, rise, last: seen.at(-1) - dark });
        const again = await record(at, 500);
        say(`${name}: and not again while the pointer stays`, Math.max(...again) - dark < 2, Math.max(...again) - dark);
        // However fast one taps, and however often the mouse comes back, it never lights up more than three times in a second.
        const flashes = async (act) => {
          await page.evaluate(([px, py]) => {
            window.lights = [];
            const canvas = document.querySelector('[data-phone-sim-3d="body"]');
            const g = canvas.getContext("2d");
            // By a point of the window: the picture grows with the light.
            const see = () => { if (window.lights === null) return; const box = canvas.getBoundingClientRect(), k = canvas.width / box.width; window.lights.push([performance.now(), g.getImageData((px - box.left) * k - 8, (py - box.top) * k - 8, 16, 16).data.reduce((sum, v, i) => (i % 4 === 3 ? sum : sum + v), 0) / 768]); requestAnimationFrame(see); };
            see();
          }, at);
          await act();
          await pause(2200);
          // Until the light has been as it is for a while.
          await page.waitForFunction(() => { const now = performance.now(), late = window.lights.filter(([time]) => time > now - 1500).map(([, v]) => v); return late.length > 1 && Math.max(...late) - Math.min(...late) < 0.5; }, undefined, { timeout: 15000 }).catch(() => {});
          return page.evaluate((low) => {
            const all = window.lights;
            window.lights = null;
            const high = Math.max(...all.map(([, v]) => v));
            const rises = [];
            let up = false;
            for (const [time, v] of all) { const now = v > low + (high - low) * (up ? 0.33 : 0.66); if (now && !up && high - low > 4) rises.push(time); up = now; }
            return { most: Math.max(0, ...rises.map((from) => rises.filter((time) => time >= from && time < from + 1000).length)), all: rises.length, last: all.at(-1)[1] - low };
          }, dark);
        };
        const taps = await flashes(async () => { for (let i = 0; i < 30; i += 1) { await page.mouse.click(...at); await beat(40); } });
        const visits = await flashes(async () => { for (let i = 0; i < 30; i += 1) { await page.mouse.move(at[0] - 60, at[1] + 60); await beat(50); await page.mouse.move(...at); await beat(50); } });
        await page.mouse.move(200, 800);
        await pause(1300);
        say(`${name}: never more than three flashes in a second, by taps or by visits of the mouse`, taps.most <= 3 && (taps.all > 0 || calm) && visits.most <= 3 && (visits.all > 0) === !calm && Math.abs(taps.last) < 2, { taps, visits });
        await press(at);
        const lit = (await record(at, 50))[0];
        await shot(`t${calm ? "-calm" : ""}-1-lit`);
        say(`${name}: a click lights it, brighter than a blink`, lit - dark > (calm ? 10 : rise), [lit - dark, rise]);
        await hold("Upright");
        await shot(`t${calm ? "-calm" : ""}-2-wall`);
        say(`${name}: turned round, it lights the wall behind the phone`, (await pool()) > 0.6, await pool());
        await drawn("light");
        const flat = await pool();
        await drawn("3d");
        say(`${name}: in 2D its light is gone, and back with the body`, flat === 0 && (await pool()) > 0.6, [flat, await pool()]);
        await back();
        const there = await find();
        if (there !== null) await press(there);
        await hold("Upright");
        say(`${name}: a second click puts it out`, there !== null && (await pool()) === 0, [there, await pool()]);
      }
      say(`${name}: no errors`, errors.length === 0, errors.slice(0, 5));
      await context.close();
    }
  }

  /* ---------- every page in the phone; the address, back and forward, a reload, a deep link ---------- */
  if (PARTS.includes("routes")) {
    const { context, page, errors, pause, beat, inner, at, go, hold, shot, ready, seen, cut, slipped } = await visit({ hasTouch: false });
    await page.goto(SITE);
    await ready();
    await go("mobile");
    for (const path of ROUTES) {
      await page.evaluate((to) => { document.querySelector("#phone iframe").contentWindow.location.assign(to); }, path);
      await page.waitForFunction((to) => { const w = document.querySelector("#phone iframe").contentWindow; return location.pathname === to && w.location.pathname === to && w.sitePage && document.title === w.document.title; }, path, { timeout: 15000 });
      await pause(700);
      const now = await seen();
      const parts = await cut();
      say(`in the phone: ${path}`, now.view === "mobile" && now.over <= 0 && now.top > 40 && parts.length === 0, [now, parts]);
      await shot(`r${path.replace(/\//g, "-")}`);
    }
    await page.evaluate(() => { document.querySelector("#phone iframe").contentWindow.location.assign("/"); });
    await page.waitForFunction(() => location.pathname === "/");
    await pause(600);
    const arrived = (path) => page.waitForFunction((to) => location.pathname === to && document.querySelector("#phone iframe").contentWindow.sitePage !== undefined && document.querySelector("#phone iframe").contentWindow.location.pathname === to, path, { timeout: 15000 }).then(() => pause(500), () => {});
    await inner.locator(".site-nav a").first().click();
    await arrived("/docs/");
    await inner.locator('.menu a[href="/docs/phones/"]').click();
    await arrived("/docs/phones/");
    say("a link in the phone stays in it, and the address follows", (await seen()).path === "/docs/phones/" && (await seen()).address === "/docs/phones/", await seen());
    await page.goBack();
    await arrived("/docs/");
    say("back goes back in the phone", (await seen()).path === "/docs/" && (await seen()).view === "mobile", await seen());
    await page.goForward();
    await arrived("/docs/phones/");
    say("and forward again", (await seen()).path === "/docs/phones/" && (await seen()).view === "mobile", await seen());

    // A reload in the middle of a page, with a finish and a posture of one's own.
    await page.click('.dot[data-finish="navy"]');
    // A wheel first: a script's own scrolling is nobody's hand.
    await page.evaluate(() => { const w = document.querySelector("#phone iframe").contentWindow; w.dispatchEvent(new w.WheelEvent("wheel")); w.scrollTo({ top: w.document.querySelector("#fit-the-frame-to-its-space").getBoundingClientRect().top + w.scrollY, behavior: "instant" }); });
    await pause(400);
    const upright = (await seen()).spot;
    await hold("On its side");
    say("turned on its side, the page stays where one was reading", (await seen()).spot === upright && upright === "fit-the-frame-to-its-space", [upright, await seen()]);
    await page.evaluate(() => { const w = document.querySelector("#phone iframe").contentWindow; w.dispatchEvent(new w.WheelEvent("wheel")); w.scrollTo({ top: w.document.querySelector("#landscape").getBoundingClientRect().top + w.scrollY - 60, behavior: "instant" }); });
    await pause(300);
    const was = await seen();
    await page.reload();
    const early = await page.evaluate(() => [document.documentElement.dataset.view, getComputedStyle(document.querySelector("#site")).visibility].join());
    await ready();
    await shot("b-reloaded");
    const now = await seen();
    say("a reload comes back to the phone, at once", early === "mobile,hidden", early);
    say("on the same page, at the same place, held the same way, in the same colour", now.path === was.path && now.spot === was.spot && now.held === was.held && (await page.evaluate(() => document.documentElement.dataset.colour)) === "navy" && (await slipped()).length === 0, [was, now]);

    // Out of the phone on a page of its own.
    await go("desktop", false);
    await page.waitForFunction(() => document.querySelector("#phone iframe") === null || getComputedStyle(document.querySelector("#stage")).visibility === "hidden", undefined, { timeout: 15000 });
    await pause(1300);
    const out = await page.evaluate(() => ({ path: location.pathname, view: document.documentElement.dataset.view ?? "desktop", spot: window.sitePage.spot().id, site: getComputedStyle(document.querySelector("#site")).opacity }));
    await shot("b-out-on-docs");
    say("the desktop shows that page, where one was reading", out.path === "/docs/phones/" && out.view === "desktop" && out.spot === was.spot && out.site === "1", out);

    // A deep link, into the phone and out again. A page with a phone of its own beside the text has the 3D file for that one.
    const before = [];
    for (const [path, files] of [["/docs/", "stage|phone-3d"], ["/docs/3d/#fold-a-phone", "stage"]]) {
      await page.goto(SITE + path);
      await page.waitForSelector("#switches[data-ready]");
      await pause(500);
      before.push(await page.evaluate((of) => [document.querySelectorAll("#phone iframe").length, getComputedStyle(document.querySelector("#stage")).visibility, performance.getEntriesByType("resource").filter((r) => new RegExp(`/(${of})\\.`).test(r.name)).length].join(), files));
    }
    say("a reading page loads no phone until it is asked for", before.every((one) => one === "0,hidden,0"), before);
    await go("mobile", false);
    if (engine === "chromium") {
      await beat(700);
      await shot("c-docs-into");
    }
    await at("mobile");
    await ready();
    await shot("c-docs-mobile");
    say("a deep link opens in the phone where one was reading", (await seen()).path === "/docs/3d/" && (await seen()).spot === "fold-a-phone", await seen());
    await page.keyboard.press("Escape");
    await at("desktop");
    await pause(400);
    const back = await page.evaluate(() => [window.sitePage.spot().id, getComputedStyle(document.querySelector("#site")).visibility, document.querySelector("#site").style.opacity, location.hash].join());
    say("and Escape leads back there", back === "fold-a-phone,visible,,#fold-a-phone", back);

    // A light page in the phone.
    await page.emulateMedia({ colorScheme: "light" });
    await go("mobile");
    await shot("c-docs-light");
    const ink = () => page.evaluate(() => [document.querySelector("#phone").getAttribute("surface"), document.querySelector("#phone iframe").contentWindow.sitePage.dark()].join());
    say("on a light page the status bar is dark", (await ink()) === "light,false", await ink());
    say("no errors", errors.length === 0, errors.slice(0, 5));
    await context.close();

    // From the home page, which is dark in any case: the pages in the phone are as the system wishes all the same.
    {
      const day = await visit({ colorScheme: "light" });
      const said = () => day.page.evaluate(() => { const f = document.querySelector("#phone iframe"); return [f.contentWindow.location.pathname, f.contentWindow.sitePage.dark() ? "dark" : "light", document.querySelector("#phone").getAttribute("surface")].join(); });
      await day.page.goto(SITE);
      await day.ready();
      await day.go("mobile");
      const first = await said();
      await day.shot("c-day-home");
      await day.inner.locator('.site-nav a[href="/docs/"]').click();
      await day.page.waitForFunction(() => document.querySelector("#phone iframe").contentWindow.sitePage?.home === false);
      await day.pause(900);
      await day.shot("c-day-docs");
      say("from the dark home page a light system's pages come light in the phone", first === "/,dark,dark" && (await said()) === "/docs/,light,light", [first, await said()]);
      await day.context.close();
    }

    // By keys alone.
    const keys = await visit();
    await keys.page.goto(SITE);
    await keys.ready();
    const focus = () => keys.page.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 24) ?? "");
    const tab = engine === "webkit" ? "Alt+Tab" : "Tab";
    for (let i = 0; i < 4 && (await focus()) !== "Desktop"; i += 1) await keys.page.keyboard.press(tab);
    say("the view's switch is reached by Tab", (await focus()) === "Desktop", await focus());
    await keys.page.keyboard.press("ArrowRight");
    await keys.at("mobile");
    await keys.pause(1300);
    say("an arrow key goes into the phone, and the focus stays on the switch", (await focus()) === "Mobile" && (await keys.seen()).view === "mobile", await focus());
    let reached = "";
    for (let i = 0; i < 40 && reached !== "IFRAME"; i += 1) {
      await keys.page.keyboard.press(tab);
      reached = await keys.page.evaluate(() => document.activeElement?.tagName ?? "");
    }
    say("Tab goes on into the page in the phone", reached === "IFRAME", reached);
    await keys.page.keyboard.press("Escape");
    await keys.at("desktop");
    say("Escape comes back from there", (await focus()) === "Desktop", await focus());
    await keys.context.close();
  }

  /* ---------- what answers to the hand: the tilt and the ring hold at the centre and tick once ---------- */
  if (PARTS.includes("feel")) {
    const { context, page, errors, pause, beat, go, hold, ready } = await visit({}, (p) =>
      p.addInitScript(() => {
        window.ticks = [];
        Object.defineProperty(Navigator.prototype, "vibrate", { configurable: true, value: (ms) => { window.ticks.push(ms); return true; } });
      }));
    await page.goto(SITE);
    await ready();
    await go("mobile");
    await hold("Upright");
    const ticks = () => page.evaluate(() => window.ticks.splice(0));
    const middle = async (q) => { const b = await page.locator(q).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    /** Where the tilt's bead is, in degrees about its circle: 0 is the middle. */
    const bead = () => page.evaluate(() => parseFloat(document.querySelector('#tilt [data-phone-sim-part="bead"]').style.rotate) || 0);
    let [x, y] = await middle('#tilt [data-phone-sim-part="bead"]');
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 50; i += 1) { await page.mouse.move(x, y - i); await beat(8); }
    await beat(120);
    await page.mouse.up();
    await pause(900);
    await ticks();
    [x, y] = await middle('#tilt [data-phone-sim-part="bead"]');
    await page.mouse.move(x, y);
    await page.mouse.down();
    const beads = [];
    for (let i = 1; i <= 100; i += 1) { await page.mouse.move(x, y + i); await beat(9); beads.push(await bead()); }
    const told = await ticks();
    await page.mouse.up();
    await pause(900);
    const still = beads.filter((v) => Math.abs(v) < 0.02).length;
    say("the tilt holds at the middle for some px, and ticks once", still >= 8 && still <= 18 && told.length === 1, { still, told, from: beads[0], to: beads.at(-1) });
    await hold("Upright");
    await ticks();
    const ring = page.getByRole("slider", { name: "Turn the phone" });
    const [nx, ny] = await middle('[data-phone-sim-part="nub"]');
    await page.mouse.move(nx, ny - 14);
    await page.mouse.down();
    const yaws = [];
    for (let i = 1; i <= 130; i += 1) { await page.mouse.move(nx + i, ny - 14); await beat(9); yaws.push(Number(await ring.getAttribute("aria-valuenow"))); }
    await beat(150);
    const rung = await ticks();
    await page.mouse.up();
    await pause(900);
    say("the ring holds at the front, and ticks once", yaws.filter((v) => v === 0).length >= 5 && rung.length === 1, { zero: yaws.filter((v) => v === 0).length, rung, from: yaws[0], to: yaws.at(-1) });
    await ticks();
    for (const word of ["On its side", "Front", "Upright"]) await hold(word);
    const none = await ticks();
    say("a posture picked from the shelf ticks nothing", none.length === 0, none);
    say("no errors", errors.length === 0, errors.slice(0, 5));
    await context.close();
  }

  /* ---------- what goes wrong: pages that don't come, ways that cross, another site around this one ---------- */
  const [faults, slow, weak] = ["faults", "slow-1", "slow-2"].map((part) => PARTS.includes(part));
  if (faults || slow || weak) {
    /** The page in the phone is the one to play with, and shown. */
    const plays = (page) => page.evaluate(() => { const f = document.querySelector("#phone iframe"); const d = f?.contentDocument; return [document.documentElement.dataset.view, location.pathname, f?.dataset.here !== undefined, d?.location.pathname, d?.documentElement.dataset.play !== undefined].join(); });
    const RIGHT = "desktop,/,true,/,true";
    /**
     * Back from a page one left the phone for. The history entry before it is the home page, which WebKit gives back as it was
     * a step earlier, in the Mobile view: that is right too, if the phone holds the whole page then and the switch says so.
     */
    const cameBack = async (page) => {
      const said = await page.locator("#view [aria-checked=true]").textContent();
      const state = await plays(page);
      return (state === RIGHT && said === "Desktop") || (engine === "webkit" && state === "mobile,/,true,/,false" && said === "Mobile");
    };
    const inPhone = (page) => (route) => (route.request().isNavigationRequest() && route.request().frame() !== page.mainFrame());

    // A page that is refused, and one that never answers.
    // Only Chromium tells of a refused one at once, by a page of its own; in the others it is the clock that runs out.
    for (const [name, answer] of faults ? [["is refused", (route) => route.abort()], ["never answers", () => {}]] : []) {
      const { context, page, pause, go, at, seen } = await visit();
      const mine = inPhone(page);
      await page.route("**/*", (route) => (mine(route) ? answer(route) : route.continue()));
      await page.goto(SITE);
      await page.waitForSelector("#switches[data-ready]");
      await go("mobile", false);
      const word = await page.waitForFunction(() => (document.querySelector('[role="status"].notice[data-on]')?.textContent.length ?? 0) > 10, undefined, { timeout: 45000 }).then(() => true, () => false);
      await at("desktop").catch(() => {});
      const state = await page.evaluate(() => [document.documentElement.dataset.view, document.documentElement.dataset.moving === undefined, document.querySelector("#site").inert, getComputedStyle(document.querySelector("#site")).visibility].join());
      say(`a page that ${name}: one is back on the Desktop, and a word says why`, word && state === "desktop,true,false,visible", [word, state]);
      await page.setViewportSize({ width: 700, height: 800 });
      const loose = await page.evaluate(() => document.querySelector(".notice").getClientRects().length);
      await page.setViewportSize({ width: 1440, height: 900 });
      say(`a page that ${name}: the word is not left over in a small window`, loose === 0, loose);
      const timed = () => page.evaluate(() => window.timed);
      const from = await timed();
      await pause(1000);
      say(`a page that ${name}: nothing goes on asking for it`, (await timed()) - from <= 2, (await timed()) - from);
      await page.unroute("**/*");
      await go("mobile", false);
      const again = await at("mobile").then(() => page.waitForSelector("#phone iframe[data-here]", { state: "attached", timeout: 8000 })).then(async () => { await pause(600); return seen(); }).catch((error) => error.message.split("\n")[0]);
      say(`a page that ${name}: the next wish tries again`, again.view === "mobile" && again.path === "/", again);
      const gone = await page.waitForFunction(() => document.querySelector(".notice").textContent === "", undefined, { timeout: 20000 }).then(() => true, () => false);
      say(`a page that ${name}: the word goes when it has faded`, gone);
      await context.close();
    }

    // Another site around this one.
    if (faults) {
      const { context, page, pause } = await visit();
      const got = (await page.goto(SITE)).headers();
      say("the headers keep other sites from framing this one", /^frame-ancestors 'self'(;|$)/.test(got["content-security-policy"]) && got["x-frame-options"] === "SAMEORIGIN" && got["x-content-type-options"] === "nosniff" && got["referrer-policy"] === "strict-origin-when-cross-origin", got);
      const look = async (src) => {
        await page.goto(`${STRANGER}/?src=${encodeURIComponent(src)}`);
        await pause(1200);
        const said = page.frames()[1]?.evaluate(() => (document.querySelector("#site") === null ? "nothing" : document.documentElement.dataset.framed === undefined ? "whole" : "stripped")).catch(() => "nothing");
        // Firefox may leave the question to a frame that it refused without an answer.
        return Promise.race([said, pause(5000).then(() => "nothing", () => "nothing")]);
      };
      say("and the browser holds to them", (await look(`${SITE}/`)) === "nothing", await look(`${SITE}/`));
      say("a name given by another site strips nothing", (await look(`${BARE}/`)) === "whole", await look(`${BARE}/`));
      await context.close();
    }

    // The file with the 3D part is lost once, and lost for good until it is wished for again.
    if (slow) {
      const { context, page, pause, beat, draw, shot, ready, seen } = await visit();
      const part = PART;
      let gone = true;
      let asked = 0;
      await page.route(part, (route) => {
        asked += 1;
        if (gone) setTimeout(() => (gone = false), 300);
        return gone ? route.abort() : route.continue();
      });
      await page.goto(SITE);
      const again = await ready().then(() => "3d", () => "none");
      say("a 3D part that was lost on its way is asked for again", again === "3d" && asked >= 2, [again, asked]);
      await page.unroute(part);
      await page.route(part, (route) => route.abort());
      await page.reload();
      const word = await page.waitForFunction(() => document.querySelector(".notice[data-on]")?.textContent ?? false, undefined, { timeout: 20000, polling: 100 }).then((h) => h.jsonValue(), () => null);
      await pause(500);
      await shot("f-no-3d");
      const flat = await page.evaluate(() => [document.querySelector('#depth [aria-checked="true"]').textContent, document.querySelector("#phone iframe")?.dataset.here !== undefined, document.querySelectorAll("#place canvas").length].join());
      say("and if it doesn't come then either, the 2D phone stands there, and a word says why", /3D/.test(word ?? "") && flat === "2D,true,0", [word, flat]);
      await page.unroute(part);
      await draw("3d");
      const later = await page.waitForFunction(() => document.querySelector("#phone").dataset.phoneSimWeight === "3d", undefined, { timeout: 20000, polling: 100 }).then(() => true, () => false);
      await beat(600);
      const gone2 = await page.evaluate(() => document.querySelector(".notice[data-on]")?.textContent ?? "");
      say("a press on 3D tries once more, and the word that it didn't load goes with it", later && gone2 === "" && (await seen()).held !== null, [later, gone2, await seen()]);
      await context.close();
    }

    // 3D, 2D and 3D again while the part is on its way: the last wish counts, whichever request ends first.
    for (const [name, ends] of [["the first request fails before the second has come", [[false, 100], [true, 2500]]], ["the second has come when the first fails", [[false, 2500], [true, 100]]]]) {
      if (!slow) break;
      const { context, page, pause, beat, draw } = await visit();
      let asked = 0;
      await page.route(PART, async (route) => {
        // The file as the page asks for it at first never comes; each second try has an end of its own.
        if (!route.request().url().includes("?again")) return route.abort();
        const [comes, after] = ends[asked] ?? [true, 100];
        asked += 1;
        await new Promise((ready) => setTimeout(ready, after));
        return (comes ? route.continue() : route.abort()).catch(() => {});
      });
      await page.goto(SITE);
      // The page itself asks first, some time after it has loaded.
      await page.waitForRequest(PART);
      await beat(100);
      await draw("light");
      await beat(100);
      await draw("3d");
      await pause(6000);
      const end = await page.evaluate(() => [document.querySelector('#depth [aria-checked="true"]').textContent, document.querySelector("#phone").dataset.phoneSimWeight ?? "none", document.querySelector(".notice[data-on]")?.textContent ?? ""].join());
      say(`3D wished for again: ${name}`, asked === 2 && end === "3D,3d,", [asked, end]);
      await context.close();
    }

    // Into the Mobile view while the second try is on its way: it is the same wish, so what comes is taken.
    if (slow) {
      const { context, page, pause, beat, go } = await visit();
      let asked = 0;
      await page.route(PART, async (route) => {
        if (!route.request().url().includes("?again")) return route.abort();
        asked += 1;
        if (asked > 1) return undefined; // nobody answers a third one
        await new Promise((ready) => setTimeout(ready, 2500));
        return route.continue().catch(() => {});
      });
      const second = page.waitForRequest((request) => PART.test(request.url()) && request.url().includes("?again"));
      await page.goto(SITE);
      await second;
      await beat(200);
      await go("mobile", false);
      const comes = await page.waitForFunction(() => document.querySelector("#phone").dataset.phoneSimWeight === "3d", undefined, { timeout: 8000 }).then(() => true, () => false);
      await pause(500);
      say("going to Mobile joins the load that is under way", comes && asked === 1, [comes, asked]);
      await context.close();
    }

    // Something else in the place of the 3D part, and an error that names another address.
    if (slow) {
      const { context, page, shot } = await visit();
      const strange = [];
      page.on("request", (request) => { if (!request.url().startsWith(SITE) && /^http/.test(request.url())) strange.push(request.url()); });
      await page.route(PART, (route) => route.fulfill({ status: 200, contentType: "text/javascript", body: `throw new TypeError("Failed to fetch dynamically imported module: ${STRANGER}/other.js");` }));
      await page.goto(SITE);
      await page.waitForSelector(".notice[data-on]", { timeout: 20000 }).catch(() => {});
      const thrown = await page.evaluate(() => document.querySelector('#depth [aria-checked="true"]').textContent);
      await page.unroute(PART);
      await page.route(PART, (route) => route.fulfill({ status: 200, contentType: "text/javascript", body: "export const other = 1;" }));
      await page.reload();
      await page.waitForSelector(".notice[data-on]", { timeout: 20000 }).catch(() => {});
      const empty = await page.evaluate(() => document.querySelector('#depth [aria-checked="true"]').textContent);
      await shot("f-something-else");
      say("something else in the place of the 3D part is none, and nothing is asked of another site", thrown === "2D" && empty === "2D" && strange.length === 0, [thrown, empty, strange]);
      await context.close();
    }

    // The foldable, folded by hand while its body is on the way.
    for (const comes of [true, false]) {
      if (!slow) break;
      const { context, page, pause, go, model } = await visit();
      let open = false;
      await page.route(PART, async (route) => {
        while (!open) await new Promise((ready) => setTimeout(ready, 50));
        return (comes ? route.continue() : route.abort()).catch(() => {});
      });
      await page.goto(SITE);
      await page.waitForSelector("#phone iframe[data-here]", { state: "attached" });
      await go("mobile");
      await model("iphone-duo");
      const fold = page.getByRole("slider", { name: "Fold" });
      await fold.focus();
      for (let i = 0; i < 8; i += 1) await page.keyboard.press("ArrowDown");
      await pause(600);
      const byHand = await fold.getAttribute("aria-valuenow");
      open = true;
      await page.waitForFunction((ends) => (ends ? document.querySelector("#phone").dataset.phoneSimWeight === "3d" : document.querySelector(".notice[data-on]") !== null), comes, { timeout: 20000 });
      await pause(1700);
      const after = await fold.getAttribute("aria-valuenow");
      say(`folded by hand while 3D ${comes ? "is on its way" : "fails to load"}, the phone keeps its angle`, Number(byHand) < 120 && Number(byHand) > 20 && after === byHand, [byHand, after]);
      await context.close();
    }

    // Only passed over with the mouse on a reading page, the switch says nothing of a phone nobody sees.
    if (slow) {
      const { context, page, pause, beat, go } = await visit();
      await page.route(PART, (route) => route.abort());
      await page.goto(`${SITE}/docs/`);
      await page.waitForSelector("#switches[data-ready]");
      await page.locator("#view").hover();
      await pause(4000);
      const quietly = await page.evaluate(() => document.querySelector(".notice")?.textContent ?? "no stage");
      await go("mobile", false);
      const word = await page.waitForFunction(() => /3D/.test(document.querySelector(".notice[data-on]")?.textContent ?? ""), undefined, { timeout: 20000 }).then(() => true, () => false);
      say("passed over on a reading page, the switch says nothing; in the Mobile view the word is there", quietly === "" && word, [quietly, word]);
      await go("desktop", false);
      await beat(900);
      const left = await page.evaluate(() => document.querySelector(".notice").textContent);
      say("and it goes with the phone", left === "", left);
      await context.close();
    }

    // An address that isn't there.
    if (slow) {
      const { context, page, pause, go, ready, shot, seen } = await visit();
      const answer = await page.goto(`${SITE}/no/such/page/`);
      const told = await page.evaluate(() => [document.querySelector("h1")?.textContent, document.querySelector('meta[name="robots"]')?.content, document.querySelectorAll("#content a").length].join());
      say("a wrong address gets a page of this site that says so", answer.status() === 404 && told === "There's no page here,noindex,3", [answer.status(), told]);
      await page.waitForSelector("#switches[data-ready]");
      await pause(500);
      await shot("404");
      await go("mobile");
      await ready();
      await shot("404-mobile");
      const inside = await seen();
      say("also in the phone", inside.path === "/no/such/page/" && inside.over <= 0 && inside.view === "mobile", inside);
      await context.close();
      const small = await visit({ width: 390, height: 844 });
      await small.page.goto(`${SITE}/no/such/page/`);
      await small.pause(400);
      await small.shot("404-phone");
      const over = await small.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      say("and on a phone", over <= 0, over);
      await small.context.close();
    }

    // A computer that draws two pictures a second: everything takes longer, and ends as it should.
    if (weak) {
      const { context, page, pause, go, hold, draw, ready, seen, errors } = await visit({}, (p) =>
        p.addInitScript(() => {
          const ask = window.requestAnimationFrame.bind(window);
          window.requestAnimationFrame = (run) => (window.slow ? setTimeout(() => ask(run), window.slow) : ask(run));
          const fade = Document.prototype.startViewTransition;
          // How the phone stood when the browser took its last picture of the body.
          if (fade) Document.prototype.startViewTransition = function (change) {
            const { width, height } = document.querySelector("#phone").getBoundingClientRect();
            window.faded = width / height;
            return fade.call(this, change);
          };
        }));
      await page.goto(SITE);
      await ready();
      await go("mobile");
      await page.evaluate(() => { window.slow = 400; });
      await hold("On its side");
      await pause(9000);
      const side = await seen();
      say("on a slow computer too, the page on its side gets the insets of that side", side.width === 874 && side.left > 40 && side.top < 40, side);
      // Two pictures a second, and ten: at the second the first picture comes about when the phone is looked at first.
      for (const slow of [400, 80]) {
        await hold("Upright");
        await pause(9000);
        await page.evaluate((ms) => { window.slow = ms; }, slow);
        await draw("light");
        await page.waitForFunction(() => document.querySelector("#phone").dataset.phoneSimWeight === "light", undefined, { timeout: 30000 });
        await pause(1500);
        const [last, front] = await page.evaluate(() => { const { width, height } = document.querySelector("#phone").getBoundingClientRect(); return [window.faded ?? null, width / height]; });
        say(`and with ${slow} ms to a picture the body turns to the front before it fades into the light frame`, last === null || Math.abs(last - front) < 0.004, [last, front]);
        await draw("3d");
        await page.waitForFunction(() => document.querySelector("#phone").dataset.phoneSimWeight === "3d", undefined, { timeout: 30000 });
      }
      say("a slow computer: no errors", errors.length === 0, errors.slice(0, 5));
      await context.close();
    }

    // 2D and 3D, faster than either comes: what was asked for last is there.
    if (weak) {
      const { context, page, pause, beat, ready, draw, quiet } = await visit();
      await page.goto(SITE);
      await ready();
      const wrong = [];
      for (const ms of [0, 60, 130, 200, 320, 450, 600]) {
        for (const last of ["3d", "light"]) {
          await draw(last === "3d" ? "light" : "3d");
          await beat(ms);
          await draw(last);
          // The turn to the front takes a slow machine a while; once it is there, it has to stay.
          await page.waitForFunction((w) => document.querySelector("#phone").dataset.phoneSimWeight === w, last, { timeout: 20000 }).catch(() => {});
          await pause(1500);
          await quiet();
          const now = await page.evaluate(() => [document.querySelector("#phone").dataset.phoneSimWeight, [...document.querySelectorAll("#place canvas")].some((e) => e.getClientRects().length > 0) ? "body" : "none"].join());
          if (now !== (last === "3d" ? "3d,body" : "light,none")) wrong.push(`${last} after ${ms} ms: ${now}`);
        }
      }
      say("2D and 3D in quick succession end as asked for", wrong.length === 0, wrong);
      await context.close();
    }

    // On the Desktop the phone holds the page to play with, whatever way one came.
    if (faults) {
      const { context, page, pause, beat, inner, go, ready, seen, errors } = await visit();
      const path = (to) => page.waitForFunction((p) => document.querySelector("#phone iframe")?.contentWindow.location.pathname === p, to, { timeout: 10000 }).then(() => pause(700), () => {});
      await page.goto(SITE);
      await ready();
      await go("mobile");
      await page.evaluate(() => { document.querySelector("#phone iframe").contentWindow.location.assign("/examples/media-demo/"); });
      await path("/examples/media-demo/");
      const example = await page.evaluate(() => [location.pathname, document.title].join());
      say("an example in the phone has its own address and title too", example === "/examples/media-demo/,Responsive demo page", example);
      await go("desktop", false);
      await page.waitForFunction(() => location.pathname === "/examples/media-demo/" && document.querySelector("#phone") === null, undefined, { timeout: 8000 }).catch(() => {});
      await pause(400);
      say("and Desktop leads to it", (await page.evaluate(() => location.pathname + (document.querySelector("#phone") === null))) === "/examples/media-demo/true", await page.evaluate(() => location.pathname));
      await page.goBack();
      await pause(2500);
      say("back from there: the right page in the phone, and the switch says which view", await cameBack(page), await plays(page));

      await page.goto(SITE);
      await ready();
      await go("mobile");
      await inner.locator(".site-nav a").first().click();
      await path("/docs/");
      await page.evaluate(() => history.back());
      await path("/");
      await go("desktop");
      await page.evaluate(() => history.forward());
      await pause(2500);
      say("over Back, Desktop, Forward: the page to play with", (await plays(page)) === RIGHT, await plays(page));

      await page.goto(SITE);
      await ready();
      await go("mobile");
      await page.route("**/docs/", async (route) => { await new Promise((ready) => setTimeout(ready, 1600)); await route.continue().catch(() => {}); });
      await inner.locator(".site-nav a").first().click({ noWaitAfter: true });
      await beat(100);
      await go("desktop");
      await pause(2600);
      say("over a link that was still loading: the page to play with", (await plays(page)) === RIGHT, await plays(page));
      await page.unroute("**/docs/");

      // Too small and wide again, in the middle of another page.
      await go("mobile");
      await inner.locator(".site-nav a").first().click();
      await path("/docs/");
      await page.setViewportSize({ width: 700, height: 800 });
      await page.waitForFunction(() => location.pathname === "/docs/" && document.documentElement.dataset.page === "reading", undefined, { timeout: 8000 }).catch(() => {});
      await pause(600);
      const small = await page.evaluate(() => [location.pathname, document.querySelector("h1").textContent, document.querySelector("h1").getClientRects().length > 0].join());
      say("a window made too small shows the page one was reading", small === "/docs/,Install phone-sim,true", small);
      await page.setViewportSize({ width: 1440, height: 900 });
      await pause(1500);
      const large = await page.evaluate(() => [document.documentElement.dataset.view ?? "desktop", location.pathname, getComputedStyle(document.querySelector("#stage")).visibility, getComputedStyle(document.querySelector("#site")).visibility].join());
      say("and made large again, it is the Desktop view of that page", large === "desktop,/docs/,hidden,visible", large);

      // The whole address, and a way back.
      await page.goto(SITE);
      await ready();
      await go("mobile");
      await page.evaluate(() => { document.querySelector("#phone iframe").contentWindow.location.assign("/docs/3d/?from=here#fold-a-phone"); });
      await path("/docs/3d/");
      const address = () => page.evaluate(() => location.pathname + location.search + location.hash);
      say("the address is the whole one of the page in the phone", (await address()) === "/docs/3d/?from=here#fold-a-phone", await address());
      await go("desktop", false);
      await page.waitForFunction(() => document.documentElement.dataset.page === "reading", undefined, { timeout: 8000 }).catch(() => {});
      await pause(900);
      say("out of the phone it stays that", (await address()) === "/docs/3d/?from=here#fold-a-phone" && (await page.evaluate(() => window.sitePage.spot().id)) === "fold-a-phone", await address());
      await page.goBack();
      await pause(2500);
      say("and Back leads to the page one had come from", (await address()) === "/" && (await page.evaluate(() => document.documentElement.dataset.page)) === "home" && (await cameBack(page)), [await address(), await plays(page)]);
      say("no errors", errors.length === 0, errors.slice(0, 5));
      await seen();
      await context.close();
    }

    // Opened for the Mobile view, before the page to play with was there.
    if (faults) {
      const { context, page, pause, go, at } = await visit();
      const mine = inPhone(page);
      await page.route("**/*", async (route) => { if (mine(route)) await new Promise((ready) => setTimeout(ready, 1500)); await route.continue().catch(() => {}); });
      await page.goto(SITE);
      await page.waitForSelector("#switches[data-ready]");
      await go("mobile", false);
      await at("mobile");
      await page.waitForSelector("#phone iframe[data-here]", { state: "attached", timeout: 10000 }).catch(() => {});
      await pause(500);
      const booted = await page.evaluate(() => document.querySelector("#phone iframe")?.contentWindow.booted ?? "no page");
      say("a page opened for the Mobile view is the whole one from its first picture", booted === "/ whole", booted);
      await context.close();
    }

    // Without motion, and by keys.
    if (faults) {
      const { context, page, pause, go, ready, seen } = await visit({ reducedMotion: "reduce" });
      await page.goto(SITE);
      await ready();
      await page.evaluate(() => document.querySelector('[data-spot="frameworks"]').scrollIntoView({ block: "center", behavior: "instant" }));
      await pause(400);
      await go("mobile");
      say("without motion too, the phone opens where one was reading", (await seen()).spot === "frameworks", await seen());
      await page.locator(".skip").focus();
      await page.keyboard.press("Enter");
      await pause(200);
      const content = await page.evaluate(() => [document.activeElement?.tagName, document.querySelector("#phone iframe").contentDocument.activeElement?.id].join());
      say("in Mobile, Skip to content goes to the content in the phone", content === "IFRAME,content", content);
      await page.goto(`${SITE}/docs/phones/`);
      await page.waitForSelector("#switches[data-ready]");
      const theme = page.locator(".site-head [data-theme-toggle]");
      const names = [await theme.getAttribute("aria-label")];
      await theme.click();
      await pause(300);
      names.push(await theme.getAttribute("aria-label"));
      say("the theme button says by its name alone which theme is on", names.join() === "Theme: dark,Theme: light" && (await theme.getAttribute("aria-pressed")) === null, [names, await theme.getAttribute("aria-pressed")]);
      await go("mobile");
      await ready();
      await page.locator(".dot").nth(2).focus();
      await page.keyboard.press("Escape");
      await pause(500);
      const focus = await page.evaluate(() => [document.documentElement.dataset.view, document.activeElement?.textContent?.trim()].join());
      say("Escape from a control on a reading page leaves the focus on the switch", focus === "desktop,Desktop", focus);
      await context.close();
    }

    // A real phone without a script.
    if (faults) {
      const { context, page } = await visit({ width: 390, height: 844, javaScriptEnabled: false });
      await page.goto(SITE);
      const dead = await page.locator('#site button:visible, #site [role="switch"]:visible').count();
      say("without a script a phone shows no button that does nothing", dead === 0, dead);
      await context.close();
    }
  }

  /* ---------- the phone beside an article, with the article's own demo in it ---------- */
  /** Where the phone is and what it is, in a page's own document or in the one in the phone. */
  const look = (page, inPhone = false) =>
    page.evaluate((within) => {
      const w = within ? document.querySelector("#phone iframe").contentWindow : window;
      const d = w.document;
      // A page may have several frames, of which one is shown.
      const frame = [...d.querySelectorAll(".dp [data-phone-sim]")].find((e) => e.closest("[hidden]") === null);
      const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
      // The grip, where the page shows it.
      const nub = [...d.querySelectorAll('.dp [data-phone-sim-part="nub"]')].find((e) => w.getComputedStyle(e).visibility === "visible") ?? null;
      return {
        state: frame.dataset.phoneSim, weight: frame.dataset.phoneSimWeight ?? null, frame: box(frame), shape: frame.offsetWidth / frame.offsetHeight, nub: nub && box(nub), app: box(frame.querySelector(".dp-app")),
        text: d.querySelector(".prose:not(.lead)").getBoundingClientRect().width, over: d.documentElement.scrollWidth - w.innerWidth, high: w.innerHeight,
        chrome: [...frame.querySelectorAll(":scope > :is([data-phone-sim-status-bar], [data-phone-sim-cutout])")].filter((e) => e.getClientRects().length > 0).length,
        // In 2D the library keeps the body's elements, hidden and empty.
        bodies: [...document.querySelectorAll('[data-phone-sim-3d="body"]')].filter((e) => e.getClientRects().length > 0).length, count: frame.querySelector("[data-rm-count], .fw-count")?.textContent ?? null, day: d.querySelector('.rm-dots [aria-pressed="true"]')?.ariaLabel ?? null, same: frame.querySelector(".dp-app").stillHere === true,
      };
    }, inPhone);
  /** The phone is there, with its body where it has one, and nothing moves any more. */
  const there = async (page, solid) => {
    await page.waitForSelector(".dp[data-ready]");
    if (!solid) return;
    await page.waitForFunction(() => [...document.querySelectorAll(".dp [data-phone-sim]")].find((e) => e.closest("[hidden]") === null).dataset.phoneSimWeight === "3d", undefined, { timeout: 20000 }).catch(async () => {
      // Which of them it is: no WebGL2 here, a browser that tells the page of nothing while it calls it hidden, or a fault of ours.
      const why = await page.evaluate(async () => {
        const told = (ask) => Promise.race([new Promise((next) => ask(() => next(true))), new Promise((next) => setTimeout(next, 5000, false))]);
        const [pictures, sight, idle] = await Promise.all([told((next) => requestAnimationFrame(next)), told((next) => new IntersectionObserver(next).observe(document.body)), told((next) => (window.requestIdleCallback ?? setTimeout)(next))]);
        const data = { ...document.querySelector(".dp").dataset };
        const parts = performance.getEntriesByType("resource").map((e) => e.name.split("/").at(-1)).filter((name) => /^phone-3d\./.test(name));
        const canvas = document.createElement("canvas");
        let refused = "for no reason given";
        canvas.addEventListener("webglcontextcreationerror", (event) => (refused = event.statusMessage));
        const webgl2 = canvas.getContext("webgl2") !== null || refused;
        return { path: location.pathname, hidden: document.hidden, loaded: document.readyState, webgl2, pictures, sight, idle, parts, data };
      });
      throw new Error(`no 3D body: ${JSON.stringify(why)}`);
    });
  };
  /** To the phone, where it stands in the text; beside the text it is always in sight. */
  const toDemo = (page, beside = false) => page.evaluate((top) => scrollTo({ top: top ? 0 : (document.querySelector(".dp-view") ?? document.querySelector(".dp")).getBoundingClientRect().top + scrollY - 84, behavior: "instant" }), beside);
  /**
   * A page on a real phone. Upright: its phone in the text, with its body, or the light one without a script. On its side
   * there is no room for one: the app alone, and nothing of the phone loads.
   */
  const onRealPhone = async (path, javaScriptEnabled, lies) => {
    const { context, page, errors, pause } = await visit({ ...(lies ? { width: 844, height: 390 } : { width: 390, height: 844 }), javaScriptEnabled });
    const loaded = [];
    page.on("request", (request) => loaded.push(request.url()));
    await page.goto(SITE + path);
    await pause(400);
    if (lies) await page.locator(".dp").scrollIntoViewIfNeeded();
    else await toDemo(page);
    if (!lies && javaScriptEnabled) await there(page, true).catch(() => {}); // what is there is said below
    await pause(1500);
    const at = await look(page);
    const extra = await page.locator(".dp .dp-switch:visible, .dp .dp-models:visible, .phone-choices:visible").count();
    const parts = loaded.filter((url) => /\/(demo-phone|phone-3d|stage)\./.test(url));
    const how = `${path} on a phone${lies ? " on its side" : ""}${javaScriptEnabled ? "" : ", without a script"}`;
    if (lies) say(`${how}: the app alone, between the page's edges`, at.chrome === 0 && extra === 0 && at.app.w >= at.text - 1 && at.app.l >= 20 && at.app.r <= 824 && at.over <= 0 && at.app.h > 300 && parts.length === 0 && errors.length === 0, [at, extra, parts, errors]);
    else say(`${how}: the phone, whole, ${javaScriptEnabled ? "with its body" : "as the light one"}`, at.state === "active" && at.chrome === 2 && at.bodies === (javaScriptEnabled ? 1 : 0) && at.frame.w > 140 && at.frame.l >= 0 && at.frame.r <= 390 && at.frame.t >= 64 && (at.nub ?? at.frame).b <= at.high && at.over <= 0 && (javaScriptEnabled || parts.length === 0) && errors.length === 0, [at, parts, errors]);
    await context.close();
  };
  /** Adds up in `shifts` what the browser says jumped while the page loaded. */
  const countShifts = (page) =>
    page.addInitScript(() => {
      window.shifts = 0;
      if (PerformanceObserver.supportedEntryTypes.includes("layout-shift")) new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) window.shifts += e.value; })).observe({ type: "layout-shift", buffered: true });
    });
  const [REACT, PREVIEW] = ["react-device-mockup", "phone-preview-in-docs"].map((name) => `/use-cases/${name}/`);
  if (PARTS.includes("demos-1")) {
    for (const path of [REACT, PREVIEW]) {
      for (const [width, height, beside] of [[1440, 900, true], [1280, 680, true], [1100, 760, true], [900, 800, false]]) {
        const { context, page, errors, pause, quiet } = await visit({ width, height }, countShifts);
        const name = `${path} ${width}×${height}`;
        await page.goto(SITE + path);
        await pause(400);
        await toDemo(page, beside);
        await there(page, true);
        await pause(1700);
        await quiet();
        const at = await look(page);
        const bottom = at.nub === null ? at.frame.b : at.nub.b;
        say(`${name}: the phone stands whole in the window, in its own shape`, at.frame.t >= 68 && bottom <= at.high && at.frame.r <= width && Math.abs(at.shape - 434 / 906) < 0.002 && at.over <= 0, at);
        say(`${name}: one body, ${beside ? "beside" : "in"} a text of 560 px or more`, at.bodies === 1 && at.text >= 560, at);
        say(`${name}: nothing jumps while it loads`, (await page.evaluate(() => window.shifts)) < 0.01, await page.evaluate(() => window.shifts));
        // Whatever one chooses, what one chooses with stays where it is.
        const around = () => page.evaluate(() => [...document.querySelectorAll(".dp-side :is(button, label), .prose:not(.lead)")].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y + scrollY, r.width, r.height]; }));
        const before = await around();
        const down = await page.evaluate(() => scrollY);
        let most = 0;
        const press = page.locator(".dp-side :is(button, label)");
        for (let i = (await press.count()) - 1; i >= 0; i -= 1) {
          await press.nth(i).click();
          await pause(700);
          // A click may scroll to what it is on, and the phone's column stays in the window then: that is no move.
          await page.evaluate((top) => scrollTo({ top, behavior: "instant" }), down);
          (await around()).forEach((box, n) => box.forEach((v, k) => (most = Math.max(most, Math.abs(v - before[n][k])))));
        }
        say(`${name}: no control and no text moves for a choice`, most <= 0.5, most);
        say(`${name}: no errors`, errors.length === 0, errors.slice(0, 5));
        await context.close();
      }
    }

    // The app in React: its count and its day stay, and it is the same element all along.
    {
      const { context, page, errors, pause, beat, quiet } = await visit();
      await page.goto(SITE + REACT);
      await there(page, true);
      await pause(1700);
      await quiet();
      await page.evaluate(() => { document.querySelector(".dp .dp-app").stillHere = true; });
      const swipe = async (dx) => {
        const { frame } = await look(page);
        const [x, y] = [frame.l + frame.w / 2, frame.t + frame.h * 0.33];
        await page.mouse.move(x - dx / 2, y);
        await page.mouse.down();
        for (let i = 1; i <= 10; i += 1) { await page.mouse.move(x - dx / 2 + (dx * i) / 10, y); await beat(16); }
        const drawn = await page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector(".rm-track")).transform).e);
        await page.mouse.up();
        await pause(800);
        return drawn;
      };
      const local = await swipe(-90);
      say("a drag to the left on the tilted glass goes to the next day, and the page is under the mouse on the way", (await look(page)).day === "Tuesday" && local < -110 && local > -260, [local, await look(page)]);
      await page.locator("[data-rm-add]").click();
      await pause(400);
      const seen = [];
      const flip = page.locator('.dp-switch [role="radio"]');
      await flip.nth(1).click();
      // On the way: 3D, then the light frame, then none.
      for (let i = 0; i < 400; i += 1) { const { state, weight } = await look(page); const now = `${state}/${weight}`; if (seen.at(-1) !== now) seen.push(now); if (state === "inactive") break; await beat(50); }
      await pause(1200);
      const off = await look(page);
      say("without the frame: first the body goes, then the frame", seen.join() === "active/3d,active/light,inactive/null" && off.chrome === 0 && off.bodies === 0, [seen, off]);
      await flip.nth(0).click();
      await there(page, true);
      await pause(1700);
      const on = await look(page);
      say("and back, with the same app, its count and its day", on.same && off.same && on.count === "6" && off.count === "6" && on.day === "Tuesday" && on.chrome === 2, [off, on]);
      for (const ms of [0, 120, 400, 700]) { await flip.nth(1).click(); await beat(ms); await flip.nth(0).click(); await beat(ms); }
      await there(page, true);
      await pause(3000);
      const end = await look(page);
      say("changed quickly, it ends as asked for last", end.state === "active" && end.weight === "3d" && end.bodies === 1 && end.count === "6", end);
      say("the app: no errors", errors.length === 0, errors.slice(0, 5));

      // Into the phone: no phone in the phone, and never two bodies.
      await page.evaluate(() => { window.most = 0; const count = () => { window.most = Math.max(window.most, document.querySelectorAll('[data-phone-sim-3d="body"]').length); requestAnimationFrame(count); }; count(); });
      await page.locator('#view [role="radio"]').nth(1).click();
      await page.waitForFunction(() => document.documentElement.dataset.view === "mobile" && document.documentElement.dataset.moving === undefined, undefined, { timeout: 15000 });
      await page.waitForFunction(() => document.querySelector("#phone").dataset.phoneSimWeight === "3d" && document.querySelector("#phone iframe")?.contentDocument?.querySelector('.dp [data-phone-sim="inactive"]') !== null, undefined, { timeout: 20000 });
      await pause(900);
      const inside = await look(page, true);
      say("in the Mobile view the app lies on the page without a frame", inside.state === "inactive" && inside.chrome === 0 && inside.app.w > 340 && inside.over <= 0, inside);
      await page.locator('#view [role="radio"]').nth(0).click();
      await page.waitForFunction(() => document.documentElement.dataset.view === "desktop" && document.documentElement.dataset.moving === undefined, undefined, { timeout: 15000 });
      await there(page, true);
      await pause(1700);
      const again = await look(page);
      say("back on the Desktop the phone stands beside the text again, and there never were two bodies", again.bodies === 1 && again.count === "6" && (await page.evaluate(() => window.most)) === 1, [again, await page.evaluate(() => window.most)]);
      await context.close();
    }

    // The same page, in the frame and in an iframe.
    {
      const { context, page, pause, quiet } = await visit();
      await page.goto(SITE + PREVIEW);
      await there(page, true);
      await quiet(); // while it turns on, a slow computer has no time for what fades
      const says = (d) => [...d.querySelectorAll(".media-query b")].filter((e) => e.getClientRects().length > 0).map((e) => e.textContent).join();
      const both = await page.evaluate(`(() => { const says = ${says}; return [says(document), says(document.querySelector(".framed").contentDocument)]; })()`);
      say("the media query sees the window in the frame, and the phone's screen in the iframe", both.join() === "doesn't match,matches", both);
      const shown = () => page.evaluate(() => [".direct", ".framed"].map((q) => getComputedStyle(document.querySelector(q)).visibility).join());
      const first = await shown();
      await page.locator('.dp-ways label').first().click();
      await pause(700);
      await quiet();
      say("one of the two is on the glass, the one that is chosen", first === "hidden,visible" && (await shown()) === "visible,hidden", [first, await shown()]);
      await context.close();
    }
  }
  if (PARTS.includes("demos-2")) {
    // One window that gets another size: from a phone's to a desktop's and back, and a low one, in the same document.
    for (const path of [REACT, PREVIEW]) {
      const { context, page, errors, pause } = await visit({ width: 844, height: 390 });
      await page.goto(SITE + path);
      await pause(1200);
      const got = [];
      for (const [width, height] of [[390, 844], [900, 800], [1440, 900], [844, 390], [1440, 900], [390, 844]]) {
        await page.setViewportSize({ width, height });
        await pause(300);
        await toDemo(page);
        if (height > 480) await there(page, true).catch(() => {}); // what is there is said below
        await pause(1700);
        const { state, weight, chrome, bodies } = await look(page);
        got.push(`${width}: ${height > 480 ? `${state} ${weight} ${chrome} ${bodies}` : `${state} ${chrome} ${bodies}`}`);
      }
      say(`${path}: a window of any width has the phone, and a low one the app alone`, got.join() === "390: active 3d 2 1,900: active 3d 2 1,1440: active 3d 2 1,844: inactive 0 0,1440: active 3d 2 1,390: active 3d 2 1" && errors.length === 0, [got, errors]);
      await context.close();
    }

    // By keys: one never stands on something that isn't to be seen.
    {
      const { context, page, pause, quiet } = await visit();
      await page.goto(SITE + REACT);
      await there(page, true);
      await pause(1700);
      await quiet();
      const tab = engine === "webkit" ? "Alt+Tab" : "Tab";
      const back = engine === "webkit" ? "Alt+Shift+Tab" : "Shift+Tab";
      const on = () => page.evaluate(() => { const e = document.activeElement; let clear = 1; for (let p = e; p; p = p.parentElement) clear *= Number(getComputedStyle(p).opacity); return [e.ariaLabel ?? e.textContent.trim().slice(0, 20), clear > 0.05 && getComputedStyle(e).visibility === "visible"]; });
      const slider = page.locator('.dp [data-phone-sim-control="ring"] [role="slider"]');
      const radio = (n) => page.locator('.dp-switch [role="radio"]').nth(n);
      await radio(0).focus();
      // The phone and its ring are both turned by keys. From the switch one comes back to the ring first, then up to the phone.
      const reached = [];
      for (let i = 0; i < 2; i += 1) { await page.keyboard.press(back); reached.push(await on()); }
      // The frame goes while the ring has the focus.
      await slider.focus();
      await radio(1).evaluate((e) => e.click());
      await page.waitForFunction(() => document.querySelector(".dp [data-phone-sim]").dataset.phoneSim === "inactive", undefined, { timeout: 20000 });
      await pause(700);
      const kept = await on();
      const ways = [];
      for (const key of [back, back, tab, tab, tab]) { await page.keyboard.press(key); await pause(60); ways.push(await on()); }
      say("the ring is reached by keys while it is there, and never while it isn't", reached[0][0] === "Turn the phone" && reached[1][0].startsWith("3D phone") && reached.every(([, clear]) => clear) && kept[1] && kept[0] === "No frame" && ways.every(([name, clear]) => clear && name !== "Turn the phone" && !name.startsWith("3D phone")), [reached, kept, ways]);
      await context.close();
    }

    // The 3D file: only for a phone in sight, also once the page has nothing else to do.
    {
      const { context, page, pause, beat } = await visit({}, (p) => p.addInitScript(() => { window.requestIdleCallback = (run) => setTimeout(run, 1500); }));
      let asked = 0;
      page.on("request", (request) => (asked += PART.test(request.url()) ? 1 : 0));
      await page.goto(SITE + REACT);
      await page.waitForSelector(".dp[data-ready]");
      await beat(150);
      await page.evaluate(() => { document.querySelector(".dp").style.transform = "translateY(4000px)"; });
      await pause(3000);
      const early = asked;
      await page.evaluate(() => { document.querySelector(".dp").style.transform = ""; });
      const comes = await page.waitForFunction(() => document.querySelector(".dp [data-phone-sim]").dataset.phoneSimWeight === "3d", undefined, { timeout: 20000 }).then(() => true, () => false);
      say("a phone that is out of sight by the time doesn't load its 3D part, and gets it in sight again", early === 0 && comes, [early, comes]);
      await context.close();
    }

    // In a window too low for a phone, scrolled on, and then made large: still not in sight.
    {
      const { context, page, pause } = await visit({ width: 900, height: 460 });
      let asked = 0;
      page.on("request", (request) => (asked += PART.test(request.url()) ? 1 : 0));
      await page.goto(SITE + REACT);
      await page.locator(".dp").scrollIntoViewIfNeeded();
      await pause(3000);
      await page.evaluate(() => { document.querySelector(".dp").style.transform = "translateY(4000px)"; });
      await pause(300);
      await page.setViewportSize({ width: 1440, height: 900 });
      await pause(2000);
      const early = asked;
      await page.evaluate(() => { document.querySelector(".dp").style.transform = ""; });
      const comes = await page.waitForFunction(() => document.querySelector(".dp [data-phone-sim]").dataset.phoneSimWeight === "3d", undefined, { timeout: 20000 }).then(() => true, () => false);
      say("made large while the phone is out of sight, the window doesn't load its 3D part, and gets it in sight", early === 0 && comes, [early, comes]);
      await context.close();
    }

    // The frame taken away and brought back while the 3D file is on its way, and when it doesn't come.
    for (const comes of [true, false]) {
      const { context, page, errors, pause, beat } = await visit({ cuts: comes ? null : PART });
      let open = false;
      await page.route(PART, async (route) => {
        while (!open) await new Promise((ready) => setTimeout(ready, 50));
        return (comes ? route.continue() : route.abort()).catch(() => {});
      });
      /** It has failed for good once its second try has. */
      const lost = [];
      page.on("requestfailed", (request) => PART.test(request.url()) && lost.push(request.url().includes("?again") ? "again" : "first"));
      const asks = page.waitForRequest(PART);
      await page.goto(SITE + REACT);
      await asks;
      const flip = page.locator('.dp-switch [role="radio"]');
      for (const ms of [0, 120, 400, 60]) { await flip.nth(1).click(); await beat(ms); await flip.nth(0).click(); await beat(ms); }
      open = true;
      if (comes) await there(page, true);
      for (let i = 0; !comes && i < 100 && !lost.includes("again"); i += 1) await beat(100);
      await pause(comes ? 3500 : 1000);
      const end = await look(page);
      say(`changed quickly while the 3D part ${comes ? "is on its way" : "fails to load"}, the phone is there as it can be`, end.state === "active" && end.chrome === 2 && end.weight === (comes ? "3d" : "light") && end.bodies === (comes ? 1 : 0) && lost.includes("again") === !comes && errors.length === 0, [end, lost, errors]);
      if (!comes) {
        // The failure has been taken in: the frame still goes and comes, and nothing asks for the file any more.
        const tries = lost.length;
        await flip.nth(1).click();
        await pause(1500);
        const off = await look(page);
        await flip.nth(0).click();
        await pause(2500);
        const on = await look(page);
        say("and after that the light phone goes on as before, without asking again", off.state === "inactive" && on.state === "active" && on.weight === "light" && lost.length === tries && errors.length === 0, [off.state, on.state, on.weight, tries, lost, errors]);
      }
      await context.close();
    }

    // Another finish, picked in the Mobile view: the page in the iframe has it too, and is the same one.
    {
      const { context, page, pause } = await visit();
      await page.goto(SITE + PREVIEW);
      await there(page, true);
      await page.waitForFunction(() => document.querySelector(".framed").contentDocument?.querySelector(".media-card") != null);
      await page.evaluate(() => { document.querySelector(".framed").contentWindow.stillHere = true; });
      const view = page.locator('#view [role="radio"]');
      await view.nth(1).click();
      await page.waitForFunction(() => document.documentElement.dataset.view === "mobile" && document.documentElement.dataset.moving === undefined, undefined, { timeout: 15000 });
      await page.locator('.dot[data-finish="sage"]').click();
      await pause(500);
      await view.nth(0).click();
      await there(page, true);
      await pause(900);
      const colours = await page.evaluate(() => { const w = document.querySelector(".framed").contentWindow; const lit = (d) => { const e = d.createElement("i"); e.style.color = "var(--strong)"; d.body.append(e); const painted = d.defaultView.getComputedStyle(e).color; e.remove(); return painted; }; return [document.documentElement.dataset.colour, w.document.documentElement.dataset.colour, lit(document) === lit(w.document), w.stillHere === true]; });
      say("a finish picked in the Mobile view is the iframe's too, without loading it again", colours.join() === "sage,sage,true,true", colours);
      await context.close();
    }

    // For those who hear the page.
    {
      const { context, page, pause, quiet } = await visit();
      await page.goto(SITE + PREVIEW);
      await there(page, true);
      await quiet();
      const heard = [];
      for (const n of [0, 1]) {
        await page.locator(".dp-ways label").nth(n).click();
        await pause(500);
        await quiet();
        heard.push(await page.evaluate(() => [...document.querySelectorAll(".sees span")].filter((e) => getComputedStyle(e).visibility === "visible").map((e) => e.className).join()));
      }
      const headings = [];
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(`${SITE}/examples/media-demo/`);
        headings.push(await page.getByRole("heading", { level: 1 }).allTextContents());
      }
      say("only the sentence of the chosen way is heard, and the little page has its heading at every width", heard.join("|") === "of-direct|of-iframe" && headings.join("|") === "Harbor walk|Harbor walk", [heard, headings]);
      await context.close();
    }

    // A real phone, upright and on its side, with a script or without.
    for (const path of [REACT, PREVIEW]) for (const lies of [false, true]) for (const script of [true, false]) await onRealPhone(path, script, lies);
  }

  /* ---------- the docs pages with a phone ---------- */
  const [PHONES, SWIPE, FRAMEWORKS, CONTROLS, KEYBOARD, WHOLE, SOLID] = ["phones", "mouse-swipe", "frameworks", "controls", "keyboard", "whole-site", "3d"].map((name) => `/docs/${name}/`);
  const PAGES = [...(PARTS.includes("docs") ? [PHONES, SWIPE, FRAMEWORKS] : []), ...(PARTS.includes("guides") ? [CONTROLS, KEYBOARD, WHOLE, SOLID] : [])];
  if (PAGES.length > 0) {
    const CHOICES = [".dp-words :is(button, label)", ".dp-side :is(button, label):not(.dp-words *)"];
    /**
     * Where everything is that one chooses with or reads: nothing of it may move for a choice. On the controls' page (`.pieces`)
     * one control takes another's place beside the phone.
     */
    const placesOf = (page) => page.evaluate(() => [...document.querySelectorAll(`body:not(:has(.pieces)) .dp-side :is(button, label), .prose:not(.lead), .dp-words :is(button, label), .phone-choices legend, .markup, .fw-codes, .dp-codes`)].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y + scrollY, r.width, r.height]; }));
    /** The furthest that one of them has moved or grown. */
    const farthest = (before, now) => Math.max(...now.flatMap((box, n) => box.map((v, k) => Math.abs(v - before[n][k]))));
    /** Width, height, and whether the phone stands beside the text there, or in it. */
    const EVERY = [[1440, 900, true], [1320, 760, true], [1280, 680, false], [900, 800, false]];
    // The largest and the smallest show it; Chromium takes one, since it draws in software where the sets run.
    const windowsOf = (path) => (process.env.WINDOWS === "all" ? EVERY : engine === "chromium" ? [EVERY[path === PHONES ? 3 : 1]] : [EVERY[0], EVERY[3]]);
    const tries = share(PAGES.flatMap((path) => windowsOf(path).map((window) => [path, ...window])), windowsOf(PHONES).length);
    /** The page with nine phones, each of them drawn in software, takes too long: there in the light frame. */
    const flat = (path) => engine === "chromium" && path === PHONES && PACE > 1;
    for (const path of PAGES) {
      for (const [, width, height, beside] of tries.filter(([page]) => page === path)) {
        const { context, page, errors, pause, quiet } = await visit({ width, height }, async (p) => { await countShifts(p); if (flat(path)) await withoutWebgl(p); });
        const name = `${path} ${width}×${height}`;
        await page.goto(SITE + path);
        await pause(400);
        const toPhone = () => toDemo(page, beside);
        await toPhone();
        await there(page, !flat(path));
        await pause(1700);
        await quiet();
        await toPhone();
        /** Between the header and the window's end, and beside the text or between its edges. */
        const whole = ({ frame, nub, high, over }) => frame.t >= 68 && (nub ?? frame).b <= high && frame.r <= width && over <= 0;
        const at = await look(page);
        say(`${name}: the phone stands whole in the window, one body ${beside ? "beside" : "in"} a text of 560 px or more`, whole(at) && at.bodies === (flat(path) ? 0 : 1) && at.text >= 560, at);
        say(`${name}: nothing jumps while it loads`, (await page.evaluate(() => window.shifts)) < 0.01, await page.evaluate(() => window.shifts));
        if (path === PHONES) {
          // Each row's name on the left, its choices beside it from the first line on, and more than one of them in a line.
          const rows = await page.evaluate(() => [...document.querySelectorAll(".phone-choices fieldset")].map((row) => {
            const name = row.querySelector("legend").getBoundingClientRect();
            const words = [...row.querySelectorAll(".dp-words label")].map((e) => e.getBoundingClientRect()).filter(({ width }) => width > 0);
            const [first, second] = words;
            return { name: row.querySelector("legend").textContent, beside: first.left - name.right, down: Math.abs(first.top + first.height / 2 - name.top - name.height / 2), line: second.top === first.top };
          }));
          say(`${name}: the choices stand beside the name of their row`, rows.length === 7 && rows.every(({ beside, down, line }) => beside > 8 && down < 4 && line), rows);
        }
        const before = await placesOf(page);
        const [broken, moved, wide] = [[], [], []];
        /** Picks something, and looks at what has moved for it and whether the phone still stands whole. */
        const pick = async (one) => {
          const word = await one.evaluate((e) => e.textContent.trim() || e.title || e.ariaLabel);
          // How wide the page gets is watched on the way to another phone, from the click on.
          await page.evaluate(() => { window.widest = -Infinity; const end = performance.now() + 650; const see = () => { window.widest = Math.max(window.widest, document.documentElement.scrollWidth - innerWidth); if (performance.now() < end) requestAnimationFrame(see); }; see(); });
          await one.click({ timeout: 5000 * PACE }); // a hand's: on what is there, can be seen and isn't covered
          await pause(700);
          if ((await page.evaluate(() => window.widest)) > 0) wide.push(word);
          await quiet(); // a slow computer still draws the phone on its way
          await toPhone(); // the browser goes to what has the focus now
          const [far, now] = [farthest(before, await placesOf(page)), await look(page)];
          if (far > 0.5) moved.push([word, far]);
          if (!whole(now)) broken.push([word, now]);
        };
        if (beside) {
          // The ring's words are as large as the page's, whatever the phone's scale: for another phone and for another window.
          const ringWord = () => page.evaluate(() => { const e = document.querySelector('.dp [data-phone-sim-control="ring"]'); return parseFloat(getComputedStyle(e).fontSize) * (e.getBoundingClientRect().width / e.offsetWidth); });
          const words = [await ringWord()];
          if (path === PHONES) for (const value of ["iphone-duo", "iphone-se", "landscape", "portrait", "iphone-18-pro"]) { await page.locator(`.dp-words input[value="${value}"]`).evaluate((e) => e.click()); await pause(1200); await quiet(); words.push(await ringWord()); }
          for (const [w, h] of [[width, height - 90], [width, height]]) { await page.setViewportSize({ width: w, height: h }); await pause(1200); await quiet(); words.push(await ringWord()); }
          say(`${name}: the ring's words keep their size for another phone and another window`, Math.max(...words) - Math.min(...words) < 0.4 && words[0] > 11 && words[0] < 18, words);
        }
        // All that can be seen, from the last to the first; the foldable's ways to be held only show once it is chosen.
        // The words first, since what stands beside the phone may go by them.
        for (const choices of CHOICES) {
          const press = page.locator(choices);
          const seen = await press.evaluateAll((all) => all.map((e) => getComputedStyle(e).visibility === "visible" && e.getAttribute("aria-disabled") !== "true"));
          for (let i = seen.length - 1; i >= 0; i -= 1) if (seen[i]) await pick(press.nth(i));
        }
        if (path === PHONES) {
          const label = (input) => page.locator(`.dp-words label:has(input${input})`);
          // Then what makes the longest line of markup, all at once.
          for (const value of ["iphone-duo", "upright", "half", "closed", "open"]) await pick(label(`[value="${value}"]`));
          for (const value of ["iphone-18-pro-max", "landscape", "graphite"]) await pick(label(`[value="${value}"]`));
          for (const name of ["statusBar", "homeIndicator", "active"]) await pick(label(`[name="${name}"][value="off"]`));
        }
        say(`${name}: no control and no text moves for a choice, and every phone stands whole`, moved.length === 0 && broken.length === 0 && wide.length === 0, [moved.slice(0, 6), wide, broken.slice(0, 3)]);
        say(`${name}: no errors`, errors.length === 0, errors.slice(0, 5));
        await context.close();
      }
    }
  }

  /* ---------- the pages about the library's parts: each does what its text says ---------- */
  const words = (page, name) => page.locator(".dp-words :is(label, button)").getByText(name, { exact: true });
  const attribute = (page, name) => page.evaluate((of) => document.querySelector(".dp [data-phone-sim]").getAttribute(of), name);
  if (PARTS.includes("tools-1")) {
    // Each control, beside the phone it turns.
    {
      const { context, page, errors, pause, quiet } = await visit();
      await page.goto(SITE + CONTROLS);
      await there(page, true);
      await pause(1200);
      await quiet();
      const rest = async () => { await pause(900); await quiet(); };
      const level = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-says]")].map((e) => [e.dataset.says, parseInt(e.textContent)])));
      const shown = () => page.evaluate(() => [...document.querySelectorAll("[data-piece-host], [data-code]")].filter((e) => getComputedStyle(e).visibility === "visible").map((e) => e.dataset.pieceHost ?? e.dataset.code).join());
      const first = [await level(), await shown()];
      await page.locator('[data-phone-sim-control="postures"]').getByText("On its side", { exact: true }).click();
      await rest();
      const side = [await attribute(page, "orientation"), (await level()).yaw];
      await page.locator('[data-phone-sim-control="postures"]').getByText("Upright", { exact: true }).click();
      await words(page, "Ring").click();
      await rest();
      const ring = page.locator('[data-phone-sim-control="ring"] [role="slider"]');
      await ring.focus();
      await page.keyboard.press("End");
      await rest();
      const back = [Math.abs((await level()).yaw), await shown()];
      await page.keyboard.press("Home");
      await rest();
      await words(page, "Tilt").click();
      await rest();
      await page.locator('[data-phone-sim-control="tilt"] [role="slider"]').focus();
      const from = (await level()).pitch;
      for (let i = 0; i < 3; i += 1) await page.keyboard.press("ArrowUp");
      await rest();
      const tilted = [(await level()).pitch - from, await shown()];
      await words(page, "Fold").click();
      await rest();
      const duo = [await attribute(page, "preset"), (await level()).fold, await page.evaluate(() => getComputedStyle(document.querySelector(".dp-second")).visibility)];
      await page.locator('[data-phone-sim-control="fold"] [role="slider"]').focus();
      await page.keyboard.press("Home");
      await rest();
      const shut = [await attribute(page, "fold"), await page.evaluate(() => document.querySelector("[data-fold][data-now]")?.dataset.fold)];
      await words(page, "2D and 3D").click();
      await rest();
      await page.locator('.dp [data-phone-sim-control="switch"]').getByText("2D", { exact: true }).click();
      await rest();
      const flat = [await attribute(page, "data-phone-sim-weight"), await attribute(page, "preset")];
      await page.locator('.dp [data-phone-sim-control="switch"]').getByText("3D", { exact: true }).click();
      await there(page, true);
      await rest();
      say("one control at a time stands beside the phone, with its code", first[1] === "postures,postures" && back[1] === "ring,ring" && tilted[1] === "tilt,tilt" && (await shown()) === "switch,switch", [first, back, tilted, await shown()]);
      say("the level says how the phone is held", first[0].yaw === -32 && first[0].pitch === 6 && side[1] === 16, [first, side]);
      say("each control turns, tilts and folds the phone, and takes its body away and back", side[0] === "landscape" && back[0] === 180 && Math.abs(tilted[0]) >= 2 && duo.join() === "iphone-duo,122,visible" && shut.join() === "0,closed" && flat.join() === "light,iphone-18-pro", { side, back, tilted, duo, shut, flat });
      say("the controls' page: no errors", errors.length === 0, errors.slice(0, 5));
      await context.close();
    }

    // The keys of a field, and the form that moves up for them.
    {
      const { context, page, errors, pause, quiet } = await visit();
      await page.goto(SITE + KEYBOARD);
      await there(page, true);
      await pause(1200);
      await quiet();
      const now = () => page.evaluate(() => {
        const [form, keys, note] = [document.querySelector("[data-form]"), document.querySelector("[data-phone-sim-keyboard]"), document.querySelector('[name="note"]')];
        const down = (e) => { let y = 0; for (let one = e; one !== form; one = one.offsetParent) y += one.offsetTop; return y - form.scrollTop - (parseFloat(document.querySelector(".dp [data-phone-sim]").style.getPropertyValue("--phone-sim-pan")) || 0); };
        return { open: keys?.hasAttribute("data-open") ?? false, keys: [...(keys?.querySelectorAll("[data-k]") ?? [])].map((e) => e.dataset.k).join(""), focus: document.activeElement?.name ?? null, note: down(note) + note.offsetHeight, room: form.clientHeight - (keys?.offsetHeight ?? 0), code: document.querySelector("[data-snippet]").textContent };
      });
      const before = await now();
      await words(page, "Seats").click();
      await pause(900);
      const seats = await now();
      await words(page, "Email").click();
      await pause(900);
      const email = await now();
      await words(page, "Note").click();
      await pause(1200);
      await quiet();
      const note = await now();
      await page.keyboard.press("Escape");
      await pause(900);
      const gone = await now();
      await words(page, "Stays").click();
      await words(page, "Note").click();
      await pause(1200);
      await quiet();
      const stays = await now();
      say("a field brings the keys that fit it, and its markup is there to read", !before.open && seats.open && /^123456789/.test(seats.keys) && email.keys.includes("@") && email.code.endsWith('<input name="email" type="email" enterkeyhint="next">'), [before, seats, email]);
      say("the form moves up so that the last field stands above the keys, and comes back", before.note > note.room && note.note <= note.room && note.focus === "note" && !gone.open && Math.abs(gone.note - before.note) < 1, [before, note, gone]);
      say("asked to stay, it stays", stays.open && Math.abs(stays.note - before.note) < 1 && stays.code.includes('push: "none"'), stays);
      say("the keyboard's page: no errors", errors.length === 0, errors.slice(0, 5));
      await context.close();
    }

    // The site in the phone: what it has from it, its links, and a page that is out of reach.
    {
      const { context, page, errors, pause, quiet } = await visit();
      await context.route((url) => url.origin !== SITE && /^https?:$/.test(url.protocol), (route) => route.abort());
      await page.goto(SITE + WHOLE);
      await there(page, true);
      await pause(1200);
      await quiet();
      const text = () => page.evaluate(() => [document.querySelector("[data-html]").textContent.replaceAll(/\s+/g, " "), document.querySelector("[data-heard]").textContent]);
      const inside = page.frameLocator(".site iframe");
      const upright = await text();
      await words(page, "On its side").click();
      await pause(1500);
      await quiet();
      const side = await text();
      await words(page, "Upright").click();
      await pause(1500);
      await quiet();
      await inside.locator('main a[href="/docs/phones/"]').first().evaluate((a) => a.click());
      await page.waitForFunction(() => document.querySelector("[data-heard]").textContent.endsWith("/docs/phones/"), undefined, { timeout: 15000 }).catch(() => {});
      const next = await text();
      const popup = context.waitForEvent("page", { timeout: 8000 }).catch(() => null);
      await inside.locator('a[href^="https://github.com"]').first().evaluate((a) => a.click());
      const other = await popup;
      const left = await text();
      await other?.close();
      await words(page, "One out of reach").click();
      await page.locator("[data-lost]").waitFor({ state: "visible", timeout: 15000 * PACE }).catch(() => {});
      const lost = [...(await text()), await page.locator("[data-lost]").isVisible()];
      await page.locator("[data-lost] button").click();
      await page.waitForFunction(() => document.querySelector("[data-heard]").textContent.endsWith("/docs/"), undefined, { timeout: 15000 }).catch(() => {});
      const again = [...(await text()), await page.locator("[data-lost]").isVisible(), await page.evaluate(() => document.querySelector('[value="docs"]').checked)];
      say("the page in the phone has its safe area and its orientation, and they change with it", /orientation="portrait".*safe-top: 62px.*safe-bottom: 34px/.test(upright[0]) && /orientation="landscape".*safe-top: 0px.*safe-right: 62px.*safe-left: 62px/.test(side[0]), [upright, side]);
      say("a link of the site opens in the phone, one to another site in a new tab", next[1] === "onPage   /docs/phones/" && other !== null && left[1] === next[1], [next, left, other !== null]);
      say("a page out of reach is told, and the way back leads to the docs", lost[1] === "onLost" && lost[0].startsWith("bridge.page is null") && lost[2] && again[1] === "onPage   /docs/" && !again[2] && again[3], [lost, again]);
      say("the whole site's page: no errors", errors.length === 0, errors.slice(0, 5));
      await context.close();
    }

    // The flash: from the app, from the choices, and by a press on the phone's back.
    {
      const { context, page, errors, pause, quiet } = await visit();
      await page.goto(SITE + SOLID);
      await there(page, true);
      await pause(1200);
      await quiet();
      const now = () => page.evaluate(() => [document.querySelector("[data-snippet]").textContent, document.querySelector("[data-light]").getAttribute("aria-pressed")]);
      await page.locator("[data-light]").click();
      await pause(1500);
      await quiet();
      const lit = await now();
      const box = await page.locator('[data-phone-sim-3d="grip"]').boundingBox();
      let at = null;
      for (let y = box.y + 30; y < box.y + 220 && at === null; y += 10) for (let x = box.x + box.width; x > box.x + box.width / 2; x -= 10) {
        await page.mouse.move(x, y);
        if (await page.evaluate(() => document.querySelector('[data-phone-sim-3d="grip"]').style.cursor === "pointer")) { at = [x - 3, y + 3]; break; }
      }
      if (at !== null) await page.mouse.click(...at);
      await pause(700);
      const dark = await now();
      await words(page, "Soft").click();
      await words(page, "The side").click();
      await pause(700);
      say("the app lights the flash and turns the phone, and a press on the flash puts it out", lit.join() === 'phone3d.set({ pose: "back", torch: 1 });,true' && at !== null && dark.join() === 'phone3d.set({ pose: "back", torch: 0 });,false', [lit, at, dark]);
      say("the choices are the line of code", (await now()).join() === 'phone3d.set({ pose: "side", torch: 0.35 });,true' && errors.length === 0, [await now(), errors]);
      await context.close();
    }

  }
  if (PARTS.includes("tools-2")) {
    // No more than three flashes in any second, however long a key is held or how fast one presses; with less motion the light comes softly.
    for (const reducedMotion of ["no-preference", "reduce"]) {
      const { context, page, pause, beat, quiet } = await visit({ reducedMotion });
      await page.goto(SITE + SOLID);
      await there(page, true);
      await words(page, "The back").click();
      await pause(1200);
      await quiet();
      /** How bright the flash is, picture by picture, as the page has drawn it. */
      await page.evaluate(() => {
        window.lights = [];
        const canvas = document.querySelector('[data-phone-sim-3d="body"]');
        const around = (() => {
          // Where it is in the window: the brightest place once it is on. The picture itself grows with the light. What is clear counts for nothing.
          let spot = null;
          return () => {
            const { width, height } = canvas;
            const box = canvas.getBoundingClientRect();
            const k = width / box.width;
            const g = canvas.getContext("2d");
            const lit = (data, i) => ((data[i] + data[i + 1] + data[i + 2]) * data[i + 3]) / (765 * 255);
            if (spot === null) {
              const { data } = g.getImageData(0, 0, width, height >> 1);
              let [most, where] = [0, 0];
              for (let i = 0; i < data.length; i += 4 * 7) { const v = lit(data, i); if (v > most) [most, where] = [v, i / 4]; }
              if (most < 0.97) return 0;
              spot = [box.left + (where % width) / k, box.top + Math.floor(where / width) / k];
            }
            const { data } = g.getImageData((spot[0] - box.left) * k - 3, (spot[1] - box.top) * k - 3, 7, 7);
            let sum = 0;
            for (let i = 0; i < data.length; i += 4) sum += lit(data, i);
            return sum / 49;
          };
        })();
        const see = () => { window.lights.push([performance.now(), around(), Number(getComputedStyle(document.querySelector("[data-light]")).getPropertyValue("--light") || 0)]); requestAnimationFrame(see); };
        requestAnimationFrame(see);
      });
      await words(page, "Full").click();
      await pause(1600);
      /** The most rises from dark to light within any second, of the flash and of the lamp on the glass, and the largest step between two pictures. */
      const seen = async (act) => {
        await pause(1300);
        await page.evaluate(() => (window.lights = []));
        await act();
        await pause(1300);
        return page.evaluate(() => [1, 2].map((n) => {
          const all = window.lights;
          const [low, high] = [Math.min(...all.map((one) => one[n])), Math.max(...all.map((one) => one[n]))];
          const rises = [];
          let up = all[0][n] > (low + high) / 2;
          let step = 0;
          all.forEach((one, i) => {
            if (i > 0) step = Math.max(step, Math.abs(one[n] - all[i - 1][n]) / Math.max(0.2, high - low));
            const now = one[n] > low + (high - low) * (up ? 0.35 : 0.65);
            if (now && !up && high - low > 0.1) rises.push(one[0]);
            up = now;
          });
          return { most: Math.max(0, ...rises.map((from) => rises.filter((at) => at >= from && at < from + 1000).length)), all: rises.length, step: Number(step.toFixed(2)) };
        }));
      };
      const held = async (key, times = 45) => { for (let i = 0; i < times; i += 1) { await page.keyboard.down(key); await beat(30); } await page.keyboard.up(key); };
      await page.locator('[name="torch"]:checked').focus();
      const radios = await seen(() => held("ArrowRight"));
      const quick = await seen(async () => { for (let i = 0; i < 24; i += 1) { await page.keyboard.press("ArrowRight"); await beat(30); } });
      await page.locator("[data-light]").focus();
      const lamp = await seen(() => held("Enter"));
      const all = { radios, quick, lamp };
      const calm = reducedMotion === "reduce" ? "with less motion" : "with motion";
      say(`${calm}: never more than three flashes in a second`, Object.values(all).flat().every(({ most }) => most <= 3), all);
      if (reducedMotion === "reduce") say("with less motion the light comes and goes softly", Object.values(all).flat().every(({ step }) => step < 0.34), all);
      await context.close();
    }

    // Whatever one chose before, a control can be used; and the level reads the light frame too.
    {
      const { context, page, pause, quiet } = await visit();
      await page.goto(SITE + CONTROLS);
      await there(page, true);
      await pause(1200);
      await quiet();
      const rest = async () => { await pause(900); await quiet(); };
      const usable = (kind) => page.evaluate((of) => document.querySelector(`.dp [data-phone-sim-control="${of}"] [role="slider"]`).ariaDisabled !== "true", kind);
      const level = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-says]")].map((e) => [e.dataset.says, parseInt(e.textContent)])));
      const position = (name) => page.locator('[data-phone-sim-control="postures"]').getByText(name, { exact: true }).click();
      const depth = (name) => page.locator('.dp [data-phone-sim-control="switch"]').getByText(name, { exact: true }).click();
      const after = [];
      for (const piece of ["Ring", "Tilt"]) {
        await words(page, "Positions").click();
        await position("Front");
        await rest();
        await words(page, piece).click();
        await rest();
        after.push(await usable(piece.toLowerCase()), (await level()).yaw);
      }
      await words(page, "Positions").click();
      await position("Front");
      await rest();
      await words(page, "2D and 3D").click();
      await depth("2D");
      await rest();
      await words(page, "Fold").click();
      await rest();
      await page.locator('[data-phone-sim-control="fold"] [role="slider"]').focus();
      await page.keyboard.press("Home");
      await rest();
      const flat = [(await level()).fold, await page.evaluate(() => document.querySelector("[data-fold][data-now]")?.dataset.fold)];
      await words(page, "2D and 3D").click();
      await depth("3D");
      await there(page, true);
      await rest();
      await words(page, "Ring").click();
      await rest();
      await page.locator('[data-phone-sim-control="ring"] [role="slider"]').focus();
      await page.keyboard.press("End");
      await rest();
      const turned = Math.abs((await level()).yaw);
      say("after Front, the ring and the tilt can be used", after.join() === "true,-32,true,-32", after);
      say("in 2D the level reads the fold", flat.join() === "0,closed", flat);
      say("back from 2D the phone can be turned", turned === 180, turned);
      await context.close();
    }

    // Where the form stands without a phone, no keyboard is attached: in a low window with a mouse, and in the phone of the Mobile view.
    for (const [name, options] of [["a low window", { width: 850, height: 460 }], ["the Mobile view", {}]]) {
      const { context, page, pause } = await visit(options);
      await page.goto(SITE + KEYBOARD);
      let form = page;
      if (name === "the Mobile view") {
        await page.locator('#view [role="radio"]').nth(1).click();
        await page.waitForSelector("#phone iframe[data-here]", { state: "attached", timeout: 20000 });
        await pause(2500);
        form = page.frameLocator("#phone iframe");
      } else await pause(1200);
      await form.locator('.tour [name="note"]').evaluate((e) => e.focus());
      await pause(1200);
      const pushed = await form.locator(".dp [data-phone-sim]").evaluate((e) => [e.style.getPropertyValue("--phone-sim-pan"), document.querySelectorAll(".dp [data-phone-sim-keyboard][data-open]").length]);
      say(`the form alone in ${name}: nothing pushes it`, pushed.join() === ",0", pushed);
      await context.close();
    }

    // Without WebGL2 there is no 3D phone to turn or to light, and the page says so.
    {
      const { context, page, errors, pause } = await visit({}, (p) => p.addInitScript(() => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /^webgl/.test(kind) ? null : real.call(this, kind, ...rest); }; if (window.OffscreenCanvas) OffscreenCanvas.prototype.getContext = () => null; }));
      await page.goto(SITE + SOLID);
      await page.waitForSelector(".dp[data-ready]");
      await pause(3500);
      const left = await page.evaluate(() => { const on = (q) => [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length > 0); return { word: on(".no-3d").map((e) => e.textContent.includes("WebGL2")).join(), choices: on(".phone-choices input").length, lamp: on("[data-light]:not(:disabled)").length }; });
      await page.goto(SITE + CONTROLS);
      await page.waitForSelector(".dp[data-ready]");
      await pause(3500);
      await words(page, "Ring").click();
      await pause(700);
      const ring = await page.evaluate(() => [getComputedStyle(document.querySelector('.dp [data-phone-sim-control="ring"]')).visibility, document.querySelector(".no-ring").getClientRects().length > 0]);
      say("without WebGL2 the 3D page says why there is nothing to try, and the ring's place says so too", left.word === "true" && left.choices === 0 && left.lamp === 0 && ring.join() === "hidden,true" && errors.length === 0, [left, ring, errors]);
      await context.close();
    }

    // The whole site: there without a script too, not lost while nobody sees it, and one gets past it by one key.
    {
      const plain = await visit({ javaScriptEnabled: false });
      await plain.page.goto(SITE + WHOLE);
      await plain.pause(1500);
      const shown = await plain.page.locator(".site iframe").evaluate((e) => getComputedStyle(e).visibility).catch(() => "none");
      say("without a script the site stands in the phone too", shown === "visible", shown);
      const clear = await plain.page.evaluate(() => { const [site, page] = [".site", ".site iframe"].map((q) => document.querySelector(q)); return [page.offsetTop - site.offsetTop, site.offsetHeight - page.offsetHeight]; });
      say("without a script the page keeps clear of the camera and the home bar", clear.join() === "62,96", clear);
      await plain.page.locator(".skip-site").focus();
      await plain.page.keyboard.press("Enter");
      await plain.page.keyboard.press("Tab");
      const past = await plain.page.evaluate(() => { const [phone, e] = [document.querySelector(".beside"), document.activeElement]; return [e.localName, (phone.compareDocumentPosition(e) & 4) > 0 && !phone.contains(e), document.querySelector(document.querySelector(".skip-site").hash).getClientRects().length > 0]; });
      say("without a script the key leads past the phone too, to a place that is there", past[1] && past[2] && past[0] !== "body", past);
      await plain.context.close();

      const { context, page } = await visit({ width: 900, height: 800 });
      await page.goto(`${SITE}${WHOLE}#escape`);
      await page.waitForTimeout(11_500);
      const away = await page.evaluate(() => [document.querySelector("[data-lost]").hidden, document.querySelector("[data-heard]").textContent]);
      await page.evaluate(() => scrollTo({ top: document.querySelector(".dp-view").getBoundingClientRect().top + scrollY - 90, behavior: "instant" }));
      await page.waitForFunction(() => document.querySelector("[data-heard]").textContent.endsWith("/docs/"), undefined, { timeout: 15000 }).catch(() => {});
      const near = await page.evaluate(() => document.querySelector("[data-heard]").textContent);
      // A browser may show the top of the page for a moment, before it goes to the place in the address: then the page has come already.
      say("a page that waits outside of the window is not called lost, and comes when one is there", away[0] && away[1] !== "onLost" && near === "onPage   /docs/", [away, near]);
      await context.close();

      // Each word, with what its place was when it came.
      const wide = await visit({}, (p) => p.addInitScript(() => { window.words = []; new MutationObserver((_, all) => { const e = document.querySelector("[data-heard]"); if (e === null) return; all.disconnect(); new MutationObserver(() => window.words.push(`${e.getAttribute("aria-live") ?? "off"} ${e.textContent}`)).observe(e, { childList: true }); }).observe(document, { subtree: true, childList: true }); }));
      await wide.page.goto(SITE + WHOLE);
      await there(wide.page, true);
      await wide.pause(1500);
      const live = await wide.page.evaluate(() => [...window.words, document.querySelector("[data-heard]").getAttribute("aria-live")]);
      await wide.page.locator(".toc a").last().focus();
      const tab = engine === "webkit" ? "Alt+Tab" : "Tab";
      await wide.page.keyboard.press(tab);
      const first = await wide.page.evaluate(() => document.activeElement.textContent.trim());
      await wide.page.keyboard.press("Enter");
      await wide.page.keyboard.press(tab);
      const then = await wide.page.evaluate(() => document.activeElement.name ?? document.activeElement.localName);
      const inside = wide.page.frameLocator(".site iframe");
      await inside.locator('main a[href="/docs/phones/"]').first().evaluate((a) => a.click());
      await wide.page.waitForFunction(() => document.querySelector("[data-heard]").textContent.endsWith("/docs/phones/"), undefined, { timeout: 15000 }).catch(() => {});
      const chosen = await wide.page.evaluate(() => document.querySelector('[name="place"]:checked')?.value ?? "none");
      await words(wide.page, "Docs").click();
      await wide.page.waitForFunction(() => document.querySelector("[data-heard]").textContent.endsWith("/docs/"), undefined, { timeout: 8000 }).catch(() => {});
      const back = await wide.page.evaluate(() => document.querySelector("[data-heard]").textContent);
      say("one key leads past the site in the phone, to the choices", /skip/i.test(first) && then === "place", [first, then]);
      say("what was said while the page loaded isn't read out, and its place is ready for the next word", live.join() === "off onPage   /docs/,polite", live);
      say("the choice of a page is the page that is there", chosen === "none" && back === "onPage   /docs/", [chosen, back]);
      // Out of reach, back to the docs, and then the browser's Back: the page out of reach again. WebKit doesn't keep that one
      // in its history, so there it is the docs still.
      const kept = engine !== "webkit";
      const gone = wide.page.locator("[data-lost]");
      const isLost = () => gone.waitFor({ state: "visible", timeout: 15000 * PACE }).then(() => true, () => false);
      const isDocs = () => wide.page.waitForFunction(() => document.querySelector("[data-lost]").hidden && document.querySelector("[data-heard]").textContent.endsWith("/docs/"), undefined, { timeout: 15000 * PACE }).then(() => true, () => false);
      await words(wide.page, "One out of reach").click();
      const went = [await isLost()];
      await gone.locator("button").click();
      went.push(await isDocs());
      await wide.page.evaluate(() => history.back());
      if (!kept) await wide.pause(2500);
      went.push(await (kept ? isLost() : isDocs()));
      const taken = await wide.page.evaluate(() => document.querySelector('[name="place"]:checked')?.value ?? "none");
      await words(wide.page, "Docs").click();
      went.push(await isDocs());
      say("back at the page out of reach no page looks chosen, and each can be", taken === (kept ? "none" : "docs") && went.every(Boolean), [taken, went]);
      await wide.context.close();
    }

    // What the browser has chosen again, for one who comes back, is what the page shows from the start.
    for (const [path, value, tells] of [[CONTROLS, "tilt", () => `${document.querySelector(".dp").dataset.piece} ${[...document.querySelectorAll("[data-code]")].filter((e) => getComputedStyle(e).visibility === "visible").map((e) => e.dataset.code)}`], [KEYBOARD, "none", () => String(document.querySelector("[data-snippet]").textContent.includes("none"))], [WHOLE, "landscape", () => document.querySelector(".dp [data-phone-sim]").getAttribute("orientation")], [SOLID, "back", () => document.querySelector("[data-snippet]").textContent]]) {
      const { context, page, pause } = await visit({}, (p) => p.addInitScript((wanted) => { new MutationObserver((_, all) => { const one = document.querySelector(`[data-choices] input[value="${wanted}"]`); if (one) { all.disconnect(); one.checked = true; } }).observe(document, { subtree: true, childList: true }); }, value));
      await page.goto(SITE + path);
      await there(page, true);
      await pause(1000);
      const told = await page.evaluate(tells);
      say(`${path}: what was chosen before is what it shows`, told === { [CONTROLS]: "tilt tilt", [KEYBOARD]: "true", [WHOLE]: "landscape", [SOLID]: 'phone3d.set({ pose: "back", torch: 0 });' }[path], told);
      if (path === SOLID) {
        await words(page, "The front").click();
        await pause(1200);
        await page.locator("[data-light]").focus();
        await page.keyboard.press("Enter");
        await pause(1500);
        const on = await page.evaluate(() => [document.activeElement.name ?? document.activeElement.dataset.light, document.activeElement.closest(".dp-app") === null]);
        say("the focus doesn't stay on what has turned away", on.join() === "torch,true", on);
      }
      await context.close();
    }

    // On a real phone, upright: the phone in the text, with its body, and what the page lets one choose.
    for (const path of [CONTROLS, WHOLE, SOLID, KEYBOARD]) {
      const { context, page, errors, pause } = await visit({ width: 390, height: 844, hasTouch: true, ...(engine !== "firefox" && { isMobile: true }) });
      await page.goto(SITE + path);
      await pause(400);
      await toDemo(page);
      await there(page, true).catch(() => {}); // what is there is said below
      await pause(1500);
      const at = await look(page).catch((error) => error.message);
      const seen = await page.evaluate(() => [[...document.querySelectorAll(".phone-note, .dp-note")].some((e) => e.getClientRects().length > 0), [...document.querySelectorAll(".phone-choices")].some((e) => e.getClientRects().length > 0)]);
      say(`${path} on a phone: the phone, whole, with its body`, at.weight === "3d" && at.bodies === 1 && at.frame.l >= 0 && at.frame.r <= 390 && at.frame.t >= 64 && (at.nub ?? at.frame).b <= at.high && at.over <= 0 && !seen[0] && seen[1] && errors.length === 0, [at, seen, errors]);
      await context.close();
    }

    // Where no phone stands, a word says so, and nothing of it loads; the form is there by itself, and brings no drawn keys.
    for (const [path, width] of [[CONTROLS, 844], [WHOLE, 844], [SOLID, 844], [KEYBOARD, 844]]) {
      const { context, page, errors, pause } = await visit({ width, height: 390, hasTouch: true, ...(engine !== "firefox" && { isMobile: true }) });
      const loaded = [];
      page.on("request", (request) => loaded.push(new URL(request.url()).pathname));
      await page.goto(SITE + path);
      await pause(1200);
      if (path === KEYBOARD) await page.locator('[name="email"]').tap();
      await pause(500);
      const seen = await page.evaluate(() => { const on = (q) => [...document.querySelectorAll(q)].some((e) => e.getClientRects().length > 0); return { note: on(".phone-note"), app: on(".dp-app"), code: on(".dp-codes"), choices: on(".markup"), chrome: on(".dp [data-phone-sim-status-bar]"), keys: on("[data-phone-sim-keyboard][data-open]"), over: document.documentElement.scrollWidth - innerWidth }; });
      const right = path === KEYBOARD ? seen.app && !seen.note && !seen.chrome && !seen.keys : seen.note && !seen.app && seen.code === (path === CONTROLS);
      say(`${path} on a phone on its side: ${path === KEYBOARD ? "the form alone, without drawn keys" : "a word instead of the phone"}`, right && !seen.choices && seen.over <= 0 && !loaded.some((url) => /\/(phone-3d|stage)\./.test(url) || (path === WHOLE && url === "/docs/")) && errors.length === 0, [seen, loaded.filter((url) => /\.js$/.test(url)), errors]);
      await context.close();
    }
  }

  /* ---------- the code on the pages, run as it is printed against the library that npm has ---------- */
  if (PARTS.includes("samples")) {
    const { WALKS, build } = await import("./samples.mjs");
    const made = mkdtempSync(join(tmpdir(), "phone-sim-samples-"));
    await build(Object.fromEntries(WALKS.map(({ name, code }) => [name, code])), made);
    /** What has to be there once a page's code has run. */
    const MADE = {
      "3d": () => document.querySelector("phone-sim").dataset.phoneSimWeight === "3d",
      controls: () => ["postures", "tilt", "fold", "drawn"].every((id) => document.querySelector(`#${id} [role]`) !== null) && document.querySelector('[data-phone-sim-control="ring"] [role="slider"]') !== null && document.querySelector("phone-sim").dataset.phoneSimWeight === "3d",
      keyboard: () => { document.querySelector("input").focus(); return document.querySelector("[data-phone-sim-keyboard][data-open]") !== null; },
      "mouse-as-finger": () => document.querySelector("phone-sim").dataset.phoneSim === "active",
      "whole-site": () => document.querySelector("iframe").contentDocument.documentElement.dataset.phoneSimOrientation === "portrait",
    };
    /** What the reader gets that hasn't its size: a page in the phone fills its glass, a control and the keys can be used. */
    const small = () => {
      const phone = document.querySelector("phone-sim");
      const css = getComputedStyle(phone);
      const [wide, high] = [phone.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight), phone.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom)];
      const least = [[phone, 300, 400], ...[...phone.querySelectorAll("iframe")].map((e) => [e, wide - 1, high - 1]), ...[...document.querySelectorAll("div[id][data-phone-sim-control]")].map((e) => [e, 24, 24]), ...[...document.querySelectorAll("[data-phone-sim-keyboard][data-open]")].map((e) => [e, wide - 1, 200])];
      return least.filter(([e, w, h]) => e.offsetWidth < w || e.offsetHeight < h).map(([e, w, h]) => `${e.localName}#${e.id}: ${e.offsetWidth} × ${e.offsetHeight}, not ${w} × ${h}`);
    };
    /** And that it does its work: by a hand on it, as far as one can lay it on. */
    const WORKS = {
      "3d": async (page, quiet) => {
        // The page's last word is half a foldable from behind, with its flash on softly. A press on the flash lights it up, one more puts it out.
        const is = await page.evaluate(() => { const e = document.querySelector("phone-sim"); return [e.getAttribute("finish"), e.fold]; });
        /** How much of the drawn phone is as bright as the flash alone. */
        const bright = async () => {
          await page.waitForTimeout(1500 * PACE);
          await quiet(); // a slow machine still turns the phone
          return page.evaluate(() => { const canvas = document.querySelector('[data-phone-sim-3d="body"]'); const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height); let n = 0; for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 250 && Math.min(data[i], data[i + 1], data[i + 2]) > 247) n += 1; return n; });
        };
        const lights = [await bright()];
        const box = await page.locator('[data-phone-sim-3d="grip"]').boundingBox();
        let at = null;
        for (let y = box.y + 5; y < box.y + box.height && at === null; y += 8) for (let x = box.x + box.width; x > box.x && at === null; x -= 8) {
          await page.mouse.move(x, y);
          if (await page.evaluate(() => document.querySelector('[data-phone-sim-3d="grip"]').style.cursor === "pointer")) at = [x - 3, y + 3];
        }
        for (let i = 0; i < 2 && at !== null; i += 1) {
          await page.mouse.click(...at);
          lights.push(await bright());
        }
        const [soft, full, out] = lights;
        return (is.join() === "glacier,122" && full > soft + 50 && soft > out + 50) || [is, at, lights];
      },
      controls: async (page) => {
        // The page ends with the foldable's own picker and arc, which know of each other. They come after the first ones here.
        await page.locator('#fold [role="slider"]').last().focus();
        await page.keyboard.press("Home");
        await page.waitForTimeout(700);
        const is = await page.evaluate(() => [document.querySelector("phone-sim").fold, ...[...document.querySelectorAll('#postures [aria-checked="true"]')].map((e) => e.textContent)]);
        return (is[0] === 0 && is.includes("Closed")) || is;
      },
      keyboard: async (page) => {
        for (const k of ["a", "b"]) await page.locator(`[data-phone-sim-keyboard][data-open] [data-k="${k}"]`).click();
        const value = await page.evaluate(() => document.querySelector("input").value);
        return value === "ab" || value;
      },
      "mouse-as-finger": async (page) => {
        await page.evaluate(() => { window.touched = []; document.querySelector("phone-sim main").addEventListener("touchstart", () => window.touched.push("start")); document.querySelector(".map").addEventListener("touchend", () => window.touched.push("map")); });
        await page.locator("phone-sim main").click();
        await page.locator(".map").click();
        const touched = await page.evaluate(() => window.touched);
        return touched.join() === "start,map" || touched;
      },
      "whole-site": async (page) => {
        await page.evaluate(() => (document.querySelector("phone-sim").orientation = "landscape"));
        await page.waitForTimeout(500);
        const is = await page.evaluate(() => { const { documentElement: html } = document.querySelector("iframe").contentDocument; return [html.dataset.phoneSimOrientation, html.style.getPropertyValue("--phone-sim-safe-left").trim()]; });
        return is.join() === "landscape,62px" || is;
      },
    };
    for (const { name, html } of WALKS) {
      const { context, page, errors, quiet } = await visit();
      await context.route(`${SITE}/**`, (route) => {
        const { pathname } = new URL(route.request().url());
        const file = join(made, pathname.slice(1));
        if (pathname === `/${name}`) return route.fulfill({ contentType: "text/html", body: `<!doctype html><title>${name}</title><link rel="stylesheet" href="/style.css">${html}<script type="module" src="/${name}.js"></script>` });
        if (pathname !== "/" && existsSync(file)) return route.fulfill({ contentType: TYPES[extname(file)], body: readFileSync(file) });
        return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>A page</title><p>A page of the same site" });
      });
      await page.goto(`${SITE}/${name}`);
      const works = await page.waitForFunction(MADE[name], undefined, { timeout: 20000 }).then(() => true, () => false);
      const tiny = await page.evaluate(small);
      const does = works && (await WORKS[name](page, quiet).catch((error) => error.message.split("\n")[0]));
      say(`the code of /docs/${name}/ runs as it is printed, has its size and does its work`, does === true && tiny.length === 0 && errors.length === 0, [works, tiny, does, errors.slice(0, 5)]);
      await context.close();
    }
    rmSync(made, { recursive: true, force: true });
  }

  /* ---------- the apps on those pages, and what one can do with them ---------- */
  if (PARTS.includes("apps-1")) {
    // A finish picked on another page stays the site's, on the page that offers all of them too.
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const { context, page, pause } = await visit({ width, height });
      await page.goto(`${SITE}/docs/`);
      await page.evaluate(() => sessionStorage.setItem("phone-sim-colour", "glacier"));
      await page.goto(SITE + PHONES);
      await pause(1500);
      const has = () => page.evaluate(() => [document.documentElement.dataset.colour, sessionStorage.getItem("phone-sim-colour"), document.querySelector('[name="finish"]:checked').value, document.querySelector("[data-snippet]").textContent.includes('finish="glacier"')].join());
      const came = await has();
      await page.goto(`${SITE}/docs/`);
      const left = await page.evaluate(() => document.documentElement.dataset.colour);
      say(`the finish one came with stays, ${width} px wide`, came === "glacier,glacier,glacier,true" && left === "glacier", [came, left]);
      await context.close();
    }

    // What one chooses is what the element is told, and what the line of markup says.
    {
      const { context, page, pause, quiet } = await visit();
      await page.goto(SITE + PHONES);
      await there(page, true);
      await page.locator(".dp-app input").fill("Two pairs of socks");
      await page.locator("[data-plus]").click();
      for (const value of ["iphone-duo", "sand", "sage"]) await page.locator(`.dp-words input[value="${value}"]`).evaluate((e) => e.click());
      await pause(1700);
      const told = await page.evaluate(() => { const e = document.querySelector(".dp [data-phone-sim]"); return [e.getAttribute("preset"), e.getAttribute("finish"), document.documentElement.dataset.colour, document.querySelector("[data-snippet]").textContent, document.querySelector(".dp-app input").value, document.querySelector("[data-count]").textContent, getComputedStyle(document.querySelector(".dp .dp-app")).backgroundColor]; });
      say("the phone, its finish and its colors are the chosen ones, and the app has stayed", told.slice(0, 3).join() === "iphone-duo,sage,sage" && told[3].startsWith('<phone-sim preset="iphone-duo" finish="sage" style="--phone-sim-bg: #f6efe2') && told.slice(4).join("|") === "Two pairs of socks|5|rgb(246, 239, 226)", told);
      // The foldable folds, and only its own ways to be held can be reached.
      const [ways, halves] = [[], []];
      for (const value of ["upright", "half", "closed", "open"]) {
        await page.locator(`[name="folded"][value="${value}"]`).evaluate((e) => e.click());
        await pause(1700);
        await quiet(); // a slow computer still folds it
        ways.push(await page.evaluate(() => { const e = document.querySelector(".dp [data-phone-sim]"); return [e.getAttribute("orientation"), e.getAttribute("fold"), document.querySelector("[data-snippet]").textContent.match(/ (?:orientation|fold)="[^"]+"/)?.[0] ?? "", e.dataset.phoneSimWeight, document.querySelector(".dp-app input").value].join(); }));
        halves.push(await page.evaluate(() => getComputedStyle(document.querySelector(".dp-second")).visibility));
        if (value !== "half") continue;
        // One can use it there: a tick, by a hand on the tilted glass.
        await page.locator(".dp-second label").nth(3).click({ timeout: 5000 * PACE }).catch(() => {});
        halves.push(await page.evaluate(() => { const { width, height } = document.querySelector(".dp-second").getBoundingClientRect(); return `${width > 120 && height > 200} ${[...document.querySelectorAll(".dp-second input")].map((e) => Number(e.checked)).join("")}`; }));
      }
      say("the other half of the Duo has something of its own while it is half open, and only then", halves.join() === "hidden,visible,true 11010,hidden,hidden", halves);
      const seen = () => page.evaluate(() => ["orientation", "folded"].map((of) => getComputedStyle(document.querySelector(`[data-of="${of}"]`)).visibility).join());
      const duo = await seen();
      await page.locator('.dp-words input[value="iphone-air"]').evaluate((e) => e.click());
      await pause(700);
      await quiet();
      say("the Duo opens, stands, folds and closes, says so in the markup, and other phones keep their two ways", ways.join("|") === 'landscape,180, orientation="landscape",3d,Two pairs of socks|portrait,122, fold="122",3d,Two pairs of socks|portrait,0, fold="0",3d,Two pairs of socks|portrait,180,,3d,Two pairs of socks' && duo === "hidden,visible" && (await seen()) === "visible,hidden", [ways, duo, await seen()]);
      await context.close();
    }

    // The light frame shows the same list on the Duo's right half, from the hinge to the edge of the glass, and only there.
    {
      const { context, page, pause } = await visit({ width: 900, height: 800 }, withoutWebgl);
      await page.goto(SITE + PHONES);
      await there(page, false);
      const seen = [];
      for (const value of ["half", "iphone-duo", "closed", "half", "android"]) {
        await page.locator(`.dp-words input[value="${value}"]`).evaluate((e) => e.click());
        await pause(900);
        seen.push(await page.evaluate(() => { const [p, s] = [".dp [data-phone-sim]", ".dp-second"].map((q) => document.querySelector(q).getBoundingClientRect()); return s.width === 0 ? "none" : Math.abs(s.left - (p.left + p.width / 2)) < 1 && s.right < p.right - 5 && s.right > p.right - 30 && s.top > p.top + 5 && s.bottom < p.bottom - 5 ? "right half" : [p, s].map((r) => [r.left, r.top, r.right, r.bottom].map(Math.round).join(" ")).join("/"); }));
      }
      say("in the light frame too, the other half of the Duo has its list while it is half open", seen.join() === "none,right half,none,right half,none", seen);
      await context.close();
    }

    // The mouse in the app of three pages, on the tilted glass and on the light frame.
    for (const [width, height, solid] of [[1440, 900, true], [900, 800, false]]) {
      const { context, page, errors, pause, beat, quiet } = await visit({ width, height }, solid ? undefined : withoutWebgl);
      const name = `the mouse swipe, ${solid ? "in 3D" : "in the light frame"}`;
      await page.goto(SITE + SWIPE);
      await there(page, solid);
      await page.evaluate(() => scrollTo({ top: document.querySelector(".dp-view").getBoundingClientRect().top + scrollY - 84, behavior: "instant" }));
      await pause(1700);
      await quiet();
      const now = () => page.evaluate(() => `${[...document.querySelectorAll("[data-demo-dot]")].findIndex((e) => e.ariaPressed === "true") + 1}: ${document.querySelector("[data-demo-said]").textContent}`);
      const got = [];
      const drag = async (selector, dx, held = 0) => {
        const box = await page.locator(selector).first().boundingBox();
        const [x, y] = [box.x + box.width / 2 - dx / 2, box.y + box.height / 2];
        await page.mouse.move(x, y);
        await page.mouse.down();
        await beat(held);
        for (let i = 1; i <= 10; i += 1) { await page.mouse.move(x + (dx * i) / 10, y); await beat(16); }
        const along = await page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector("[data-demo-track]")).transform).e);
        await page.mouse.up();
        await pause(800);
        got.push(await now());
        return along;
      };
      await page.locator("[data-demo-tap]").click();
      await pause(100);
      got.push(await now());
      await drag("[data-demo-paragraph]", -18);
      await drag("[data-demo-paragraph]", -60, 650);
      await page.evaluate(() => getSelection().removeAllRanges());
      await drag("[data-demo-chips]", -60);
      const along = await drag("[data-demo-tap]", -90);
      await drag('[data-demo-page="1"] input', -50);
      await drag("[data-demo-keep]", 50);
      await drag('[data-demo-page="1"] .ms-title', -90);
      await drag("[data-demo-page='2'] pre", -50);
      await drag("[data-demo-page='2'] .ms-title", -90);
      const [taps, level] = await page.evaluate(() => [document.querySelector("[data-demo-count]").textContent, Number(document.querySelector("[data-demo-keep]").ariaValueNow)]);
      const wanted = ["1: A click on the button", "1: Under 24 px: it went back", /^1: \d+ characters? selected$/, "1: The strip scrolls by itself", "2: A swipe to page 2 of 3", "2: The field keeps its own drag", "2: The slider keeps its own drag", "3: A swipe to page 3 of 3", /^3: (\d+ characters? selected|The code keeps its own drag)$/, "3: A swipe, but no page that way"];
      say(`${name}: each press does what the page says, and the line says it`, wanted.every((want, i) => (want instanceof RegExp ? want.test(got[i]) : want === got[i])) && taps === "1" && level > 55 && level < 85, [got, taps, level]);
      say(`${name}: the page keeps under the mouse on the way`, along < -110 && along > -260, along);
      await page.locator("[data-demo-pager]").focus();
      await page.keyboard.press("ArrowLeft");
      await pause(700);
      say(`${name}: an arrow key turns back, and nothing is wrong`, (await now()) === "2: Page 2 of 3" && errors.length === 0, [await now(), errors]);
      // A press whose end the window never hears of is forgotten: what one does elsewhere on the page is none of the phone's.
      const text = await page.locator('[data-demo-page="1"] .ms-title').boundingBox();
      await page.mouse.move(text.x + 10, text.y + 10);
      await page.mouse.down();
      await page.evaluate(() => dispatchEvent(new Event("blur")));
      await page.locator("h1").hover();
      await page.mouse.up();
      await pause(200);
      say(`${name}: a press let go outside of the window is forgotten`, (await now()) === "2: Page 2 of 3", await now());
      await context.close();
    }
  }
  if (PARTS.includes("apps-2")) {
    // One app in five frameworks: the phone stays, and each app keeps its own count.
    {
      const { context, page, errors, pause, beat, quiet } = await visit();
      const loaded = [];
      page.on("request", (request) => loaded.push(request.url()));
      await page.goto(SITE + FRAMEWORKS);
      await there(page, true);
      await pause(1700);
      await quiet();
      const early = loaded.filter((url) => /(React|Vue|Svelte)Phone/.test(url));
      const first = await look(page);
      // Told of each change, and not at every picture: a page that asks for pictures never comes to rest.
      await page.evaluate(() => { window.most = 0; const count = () => (window.most = Math.max(window.most, document.querySelectorAll('[data-phone-sim-3d="body"]').length)); new MutationObserver(count).observe(document.body, { childList: true, subtree: true }); count(); });
      const choose = (id) => page.locator(`[name="framework"][value="${id}"]`).evaluate((e) => e.click());
      const shown = (id) => page.waitForFunction((want) => [...document.querySelectorAll("[data-fw]:not([hidden])")].map((e) => e.dataset.fw).join() === want, id, { timeout: 15000 });
      const got = [];
      for (const [id, n] of [["html", 1], ["react", 2], ["vue", 3], ["svelte", 4], ["astro", 0]]) {
        await choose(id);
        await shown(id);
        await there(page, true);
        await pause(900);
        for (let i = 0; i < n; i += 1) await page.locator("[data-fw]:not([hidden]) .fw-add").click();
        await page.locator('.dp-switch [role="radio"]').nth(1).click();
        await page.waitForFunction(() => document.querySelector("[data-fw]:not([hidden]) [data-phone-sim]").dataset.phoneSim === "inactive", undefined, { timeout: 20000 });
        await pause(500);
        await page.locator('.dp-switch [role="radio"]').nth(0).click();
        await there(page, true);
        await pause(1700);
        await quiet();
        const { state, count, bodies, frame } = await look(page);
        const code = await page.evaluate(() => [...document.querySelectorAll("[data-code]")].filter((e) => getComputedStyle(e).visibility === "visible").map((e) => e.dataset.code).join());
        got.push([id, state, count, bodies, code, Math.max(...["l", "t", "w", "h"].map((k) => Math.abs(frame[k] - first.frame[k]))) < 1]);
      }
      say("a framework loads once it is chosen, and not before", early.length === 0 && ["React", "Vue", "Svelte"].every((name) => loaded.some((url) => url.includes(`${name}Phone`))), [early, loaded.filter((url) => /Phone/.test(url))]);
      say("each app counts in its own framework, keeps its count without the frame, and the phone stays where it was", got.every(([id, state, count, bodies, code, stays], n) => state === "active" && count === String((n + 1) % 5) && bodies === 1 && code === id && stays), got);
      for (const id of ["html", "react", "vue", "svelte", "vue"]) { await choose(id); await beat(90); }
      await shown("vue");
      await there(page, true);
      await pause(2500);
      const end = await look(page);
      say("chosen quickly, the last one is there, with one body and never two", end.count === "3" && end.weight === "3d" && end.bodies === 1 && (await page.evaluate(() => window.most)) === 1 && errors.length === 0, [end, await page.evaluate(() => window.most), errors]);
      // The new phone stands as the old one did, and one can go on turning it: by keys, by a word on the ring.
      const slider = page.locator('.dp [data-phone-sim-control="ring"] [role="slider"]');
      const turned = async () => { await pause(1500); await quiet(); return Number(await slider.getAttribute("aria-valuenow")); };
      const change = async (id) => { await choose(id); await shown(id); await there(page, true); return turned(); };
      const faces = [await turned()];
      await slider.focus();
      await page.keyboard.press("End");
      faces.push(await turned());
      // Two changes at once: while the light of the new phone's ring still comes, the phone itself stands.
      await choose("astro");
      await shown("astro");
      await there(page, true);
      await beat(120);
      faces.push(await change("react"));
      await slider.focus();
      await page.keyboard.press("Home");
      faces.push(await turned(), await change("svelte"));
      // From the front one sees no other word; a little to the side there is one more.
      await slider.focus();
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      await turned();
      await page.locator('.dp [data-phone-sim-control="ring"] button:visible').filter({ hasText: "Side" }).first().click();
      faces.push(await turned());
      await slider.focus();
      await page.keyboard.press("End");
      await beat(120); // still on its way, and once more while the first of two frames is only fading in
      await choose("vue");
      await shown("vue");
      await there(page, true);
      faces.push(await change("html"));
      say("after another framework the phone stands as before and turns on: by End, Home and the words, and never stops halfway", faces.map((v, i) => (i === 0 || i === 6 ? v : Math.abs(v))).join() === "-32,180,180,0,0,90,-32", faces);
      await page.locator('#view [role="radio"]').nth(1).click();
      await page.waitForFunction(() => document.documentElement.dataset.view === "mobile" && document.documentElement.dataset.moving === undefined, undefined, { timeout: 15000 });
      const inner = page.frameLocator("#phone iframe");
      await inner.locator('[name="framework"][value="svelte"]').evaluate((e) => e.click());
      await page.waitForFunction(() => document.querySelector("#phone iframe").contentDocument.querySelector('[data-fw="svelte"]:not([hidden])') !== null, undefined, { timeout: 15000 });
      await pause(900);
      const inside = await look(page, true);
      say("in the Mobile view one chooses too, and the app has no frame", inside.state === "inactive" && inside.chrome === 0 && inside.app.w > 340 && inside.over <= 0, inside);
      await context.close();
    }

    // A finger on a real phone turns the pages of the app: in the phone, and alone where there is no room for one. (Only
    // Chromium lets a check be a finger.)
    if (engine === "chromium") for (const [name, high] of [["in the phone", 844], ["alone", 460]]) {
      const { context, page, errors, pause, beat, quiet } = await visit({ width: 390, height: high, isMobile: true, hasTouch: true });
      await page.goto(SITE + SWIPE);
      await pause(400);
      if (high > 480) {
        await toDemo(page);
        await there(page, true);
      } else await page.locator("[data-demo-paragraph]").scrollIntoViewIfNeeded();
      await pause(1200);
      await quiet(); // where the page is to be touched, the phone has stopped turning
      const box = await page.locator("[data-demo-paragraph]").boundingBox();
      const finger = await context.newCDPSession(page);
      const touch = (type, x) => finger.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: box.y + box.height / 2 }] });
      await touch("touchStart", box.x + box.width * 0.85);
      for (let i = 1; i <= 10; i += 1) { await touch("touchMove", box.x + box.width * (0.85 - i * 0.07)); await beat(16); }
      await touch("touchEnd");
      await pause(900);
      const on = await page.evaluate(() => [[...document.querySelectorAll("[data-demo-dot]")].findIndex((e) => e.ariaPressed === "true"), document.querySelector('[data-demo-page="0"]').inert, document.querySelector(".dp [data-phone-sim-status-bar]").getClientRects().length]);
      say(`a finger on a real phone turns the pages too, ${name}`, on.join() === `1,true,${high > 480 ? 1 : 0}` && errors.length === 0, [on, errors]);
      // The slider keeps a finger's drag too.
      if (high <= 480) await page.locator("[data-demo-keep]").scrollIntoViewIfNeeded();
      await pause(500);
      const slider = await page.locator("[data-demo-keep]").boundingBox();
      box.y = slider.y;
      box.height = slider.height;
      await touch("touchStart", slider.x + slider.width * 0.8);
      const shift = [];
      for (let i = 1; i <= 10; i += 1) { await touch("touchMove", slider.x + slider.width * (0.8 - i * 0.06)); await beat(16); shift.push(await page.evaluate(() => Math.round(new DOMMatrix(getComputedStyle(document.querySelector("[data-demo-track]")).transform).e))); }
      await touch("touchEnd");
      await pause(900);
      const kept = await page.evaluate(() => [[...document.querySelectorAll("[data-demo-dot]")].findIndex((e) => e.ariaPressed === "true"), Number(document.querySelector("[data-demo-keep]").ariaValueNow)]);
      say(`a finger on the slider moves the slider, and the page stays, ${name}`, kept[0] === 1 && kept[1] < 30 && new Set(shift).size === 1, [kept, shift]);
      await context.close();
    }

    // A framework whose script is lost on the way, and Astro's second try with it: picked once more, it comes.
    {
      // In the light frame, so that a slow machine has nothing else to do between the two clicks.
      const { context, page, errors, pause, beat } = await visit({ width: 900, height: 800, cuts: /VuePhone/ }, withoutWebgl);
      let [lost, asked] = [true, 0];
      await page.route(/VuePhone/, (route) => { asked += 1; return lost ? route.abort() : route.continue(); });
      await page.goto(SITE + FRAMEWORKS);
      await there(page, false);
      const word = page.locator(".fw-words label").filter({ hasText: "Vue" });
      const shown = () => page.evaluate(() => document.querySelector("[data-fw]:not([hidden])").dataset.fw);
      await word.click();
      await beat(200);
      await word.click(); // while Astro still waits for its own second try: there is no other one beside it
      await pause(3000);
      const without = [await shown(), asked];
      lost = false;
      await word.click();
      await page.waitForFunction(() => document.querySelector("[data-fw]:not([hidden])").dataset.fw === "vue", undefined, { timeout: 8000 }).catch(() => {});
      await pause(500);
      // Astro says of the loss that it was one; nothing else is wrong.
      const wrong = errors.filter((text) => !text.startsWith("[astro-island] Error hydrating"));
      say("a framework that was lost on its way comes when one picks it once more, with one try at a time", without.join() === "html,2" && (await shown()) === "vue" && asked === 3 && wrong.length === 0, [without, await shown(), asked, errors]);
      await context.close();
    }
  }
  if (PARTS.includes("apps-3")) {
    // The first picture, before any script, has the phone at the size it keeps.
    for (const path of [PHONES, SWIPE, FRAMEWORKS]) {
      const sizes = [];
      for (const javaScriptEnabled of [false, true]) {
        const { context, page, pause } = await visit({ width: 900, height: 800, javaScriptEnabled }, javaScriptEnabled ? withoutWebgl : undefined);
        await page.goto(SITE + path);
        if (javaScriptEnabled) await there(page, false);
        await pause(1200);
        sizes.push(await page.locator(".dp [data-phone-sim]:visible").first().boundingBox());
        await context.close();
      }
      say(`${path}: the phone doesn't grow when the script starts`, Math.abs(sizes[0].width - sizes[1].width) < 0.5 && Math.abs(sizes[0].height - sizes[1].height) < 0.5, sizes);
    }

    // With less motion asked for, nothing of the pages' own glides.
    {
      const { context, page, pause } = await visit({ reducedMotion: "reduce" });
      const gliding = [];
      for (const path of [PHONES, SWIPE, FRAMEWORKS, CONTROLS, KEYBOARD, WHOLE, SOLID]) {
        await page.goto(SITE + path);
        await there(page, true);
        await pause(700);
        gliding.push(...(await page.evaluate(() => [...document.querySelectorAll(".dp *, .phone-choices *, .fw-codes > *")].filter((e) => e.closest("[data-phone-sim-control]") === null && !e.matches("[data-phone-sim], [data-phone-sim] > :is([data-phone-sim-status-bar], [data-phone-sim-home-indicator]), [data-phone-sim-3d]")).filter((e) => Math.max(...getComputedStyle(e).transitionDuration.split(",").map(parseFloat)) > 0.01).map((e) => `${e.tagName}.${e.className}`))));
      }
      say("with less motion asked for, nothing of the pages' own glides", gliding.length === 0, [...new Set(gliding)].slice(0, 8));
      await context.close();
    }

    // What is written in the apps can be read where it stands, in every finish: measured in the picture, with the text taken away.
    {
      const { context, page, pause } = await visit({ width: 900, height: 800 }, withoutWebgl);
      const dim = [];
      /** The least contrast of each text on the glass with the ground that is really behind it. */
      const measure = async (name) => {
        const texts = await page.evaluate(() => {
          const got = [];
          for (const glass of document.querySelectorAll(".dp :is(.dp-app, .dp-second)")) {
            const edge = glass.getBoundingClientRect();
            const walk = document.createTreeWalker(glass, NodeFilter.SHOW_TEXT);
            for (let node = walk.nextNode(); node; node = walk.nextNode()) {
              const e = node.parentElement;
              const range = document.createRange();
              range.selectNodeContents(node);
              const r = range.getBoundingClientRect();
              if (!node.textContent.trim() || r.width === 0 || e.closest("[inert]") || r.left < edge.left || r.right > edge.right || r.top < edge.top || r.bottom > edge.bottom) continue;
              let clear = 1;
              for (let p = e; p !== glass; p = p.parentElement) clear *= Number(getComputedStyle(p).opacity);
              got.push({ text: node.textContent.trim().slice(0, 24), box: [r.left, r.top, r.width, r.height], colour: getComputedStyle(e).color, clear });
            }
            // What is typed may stand anywhere in its field.
            for (const e of glass.querySelectorAll("input:not([type=checkbox]), textarea")) {
              const [r, css] = [e.getBoundingClientRect(), getComputedStyle(e)];
              if (e.value === "" || r.top < edge.top || r.bottom > edge.bottom) continue;
              const k = r.width / e.offsetWidth;
              const [x, y] = [parseFloat(css.paddingLeft) * k, parseFloat(css.paddingTop) * k];
              got.push({ text: `typed: ${e.value.slice(0, 16)}`, box: [r.left + x, r.top + y, r.width - 2 * x, r.height - 2 * y], colour: css.color, clear: 1 });
            }
          }
          return got;
        });
        const veil = await page.addStyleTag({ content: ".dp :is(.dp-app, .dp-second) * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-decoration: none !important; transition: none !important; }" });
        const picture = (await page.screenshot()).toString("base64");
        await veil.evaluate((e) => e.remove());
        return page.evaluate(async ({ texts, picture, name }) => {
          const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob());
          const c = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height }).getContext("2d", { willReadFrequently: true });
          c.drawImage(image, 0, 0);
          const k = image.width / innerWidth;
          const light = (rgb) => { const [r, g, b] = rgb.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
          return texts.map(({ text, box, colour, clear }) => {
            const [, r, g, b, a = 1] = colour.match(/([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[, /]+([\d.]+))?/).map(Number);
            const { data } = c.getImageData(...box.map((v) => Math.max(1, Math.round(v * k))));
            const ratios = [];
            for (let i = 0; i < data.length; i += 4 * 5) { const ground = [data[i], data[i + 1], data[i + 2]]; const [p, q] = [light([r, g, b].map((v, n) => v * (a || 1) * clear + ground[n] * (1 - (a || 1) * clear))), light(ground)]; ratios.push((Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05)); }
            // A pixel or two of an edge that runs through is no ground.
            ratios.sort((x, y) => x - y);
            return [name, text, Number(ratios[Math.floor(ratios.length * 0.02)].toFixed(2))];
          });
        }, { texts, picture, name });
      };
      for (const path of [PHONES, SWIPE, FRAMEWORKS, CONTROLS, KEYBOARD, SOLID]) {
        await page.goto(SITE + path);
        // That page has its phone only with its body; its app is the same in the light frame.
        if (path === SOLID) await page.addStyleTag({ content: ".beside.beside.beside.only-3d { display: block !important; }" });
        await there(page, false);
        if (path === CONTROLS) await page.locator('.dp-words input[value="fold"]').evaluate((e) => e.click()); // with its other half
        if (path === KEYBOARD) await page.evaluate(() => { for (const e of document.querySelectorAll(".tour :is(input, textarea)")) e.value = "A window seat, please"; });
        await page.evaluate(() => scrollTo({ top: document.querySelector(".dp-view").getBoundingClientRect().top + scrollY - 90, behavior: "instant" }));
        if (path === PHONES) for (const value of ["iphone-duo", "half"]) await page.locator(`.dp-words input[value="${value}"]`).evaluate((e) => e.click());
        await page.evaluate(() => scrollTo({ top: document.querySelector(".dp-view").getBoundingClientRect().top + scrollY - 90, behavior: "instant" }));
        await pause(1200);
        const grounds = [["burgundy"], ["glacier"], ["silver"], ["black"], ["orange"], ["navy"], ["sage"], ["lavender"], ...(path === PHONES ? [["burgundy", "graphite"], ["burgundy", "sand"], ["burgundy", "ocean"]] : [])];
        for (const [finish, theme] of grounds) {
          await page.evaluate(([colour, of]) => { document.documentElement.dataset.colour = colour; if (of) document.querySelector(`.dp-words input[value="${of}"]`).click(); }, [finish, theme]);
          await page.evaluate(() => scrollTo({ top: document.querySelector(".dp-view").getBoundingClientRect().top + scrollY - 90, behavior: "instant" }));
          await pause(500);
          dim.push(...(await measure(`${path} ${finish} ${theme ?? ""}`)));
        }
      }
      const least = [...dim].sort((a, b) => a[2] - b[2]);
      say(`what is written in the apps reaches 4.5 to 1 in every finish (${dim.length} texts, the least ${least[0][2]})`, dim.length > 200 && least[0][2] >= 4.5, least.slice(0, 8));
      await context.close();
    }

    // One ring round what has the focus, and it can be seen: 3 to 1 on what is around it.
    {
      const { context, page } = await visit({ colorScheme: "light" });
      const wrong = [];
      for (const path of [PHONES, SWIPE, FRAMEWORKS, CONTROLS, KEYBOARD, WHOLE, SOLID]) {
        await page.goto(SITE + path);
        await there(page, true);
        await page.keyboard.press("Tab"); // one uses the keys here
        // What is round stays round with the focus on it.
        const round = await page.evaluate(() => [...document.querySelectorAll(".dp :is(button, input:not([type]), input[type=text])")].filter((e) => e.getClientRects().length > 0 && !e.closest("[inert]")).filter((e) => { document.activeElement?.blur(); const before = getComputedStyle(e).borderRadius; e.focus({ focusVisible: true, preventScroll: true }); return before !== "0px" && getComputedStyle(e).borderRadius !== before; }).map((e) => e.ariaLabel ?? e.textContent.trim()));
        for (const name of round) wrong.push([path, name, "loses its shape"]);
        const rings = await page.evaluate(() => [...document.querySelectorAll(".dp :is(button, input, textarea, pre, [tabindex]), .phone-choices :is(input, button:not(.copy))")].filter((e) => e.getClientRects().length > 0 && !e.closest("[inert], [data-phone-sim-control], [data-of='folded']") && !e.matches("[data-phone-sim-3d]") && getComputedStyle(e).visibility === "visible").map((e) => {
          e.focus({ focusVisible: true, preventScroll: true });
          // Not the rim of the phone, which is an outline too, nor what a radio button has that nobody sees.
          const seen = (one) => !one.matches("[data-phone-sim]") && getComputedStyle(one).opacity !== "0";
          const drawn = [e, ...document.querySelectorAll(".dp *, .phone-choices *")].filter((one, i, all) => all.indexOf(one) === i && seen(one) && getComputedStyle(one).outlineStyle !== "none" && parseFloat(getComputedStyle(one).outlineWidth) > 0 && (one === e || one.contains(e) || one.previousElementSibling === e));
          return [e.ariaLabel ?? e.value ?? e.textContent.trim().slice(0, 16), drawn.length, drawn.map((one) => getComputedStyle(one).outlineColor).join(), e.closest(".dp-app, .dp-second") !== null];
        }));
        const accent = await page.evaluate(() => { const i = document.createElement("i"); i.style.color = "var(--site-accent)"; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; });
        for (const [name, count, colour, inside] of rings) if (count !== 1 || colour !== (inside ? "rgb(255, 255, 255)" : accent)) wrong.push([path, name, count, colour]);
        if (rings.length < 5) wrong.push([path, "too few to focus", rings.length]);
      }
      say("what has the focus has one ring, white on the glass and the accent beside it", wrong.length === 0, wrong.slice(0, 8));
      await context.close();
    }

    // The name stays on one line even where there is no room for it, and is copied with a plain hyphen.
    {
      const { context, page } = await visit({ width: 390, height: 844 });
      const broken = [];
      for (const path of ["/", SWIPE, "/docs/", "/use-cases/react-device-mockup/"]) {
        await page.goto(SITE + path);
        const [all, bad] = await page.evaluate(() => { const names = [...document.querySelectorAll("#site no-break")].filter((e) => e.getClientRects().length > 0); for (const e of names) Object.assign(e.parentElement.style, { width: "3ch", display: "block" }); return [names.length, names.filter((e) => e.getClientRects().length !== 1 || e.textContent !== "phone-sim").length]; });
        if (all === 0 || bad > 0) broken.push([path, all, bad]);
      }
      say("the name stays on one line, on every kind of page", broken.length === 0, broken);
      await context.close();
    }

    // A real phone, upright and on its side, with a script or without.
    for (const path of [PHONES, SWIPE, FRAMEWORKS]) for (const lies of [false, true]) for (const script of [true, false]) await onRealPhone(path, script, lies);
  }

  /* ---------- the foldable page: a site in the phone at Safari's sizes, folded by hand, and other people's sites ---------- */
  if (PARTS.includes("foldable")) {
    const FOLDABLE = "/use-cases/foldable-phone/";
    const ALONE = "allow-scripts allow-same-origin allow-forms";
    /**
     * The page with what every check of it needs. `solid`: its phone has the 3D body. Without a graphics card it goes from one
     * way to the next at once, since each would take half a minute; that it comes to rest from a drag is tried with its motion.
     */
    const fold = async (options = {}, { solid = true, before } = {}) => {
      const got = await visit({ ...(PACE > 1 && { reducedMotion: "reduce" }), ...options }, before);
      const { page, pause, quiet } = got;
      // Another site: it says how often it was asked for, and whether it is still the same document.
      let asked = 0;
      await page.route("https://walks.test/**", (route) => {
        asked += 1;
        const page = (body) => route.fulfill({ contentType: "text/html", body: `<!doctype html><title>Another</title>${body}` });
        const refuses = { "/deny": { "x-frame-options": "DENY" }, "/none": { "content-security-policy": "frame-ancestors 'none'" } }[new URL(route.request().url()).pathname];
        if (refuses !== undefined) return route.fulfill({ contentType: "text/html", headers: refuses, body: "not here" });
        // Back to this site, or to another server on this computer.
        const to = { "/home": SITE + FOLDABLE, "/example": `${SITE}/examples/seven-walks/`, "/near": `${BARE}/docs/` }[new URL(route.request().url()).pathname];
        if (to === undefined) return page("<body style='height:3000px'>another site");
        // Playwright's WebKit can't be sent on, and Chromium keeps a page of the web from going to this computer by itself.
        return engine === "webkit" ? page(`<script>location.replace(${JSON.stringify(to)})</script>`) : route.fulfill({ status: 302, headers: { location: to } });
      });
      const rest = async () => { await pause(1500); await quiet(); };
      const start = async () => {
        await page.waitForFunction((body) => { const phone = document.querySelector(".dp-fold [data-phone-sim]"); return document.querySelector("[data-twin]").contentWindow?.walks !== undefined && document.querySelector('.arc [role="slider"]') !== null && (!body || phone.dataset.phoneSimWeight === "3d"); }, solid);
        await rest();
      };
      await page.goto(SITE + FOLDABLE);
      await start();
      const way = async (id) => { await page.locator(`.ruler label:has([value="${id}"])`).click(); await rest(); };
      const arc = page.locator('.arc [role="slider"]');
      const bend = async () => { await arc.focus(); for (let i = 0; i < 5; i += 1) await page.keyboard.press("ArrowDown"); await rest(); };
      const enter = async (address) => { await page.fill("#address", address); await page.press("#address", "Enter"); await rest(); };
      /** How the phone is held, the size of the page on its glass, and the row of the table that is lit. */
      const held = () => page.evaluate(() => { const host = document.querySelector(".dp-fold"); const { width, height } = getComputedStyle(host.querySelector("[data-theirs]") ?? host.querySelector("[data-ours]")); return [host.dataset.box, Number(host.querySelector("[data-phone-sim]").getAttribute("fold")), parseFloat(width), parseFloat(height), document.querySelector("tr[data-now]")?.cells[0].textContent].join(); });
      const other = () => page.frames().find((one) => one.url().startsWith("https://walks.test/"));
      return { ...got, start, rest, way, arc, bend, enter, held, other, asked: () => asked };
    };

    {
      const { context, page, errors, beat, pause, rest, way, arc, bend, held, rests, shot } = await fold();
      const seen = [await held()];
      for (const id of ["closed", "side", "upright"]) { await way(id); seen.push(await held()); }
      say("the page in the foldable has the four sizes that Safari gives it", seen.join(" ") === "open,180,951,585,Open closed,0,382,580,Closed side,0,594,368,Closed, turned upright,180,669,867,Open, turned", seen);

      // A walk that is picked stays picked, on both halves too, and the page is never loaded again.
      const walks = () => Promise.all(["ours", "twin"].map((which) => page.evaluate((name) => { const { document: d, kept } = document.querySelector(`[data-${name}]`).contentWindow; return `${d.querySelector("#name").textContent}${kept ? " kept" : ""}`; }, which)));
      await page.evaluate(() => { for (const which of ["ours", "twin"]) document.querySelector(`[data-${which}]`).contentWindow.kept = true; document.querySelector("[data-ours]").contentDocument.querySelectorAll("button")[1].click(); });
      await bend();
      const laptop = await held();
      await way("upright");
      const flat = await held();
      await way("open");
      await bend();
      await shot("foldable-half");
      say("half open our example lies over both halves, and the chosen width flattens the phone again", [laptop, flat, await held()].join(" ") === "laptop,130,669,867,Open, turned upright,180,669,867,Open, turned folded,130,951,585,Open" && (await walks()).join() === "The bridge kept,The bridge kept", [laptop, flat, await held(), await walks()]);
      await way("open");

      // Whichever way it is let go, one never looks at two dark halves.
      const moves = (on) => page.emulateMedia({ reducedMotion: on || PACE === 1 ? "no-preference" : "reduce" });
      const dark = [];
      for (const [id, path, end] of [["open", [0.2, 1, 0.75], "closed,0"], ["open", [0.4, 0.55, 0.62], "closed,0"], ["closed", [0.52, 0.25], "folded,90"]]) {
        await way(id);
        await moves(true);
        const { x, y, width, height } = await arc.boundingBox();
        const [left, top] = [x + width / 2, y + height / 2];
        await page.mouse.move(left, top);
        await page.mouse.down();
        for (const part of path) { await page.mouse.move(left - 10, top + (id === "open" ? 1 : -1) * part * 206, { steps: part === 1 ? 1 : 6 }); await beat(40); }
        // Held still for a moment, so that it is let go right there, nearly closed, and not thrown on.
        await pause(200);
        const from = Number(await arc.getAttribute("aria-valuenow"));
        await page.mouse.up();
        // The page changes over when the body has come there, which takes long without a graphics card.
        const now = async () => (await held()).split(",").slice(0, 2).join();
        for (let n = 0; n < 240 && (await now()) !== end; n += 1) await pause(250);
        await pause(500);
        const at = await now();
        if (!(from > 0 && from < 90) || at !== end) dark.push([id, path, from, at]);
        await moves(false);
        await rest();
      }
      say("a foldable that is let go comes to rest where there is a page to be seen", dark.length === 0, dark);
      say("the foldable page comes to rest, without errors", (await rests()) === "true,0,0" && errors.length === 0, [await rests(), errors]);
      await context.close();
    }

    {
      const { context, page, errors, pause, start, way, bend, enter, held, other, asked } = await fold();
      const words = [];
      for (const address of ["http://walks.test", "localhost:3000", "127.1", "nonsense"]) { await enter(address); words.push(await page.locator("[data-wrong]").textContent()); }
      say("an address that can't be shown is said to be none", words[0].startsWith("Only addresses with https://") && words.slice(1).every((one) => one === "That isn't the address of a website.") && (await page.locator("[data-theirs]").count()) === 0, words);
      await enter("walks.test");
      await other().evaluate(() => { window.kept = true; scrollTo(0, 400); });
      const seen = [];
      for (const id of ["closed", "side", "upright", "open"]) { await way(id); seen.push(await held()); }
      await bend();
      const state = await other().evaluate(() => `${window.kept} ${scrollY}`);
      const [sandbox, hidden] = await page.evaluate(() => [document.querySelector("[data-theirs]").getAttribute("sandbox"), getComputedStyle(document.querySelector("[data-ours]")).visibility]);
      say("another site has the same sizes, and stays loaded and scrolled as it is folded", seen.map((one) => one.split(",").slice(2, 4).join("x")).join() === "382x580,594x368,669x867,951x585" && state === "true 400" && asked() === 1, [seen, state, asked()]);
      say("another site is in its sandbox, and our example out of the way", sandbox === ALONE && hidden === "hidden", [sandbox, hidden]);
      say("no errors with another site in the phone", errors.length === 0, errors);
      const away = await other().evaluate(() => { try { top.location.href = "https://walks.test/away"; } catch { return "refused"; } return "asked"; });
      await pause(500);
      say("another site can't take the visitor away", new URL(page.url()).pathname === FOLDABLE, [away, page.url()]);
      // Firefox throws there, and the others open nothing.
      const alone = await other().evaluate(() => [document.referrer, (() => { try { return String(window.open("https://walks.test/window")); } catch { return "null"; } })(), document.featurePolicy?.allowsFeature("picture-in-picture") ?? false].join());
      say("nor open a window, and it gets no referrer", alone === ",null,false" && context.pages().length === 1, [alone, context.pages().length]);
      // The browser may bring back what was in a frame of the page, before a script runs: theirs is none of the page's.
      await page.reload();
      await start();
      const after = [await page.locator("[data-theirs]").count(), page.frames().some((one) => one.url().includes("walks.test")), await held()];
      say("after a reload our example is there, and no site without its sandbox", after.join() === "0,false,open,180,951,585,Open", after);
      // First thing, a page of ours looks into the browser's storage, and our example for its parts: one that does so in their frame has run there.
      const ran = [];
      page.on("console", (message) => { if (message.text().startsWith("ours runs in theirs")) ran.push(message.text()); });
      await page.addInitScript(() => {
        for (const [owner, name] of [[Storage.prototype, "getItem"], [Document.prototype, "getElementById"]]) {
          const was = owner[name];
          owner[name] = function (...args) {
            if (window.frameElement?.hasAttribute("sandbox")) console.log(`ours runs in theirs: ${location.pathname}`);
            return was.apply(this, args);
          };
        }
      });
      const backs = [];
      for (const path of ["home", "example"]) {
        await enter(`walks.test/${path}`);
        await pause(1500);
        backs.push(await page.evaluate(() => [document.querySelectorAll("[data-theirs]").length, document.querySelector(".dp-fold").hasAttribute("data-foreign"), document.querySelector("[data-where]").textContent].join()));
      }
      say("a site that leads back here shows our example, not this site in itself, and nothing of ours has run there", backs.every((one) => one === "0,false,seven-walks.example") && ran.length === 0, [backs, ran]);
      await enter("walks.test/near");
      await pause(1500);
      say("nor does one lead to another server on this computer", !page.frames().some((one) => one.url().startsWith(BARE)), page.frames().map((one) => one.url()));
      // One that doesn't allow being shown here: its frame stays, empty, under its name, and the line beside the field says why.
      const refused = [];
      for (const path of ["deny", "none"]) {
        await enter(`walks.test/${path}`);
        await pause(1000);
        refused.push(await page.evaluate(() => [document.querySelectorAll("[data-theirs]").length, document.querySelector("[data-where]").textContent].join()));
      }
      say("a site that refuses to be shown leaves the phone empty, under its own name", refused.every((one) => one === "1,walks.test"), refused);
      await enter(`your-bank.com.${"long-".repeat(10)}name.walks.test`);
      const ends = await page.evaluate(() => {
        const [name, box] = [document.querySelector("[data-where]"), document.querySelector(".bar span").getBoundingClientRect()];
        const last = document.createRange();
        last.setStart(name.firstChild, name.textContent.length - 1);
        last.setEnd(name.firstChild, name.textContent.length);
        // It stands where the bar's padding begins, at the right.
        const { right } = last.getBoundingClientRect();
        return [name.parentElement.scrollWidth > name.parentElement.clientWidth, Math.round(((box.right - right) / box.width) * 20)].join();
      });
      say("of a name that is too long one sees the end, which says whose it is", /^true,[01]$/.test(ends), ends);
      await context.close();
    }

    {
      const { context, page, way, bend, held, shot } = await fold({}, { solid: false, before: withoutWebgl });
      await way("upright");
      await bend();
      const [box, half] = [await held(), await page.evaluate(() => { const [a, b] = ["[data-phone-sim]", ".other"].map((q) => document.querySelector(`.dp-fold ${q}`).getBoundingClientRect()); return [b.width / a.width, b.height / a.height, (b.top - a.top) / a.height, (b.left - a.left) / a.width]; })];
      await shot("foldable-flat");
      say("without WebGL2 it folds too, and as a laptop the other half is the upper one", box.startsWith("laptop,130") && half[0] > 0.9 && Math.abs(half[1] - 0.48) < 0.02 && half[2] < 0.04 && half[3] < 0.05, [box, half]);
      await context.close();
    }

    for (const [width, height] of [[320, 700], [390, 844], [768, 1024], [962, 760]]) {
      const { context, page } = await visit({ width, height, hasTouch: width < 800 });
      await page.goto(SITE + FOLDABLE);
      await page.waitForSelector(".ruler");
      const [over, gaps] = await page.evaluate(() => {
        const at = [...document.querySelectorAll(".ruler span")].map((one) => { const range = document.createRange(); range.selectNodeContents(one); return range.getBoundingClientRect(); });
        return [document.documentElement.scrollWidth - innerWidth, at.slice(1).map((one, i) => Math.round(one.left - at[i].right))];
      });
      say(`${width}×${height}: nothing of the foldable page reaches out at the side, and the words under it keep apart`, over <= 0 && gaps.every((gap) => gap > 4), [over, gaps]);
      await context.close();
    }
    {
      const { context, page } = await visit({ width: 900, height: 460 });
      await page.goto(SITE + FOLDABLE);
      const there = await page.evaluate(() => [".dp-fold", ".ruler", "[data-ask]", ".phone-note"].map((q) => document.querySelector(q).getClientRects().length > 0));
      say("in a low window a line stands in place of the foldable", there.join() === "false,false,false,true", there);
      await context.close();
    }
  }

  /* ---------- the landing page: the template in its window and in the phone, with its app running ---------- */
  if (PARTS.includes("landing")) {
    const LANDING = "/use-cases/app-landing-page/";
    const TEAS = { oolong: "#d07c14", hibiscus: "#c0123f", pea: "#2f3fc0", sencha: "#86a01c" };
    /** The page, and the template in it once its app has told its colour. Where a machine draws in software, nothing glides. */
    const land = async (options = {}) => {
      const got = await visit({ ...(PACE > 1 && { reducedMotion: "reduce" }), ...options });
      const { page, pause } = got;
      const colour = (which) => page.evaluate((q) => document.querySelector(q)?.contentWindow?.document.documentElement?.style.getPropertyValue("--app-color") ?? "", which);
      /** Until the template in that frame has the colour of this tea, or 20 s have gone. */
      const drinks = async (which, tea) => { for (let i = 0; i < 80 && (await colour(which)) !== TEAS[tea]; i += 1) await pause(250); return (await colour(which)) === TEAS[tea]; };
      const pick = async (word) => { await page.locator(".tpl-under label").filter({ hasText: word }).click(); await pause(600); };
      /** What the app says, in the template of that frame. */
      const app = (which) => page.evaluate((q) => document.querySelector(q)?.contentWindow?.document.querySelector("#app")?.contentWindow?.document.body.innerText.replace(/\s+/g, " ") ?? "", which);
      await page.goto(SITE + LANDING);
      return { ...got, colour, drinks, pick, app };
    };

    {
      const { context, page, errors, pause, drinks, pick, app, colour, shot } = await land();
      say("the template is there, and has the colour of its app", await drinks("[data-desk]", "oolong"), await colour("[data-desk]"));
      const boxes = () => page.evaluate(() => [...document.querySelectorAll(".tpl-under :is(label, legend), .get :is(button, code)")].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y + scrollY, r.width, r.height].map((v) => Math.round(v * 2) / 2).join(); }).join(" "));
      await page.locator(".tpl-under").scrollIntoViewIfNeeded(); // else the first click does it
      const [before, from] = [await boxes(), await page.evaluate(() => scrollY)];
      await pick("Swipe");
      const swipe = await drinks("[data-desk]", "pea");
      await pick("Drag");
      const drag = (await drinks("[data-desk]", "sencha")) && (await app("[data-desk]")).includes("7:00");
      await pick("Type");
      await pause(900);
      const type = (await app("[data-desk]")).includes("How was it?") || (await page.evaluate(() => document.querySelector("[data-desk]").contentWindow.document.querySelector("#app").contentWindow.document.querySelector("input")?.placeholder)) === "How was it?";
      await pick("The end");
      await pause(900);
      const end = await page.evaluate(() => { const { document: d, innerHeight: high } = document.querySelector("[data-desk]").contentWindow; const { top, bottom } = d.querySelector("footer").getBoundingClientRect(); return [top < high / 2, Math.round(bottom - high)]; });
      say("the line goes to each part, and each opens its screen of the app", swipe && drag && type && end[0] && Math.abs(end[1]) < 2, [swipe, drag, type, end]);
      say("nothing on this page moves by that, nor the controls themselves", (await boxes()) === before && (await page.evaluate(() => scrollY)) === from, [before, await boxes()]);
      await shot("landing-end");

      await pick("Start");
      await drinks("[data-desk]", "oolong");
      await pause(900);
      // A drag across the glass of the phone in the template, with the mouse.
      const inside = await (await page.$("[data-desk]")).contentFrame();
      const glass = await inside.locator("#app").boundingBox();
      const y = glass.y + glass.height * 0.5;
      await page.mouse.move(glass.x + glass.width * 0.8, y);
      await page.mouse.down();
      for (let i = 1; i <= 10; i += 1) await page.mouse.move(glass.x + glass.width * (0.8 - i * 0.06), y);
      await page.mouse.up();
      say("a swipe with the mouse goes to the next tea, and the page takes its colour", await drinks("[data-desk]", "hibiscus"), await colour("[data-desk]"));

      await pick("A phone");
      const taken = await drinks("[data-hand]", "oolong");
      await pause(1200);
      const hand = await page.evaluate(() => { const w = document.querySelector("[data-hand]").contentWindow; const d = w.document; return [getComputedStyle(document.querySelector(".tpl-window")).visibility, w.innerWidth, d.querySelector("#phone").getAttribute("active"), Math.round(d.querySelector("header").getBoundingClientRect().top) >= 50, d.documentElement.scrollWidth - w.innerWidth]; });
      say("in the phone it is as on a phone: no phone in it, and clear of the clock", taken && hand[0] === "hidden" && hand[1] > 380 && hand[1] < 410 && hand[2] === "false" && hand[3] && hand[4] <= 0, [taken, hand]);
      await shot("landing-phone");
      await pick("A desktop");
      await pause(900);
      const again = await page.evaluate(() => [getComputedStyle(document.querySelector(".tpl-window")).visibility, getComputedStyle(document.querySelector(".tpl-hand")).visibility]);
      say("and back in the window", again.join() === "visible,hidden" && errors.length === 0, [again, errors]);

      // The choice goes while the phone is shown.
      const sees = () => page.evaluate(() => [getComputedStyle(document.querySelector(".tpl-window")).visibility, document.querySelector('[name="seen-on"]:checked').value, document.querySelector(".seen").getClientRects().length].join());
      await pick("A phone");
      await pause(600);
      const chosen = await sees();
      await page.setViewportSize({ width: 940, height: 800 });
      await pause(900);
      say("a window that gets too small for the phone shows the template by itself again", chosen === "hidden,hand,1" && (await sees()) === "visible,desk,0", [chosen, await sees()]);
      await context.close();
    }

    {
      // The template by itself, in a window. Its app comes late, and the page is scrolled before that.
      const { context, page, errors, pause } = await visit({ width: 1280, height: 560, ...(PACE > 1 && { reducedMotion: "reduce" }) });
      await page.route("**/examples/app-landing-page/app/", async (route) => { await new Promise((done) => setTimeout(done, 1500)); await route.continue(); });
      await page.goto(`${SITE}/examples/app-landing-page/`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => document.querySelector("#phone").hasAttribute("data-phone-sim"));
      await page.evaluate(() => scrollTo({ top: 2 * innerHeight, behavior: "instant" }));
      await page.waitForFunction((colour) => document.documentElement.style.getPropertyValue("--app-color") === colour, TEAS.sencha, { timeout: 20000 }).catch(() => {});
      const late = await page.evaluate(() => { const { document: d, location: l } = document.querySelector("#app").contentWindow; return [l.pathname, d.body.innerText.includes("7:00")].join(); });
      say("an app that comes after the page was scrolled opens the screen that is asked for then", late === "/examples/app-landing-page/app/,true", late);

      // What an app may say by mistake.
      await page.evaluate(() => { const app = document.querySelector("#app").contentWindow; for (const said of ["null", "{ level: '60%' }", "{ level: 0.5 }", "'red'"]) app.eval(`parent.postMessage({ app: ${said} }, location.origin)`); });
      await pause(1500);
      const line = await page.evaluate(() => document.querySelector("#tide path").getAttribute("d"));
      say("and one that says something odd does the page no harm", errors.length === 0 && !/NaN|undefined/.test(line), [errors, line.slice(0, 60)]);

      await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
      await pause(300);
      const [head, wave] = await page.evaluate(() => [document.querySelector("header").getBoundingClientRect().bottom, document.querySelector(".edge").getBoundingClientRect().top]);
      say("in a low window the head goes before the end comes, and lies on nothing of it", head <= wave + 1, [head, wave]);
      await context.close();
    }

    {
      // The template by itself, on a real phone.
      const { context, page, errors, pause } = await visit({ width: 390, height: 844, hasTouch: true, ...(engine !== "firefox" && { isMobile: true }) });
      await page.goto(`${SITE}/examples/app-landing-page/`);
      await page.waitForFunction(() => document.documentElement.style.getPropertyValue("--app-color") !== "");
      const open = () => page.evaluate(() => [document.documentElement.hasAttribute("data-app-open"), Math.round(document.querySelector("#app").getBoundingClientRect().width), location.pathname].join());
      const first = await open();
      await page.locator("button.open").tap();
      await pause(700);
      const full = await open();
      await page.goBack();
      await pause(500);
      // The card leaves the page's edge at both sides, and in Firefox some px more for a scrollbar.
      say("on a phone a tap opens the app over the whole screen, and Back closes it", /^false,3[45]\d,\/examples\/app-landing-page\/$/.test(first) && full === "true,390,/examples/app-landing-page/" && (await open()) === first && errors.length === 0, [first, full, await open(), errors]);

      /** What can't be reached, and who says that it is a dialog. */
      const shut = () => page.evaluate(() => [...[...document.querySelectorAll("[inert]")].map((el) => el.className || el.localName), document.querySelector('[role="dialog"]')?.className ?? "none", document.activeElement.className || document.activeElement.localName].join());
      const card = await shut();
      await page.locator("button.open").tap();
      await pause(700);
      const over = await shut();
      // Its own step in the history, as a router takes one, and then Close: it closes at once, and the page stays.
      await page.evaluate(() => document.querySelector("#app").contentWindow.history.pushState(null, "", "#a-step-of-its-own"));
      await page.locator("button.close").tap();
      await pause(700);
      const [closed, there] = [await shut(), await open()];
      await page.locator("button.open").tap();
      await pause(700);
      await page.evaluate(() => { const { document: d, KeyboardEvent: Key } = document.querySelector("#app").contentWindow; d.body.dispatchEvent(new Key("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
      await pause(700);
      say("Close and Escape close it too, also when the app has gone on by itself, and only what is seen can be reached", card === "stand,none,open" && over === "header,words,footer,side,close" && closed === card && there === first && (await open()) === first && errors.length === 0, [card, over, closed, there, await open(), errors]);
      await context.close();
    }

    for (const [width, height] of [[320, 700], [390, 844], [768, 1024], [930, 800], [962, 760], [900, 460]]) {
      const { context, page, errors } = await visit({ width, height, hasTouch: width < 800 });
      await page.goto(SITE + LANDING);
      await page.waitForSelector(".tpl-under");
      const [over, gaps, seen] = await page.evaluate(() => {
        const at = [...document.querySelectorAll(".line b")].map((one) => one.getBoundingClientRect());
        return [document.documentElement.scrollWidth - innerWidth, at.slice(1).map((one, i) => Math.round(one.left - at[i].right)), document.querySelector(".tpl-window").getBoundingClientRect().height];
      });
      say(`${width}×${height}: nothing of the landing page's demo reaches out at the side, and its words keep apart`, over <= 0 && gaps.every((gap) => gap > 4) && seen >= 300 && errors.length === 0, [over, gaps, seen, errors]);
      await context.close();
    }
  }

  /* ---------- without scripts, without WebGL2, without motion ---------- */
  if (PARTS.includes("plain")) {
    const sizes = [[1440, 900], [1920, 1080], [1100, 760], [900, 800], [1280, 680]];
    for (const [width, height] of sizes) {
      const still = await visit({ width, height, javaScriptEnabled: false });
      await still.page.goto(SITE);
      await still.pause(400);
      const plain = await still.page.locator("#phone").boundingBox();
      if (width === 1440) {
        await still.shot("s-no-script");
        const whole = await Promise.all([still.page.locator("h1").isVisible(), still.page.locator(".site-nav a").first().isVisible(), still.page.locator(".still .play-title").isVisible(), still.page.locator("#view [role=radio]").count()]);
        say("without a script the words, the menu and the light phone are there, and no dead switches", whole.join() === "true,true,true,0", whole);
      }
      await still.context.close();
      const full = await visit({ width, height });
      await full.page.goto(SITE);
      await full.ready();
      await full.drawn("light");
      const light = await full.page.locator("#phone").boundingBox();
      const off = Math.max(...["x", "y", "width", "height"].map((side) => Math.abs(plain[side] - light[side])));
      say(`${width}×${height}: the first picture has the phone where the script puts it`, off <= 0.75, [plain, light]);
      await full.context.close();
    }

    const flat = await visit({}, withoutWebgl);
    await flat.page.goto(SITE);
    await flat.page.waitForSelector("#phone iframe[data-here]", { state: "attached" });
    await flat.pause(3200);
    const none = await flat.page.evaluate(() => [document.querySelector("#phone").dataset.phoneSimWeight, ...[...document.querySelectorAll("#depth [role=radio]")].map((b) => `${b.getAttribute("aria-checked")}/${b.getAttribute("aria-disabled")}`)].join());
    say("without WebGL2 the light frame stays, and 3D is dimmed", none === "light,true/false,false/true", none);
    await flat.go("mobile");
    await flat.shot("s-no-webgl");
    say("and the Mobile view works", (await flat.seen()).view === "mobile" && (await flat.seen()).top > 40 && flat.errors.length === 0, [await flat.seen(), flat.errors]);
    await flat.context.close();

    const calm = await visit({ reducedMotion: "reduce" });
    await calm.page.goto(SITE);
    await calm.ready();
    await calm.page.locator('#view [role="radio"]').nth(1).click();
    await calm.beat(120);
    say("with reduced motion the Mobile view is there at once", (await calm.seen()).view === "mobile" && (await calm.page.evaluate(() => document.documentElement.dataset.moving)) === undefined, await calm.seen());
    await calm.context.close();
  }

  /* ---------- on a real phone: upright, on its side, by finger, by keyboard, and short of memory ---------- */
  if (PARTS.includes("pocket")) {
    // As sharp as a phone's screen where there is a graphics card; without one each picture would take seconds.
    const phone = await visit({ width: 390, height: 844, hasTouch: true, deviceScaleFactor: PACE > 1 ? 1 : 2, ...(engine === "firefox" ? {} : { isMobile: true }) });
    await phone.page.goto(SITE);
    await phone.ready();
    await phone.shot("n-phone-1");
    const first = await phone.page.evaluate(() => [["#phone", "h1", ".panes"].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); }), document.querySelector("#switches").getClientRects().length]);
    const [[body, title, buttons], switches] = first;
    say("on a phone the phone stands above the title and the two buttons, all in the first window", body[0] >= 0 && body[2] <= 390 && body[1] >= 32 && body[3] < title[1] && title[3] < buttons[1] && buttons[3] <= 844 && switches === 0, first);
    await phone.page.evaluate(() => document.querySelector('[data-spot="play"]').scrollIntoView({ block: "end", behavior: "instant" }));
    await phone.pause(1500);
    await phone.shot("n-phone-2");
    await phone.page.locator('.dot[data-finish="sage"]').tap();
    await phone.pause(900);
    say("a tap on a finish colours the site and the page in the phone", (await phone.page.evaluate(() => [document.documentElement, document.querySelector("#phone iframe").contentDocument.documentElement].map((e) => e.dataset.colour).join())) === "sage,sage");
    // However it is held: whole in the window, over the words, and no control on another. The controls stay where they are. The
    // foldable has the most ways and the widest shapes; the sums of all the others are in ./stage.test.mjs.
    // Where a machine draws in software, a phone on its way takes half a minute, and there are some twenty here: it goes at once.
    if (PACE > 1) await phone.page.emulateMedia({ reducedMotion: "reduce" });
    for (const [width, height, models] of [[390, 844, ["iphone-duo", "iphone-18-pro"]], [360, 640, ["iphone-duo"]], [768, 1024, ["iphone-18-pro-max"]]]) {
      await phone.page.setViewportSize({ width, height });
      await phone.pause(900);
      await phone.page.evaluate(() => document.querySelector('[data-spot="play"]').scrollIntoView({ block: "end", behavior: "instant" }));
      const faults = [];
      /** Where the finishes are, and each of the two lists of ways to be held. */
      const places = new Set();
      for (const model of models) {
        await phone.page.locator(`[data-model="${model}"]`).tap();
        await phone.pause(1500);
        const postures = phone.page.locator('#postures [role="radio"]');
        for (let n = 0; n < (await postures.count()); n += 1) {
          await postures.nth(n).tap();
          await phone.pause(1300);
          await phone.quiet();
          faults.push(...(await phone.page.evaluate((name) => {
            const box = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return [q, r.left, r.top, r.right, r.bottom]; };
            const there = ["#phone", "#postures", "#dots", "#models", '[data-spot="play"] .play-title'].map(box);
            // The box around a phone held at an angle reaches higher than the phone does.
            const out = there.filter(([q, l, t, r, b]) => q !== "#models" && (l < -0.5 || r > innerWidth + 0.5 || t < (q === "#phone" ? 32 : 52) || b > innerHeight + 0.5)).map(([q, ...at]) => `${q} is out: ${at.map(Math.round)}`);
            const hits = there.flatMap(([a, l, t, r, b], i) => there.slice(i + 1).filter(([, l2, t2, r2, b2]) => Math.min(r, r2) - Math.max(l, l2) > 1 && Math.min(b, b2) - Math.max(t, t2) > 1).map(([q]) => `${a} on ${q}`));
            return [...out, ...hits].map((fault) => `${name}: ${fault}`);
          }, `${model}, ${await postures.nth(n).textContent()}`)));
          places.add(`finishes ${await phone.boxes("#dots")}`).add(`${await postures.count()} ways ${await phone.boxes("#postures")}`);
        }
      }
      say(`on a phone ${width}×${height} every phone stands whole, however held, and nothing lies on anything else`, faults.length === 0, faults.slice(0, 6));
      say(`on a phone ${width}×${height} no control moves for another phone, or for another way to hold it`, places.size === models.length + 1, [...places]);
    }
    await phone.page.emulateMedia({ reducedMotion: "no-preference" });
    await phone.page.setViewportSize({ width: 390, height: 844 });
    for (const width of [320, 390, 430]) {
      await phone.page.setViewportSize({ width, height: 844 });
      await phone.pause(300);
      const stands = await phone.page.evaluate(standsClear);
      say(`on a phone ${width} px wide the light phone keeps to its place, and its button is free`, stands.over <= 1 && stands.free && stands.phone[1] > 200, stands);
    }
    await phone.page.setViewportSize({ width: 390, height: 844 });
    for (const path of ROUTES) {
      await phone.page.goto(SITE + path);
      await phone.pause(300);
      const wide = await phone.page.evaluate(() => { const out = [...document.querySelectorAll("#site *")].filter((e) => { for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) || p.matches(".panes, phone-sim, [data-phone-sim], .dp-place")) return false; const r = e.getBoundingClientRect(); return !e.matches(".panes") && r.width > 1 && (r.left < -0.5 || r.right > innerWidth + 0.5); }); return [document.documentElement.scrollWidth - innerWidth, ...out.slice(0, 3).map((e) => `${e.tagName}.${e.className}`)]; });
      say(`on a phone: ${path}`, wide.length === 1 && wide[0] <= 0, wide);
      if (SHOTS) await phone.page.screenshot({ path: join(SHOTS, `${engine}-n${path.replace(/\//g, "-")}.png`), fullPage: true });
    }
    say("no errors on a phone", phone.errors.length === 0, phone.errors.slice(0, 5));
    await phone.context.close();

    // A phone on its side: the site alone, and nothing of the stage loads. What one picks there, the phone has when it is upright.
    {
      const { context, page, errors, pause, ready, shot } = await visit({ width: 844, height: 390, hasTouch: true, ...(engine !== "firefox" && { isMobile: true }) });
      const asked = [];
      page.on("request", (request) => asked.push(request.url()));
      await page.goto(SITE);
      await pause(1500);
      await shot("n-phone-side");
      const alone = await page.evaluate(() => [...document.querySelectorAll("#stage, #switches")].every((e) => e.getClientRects().length === 0));
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      say("on a phone on its side the site stands alone, and no stage loads", alone && over <= 0 && !asked.some((url) => /\/(stage|switches|phone-3d)\./.test(url)), [alone, over, asked.filter((url) => /\.js/.test(url))]);
      await page.setViewportSize({ width: 390, height: 844 });
      await ready();
      await page.setViewportSize({ width: 844, height: 390 });
      await pause(400);
      await page.locator('.play-part .tile[data-finish="sage"]').tap();
      await pause(500);
      await page.setViewportSize({ width: 390, height: 844 });
      await pause(1200);
      const has = await page.evaluate(() => [document.documentElement.dataset.colour, document.querySelector("#phone").getAttribute("finish"), document.querySelector('.dot[aria-pressed="true"]').dataset.finish, document.querySelector("#phone iframe").contentDocument.documentElement.dataset.colour].join());
      say("a finish picked there is the phone's when it is upright again", has === "sage,sage,sage,sage" && errors.length === 0, [has, errors]);
      await context.close();
    }

    // A finger scrolls the page beside the phone and on it, and turns the phone by its grip. (Only Chromium lets a check be a finger.)
    if (engine === "chromium") {
      const { context, page, errors, pause, beat, ready, hold, model } = await visit({ width: 390, height: 844, isMobile: true, hasTouch: true });
      await page.goto(SITE);
      await ready();
      const finger = await context.newCDPSession(page);
      const drag = async ([x, y], [toX, toY]) => {
        const send = (type, t) => finger.send("Input.dispatchTouchEvent", { type, touchPoints: t === null ? [] : [{ x: x + (toX - x) * t, y: y + (toY - y) * t }] });
        await send("touchStart", 0);
        for (let i = 1; i <= 14; i += 1) { await send("touchMove", i / 14); await beat(16); }
        await send("touchEnd", null);
        await pause(900);
      };
      const now = () => page.evaluate(() => [Math.round(scrollY), Number(document.querySelector('#stage [data-phone-sim-control="ring"] [role="slider"]').ariaValueNow)]);
      const from = await now();
      await drag([80, 560], [80, 300]);
      const beside = await now();
      await drag([195, 380], [195, 140]);
      const on = await now();
      say("a finger scrolls the page beside the phone and on it", beside[0] > from[0] + 100 && on[0] > beside[0] + 80, [from, beside, on]);
      await page.evaluate(() => document.querySelector('[data-spot="play"]').scrollIntoView({ block: "end", behavior: "instant" }));
      await pause(1500);
      const grip = await page.locator('#stage [data-phone-sim-control="ring"] [role="slider"]').boundingBox();
      const before = await now();
      await drag([grip.x + grip.width / 2, grip.y + grip.height / 2], [grip.x + grip.width / 2 + 90, grip.y + grip.height / 2]);
      const after = await now();
      say("a finger on the grip turns the phone, and the page stays", Math.abs(after[1] - before[1]) > 20 && after[0] === before[0], [before, after]);
      // The other half of a foldable is a list of links: a finger reaches them.
      await model("iphone-duo");
      await hold("Half open");
      const reached = await page.evaluate(() => { const a = document.querySelector("#stage .other-half a"); const r = a.getBoundingClientRect(); return a.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); });
      say("a finger reaches the links on the other half of the foldable", reached && errors.length === 0, [reached, errors]);
      await context.close();
    }

    // The browser takes the drawing of the buttons away: they have their faces in CSS again, and nothing goes on for them.
    {
      const { context, page, pause, ready, rests } = await visit({ glints: true }, (p) =>
        p.addInitScript(() => {
          const real = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
            const made = real.call(this, kind, ...rest);
            if (kind === "webgl2" && /\/panes\./.test(new Error().stack)) window.glass = made;
            return made;
          };
        }));
      await page.goto(SITE);
      await ready();
      const look = () => page.evaluate(() => [...document.querySelectorAll('[data-spot="hero"] .pane')].map((e) => { const [box, words] = [e, e.querySelector(".pane-text")].map((one) => one.getBoundingClientRect()); return [Math.round(box.width), Math.round(box.height), e.style.width + e.querySelector(".pane-text").style.transform === "", Math.round(words.width) > 60]; }));
      const drawn = await page.evaluate(() => document.querySelectorAll(".panes[data-drawn]").length);
      await page.evaluate(() => window.glass?.getExtension("WEBGL_lose_context").loseContext());
      await pause(400);
      const [left, plain] = [await page.evaluate(() => document.querySelectorAll(".panes[data-drawn], .panes canvas").length), await look()];
      await pause(7000); // longer than one waits for a glint
      const still = await rests();
      // A machine without a graphics card has given them up by itself by now.
      say("without their drawing the buttons have their plain faces, at their size, and nothing goes on", (drawn > 0 || PACE > 1) && left === 0 && plain.every(([w, h, flat, wide]) => w > 90 && h > 30 && flat && wide) && still === "true,0,0", [drawn, left, plain, still]);
      await context.close();
    }

    // The first picture, before any script, has the phone where the script puts it, on a phone too.
    for (const [width, height] of [[390, 844], [360, 640], [768, 1024]]) {
      const places = [];
      for (const javaScriptEnabled of [false, true]) {
        const { context, page, pause, ready } = await visit({ width, height, javaScriptEnabled });
        await page.goto(SITE);
        if (javaScriptEnabled) await ready();
        else await pause(400);
        places.push(await page.evaluate(() => { const css = getComputedStyle(document.querySelector("#place")); return [css.scale, ...css.translate.split(" ")].map(parseFloat); }));
        await context.close();
      }
      say(`${width}×${height}: the first picture has the phone where the script puts it`, places[0].every((v, i) => Math.abs(v - places[1][i]) < (i === 0 ? 0.002 : 0.75)), places);
    }

    // By keyboard: what has the focus is in sight, not under the phone nor under the page that has come up over the phone.
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const { context, page, pause, ready } = await visit({ width, height });
      await page.goto(SITE);
      await ready();
      const hidden = [];
      let steps = 0;
      for (let i = 0; i < 60; i += 1) {
        await page.keyboard.press(engine === "webkit" ? "Alt+Tab" : "Tab");
        await pause(60);
        // Until the page has scrolled there and the thing itself stands still: by the pictures, which a slow machine draws late.
        await page.evaluate(async () => {
          const at = () => { const { x, y } = document.activeElement.getBoundingClientRect(); return `${scrollY} ${x} ${y}`; };
          for (let was = "", n = 0, same = 0; n < 200 && same < 10; n += 1) {
            await Promise.race([new Promise(requestAnimationFrame), new Promise((next) => setTimeout(next, 500))]);
            await new Promise((next) => setTimeout(next, 16));
            same = at() === was ? same + 1 : 0;
            was = at();
          }
        });
        const one = await page.evaluate(() => {
          const [e, stage] = [document.activeElement, document.querySelector("#stage")];
          if (e === null || e === document.body) return null;
          const { left, top, width: w, height: h } = e.getBoundingClientRect();
          const hit = document.elementFromPoint(left + w / 2, top + h / 2);
          return { what: (e.ariaLabel || e.textContent || e.localName).trim().slice(0, 24), seen: hit !== null && (e.contains(hit) || hit.contains(e) || (stage.contains(e) && stage.contains(hit))) };
        });
        if (one === null) continue;
        steps += 1;
        if (!one.seen) hidden.push(`${i}: ${one.what}`);
      }
      say(`${width}×${height}: by keyboard, what has the focus is in sight`, steps > 40 && hidden.length === 0, [steps, hidden]);
      await context.close();
    }
  }

  /* ---------- room for everything: every phone, however held, in many windows and both views ---------- */
  if (PARTS.includes("room")) {
    // The narrowest and the lowest that have the stage, the usual ones, and two large ones.
    for (const [width, height] of share([[860, 640], [900, 800], [1024, 760], [1100, 760], [1280, 680], [1440, 900], [1920, 1080], [2560, 1300]])) {
      // Less motion is asked for, so every change is there at once.
      const { context, page, errors, pause, shot, ready } = await visit({ width, height, reducedMotion: "reduce" });
      await page.goto(SITE);
      await ready();
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      say(`${width}×${height}: nothing scrolls sideways`, over <= 0, over);
      /** Each word of the first screen by itself: none of them lies on a control or reaches out of the window. */
      const clash = () =>
        page.evaluate(() => {
          const words = document.documentElement.dataset.view === "mobile" ? [] : [...document.querySelectorAll('[data-spot="hero"] :is(h1, .lead, .facts li, .install, .panes a)')];
          const all = [["postures", document.querySelector("#postures")], ["models", document.querySelector("#models")], ["dots", document.querySelector("#dots")], ["name", document.querySelector("#dot-name")], ["tilt", document.querySelector("#tilt")], ["switches", document.querySelector("#switches")], ["menu", document.querySelector(".site-nav")], ...words.map((e) => ["words", e])]
            .filter(([, e]) => getComputedStyle(e).visibility !== "hidden").map(([n, e]) => [n, e.getBoundingClientRect()]);
          const hits = [];
          for (const [i, [a, p]] of all.entries()) for (const [b, q] of all.slice(i + 1)) if (a !== b && p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) hits.push(`${a}/${b}`);
          for (const [n, r] of all) if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) hits.push(`${n} out`);
          return [...new Set(hits)];
        });
      for (const [i, view] of ["desktop", "mobile"].entries()) {
        await page.locator('#view [role="radio"]').nth(i).click();
        await pause(500);
        const crossed = await clash();
        say(`${width}×${height} ${view}: words and controls keep clear of each other`, crossed.length === 0, crossed);
        const faults = [];
        const places = new Set();
        let least = Infinity;
        for (const model of ["iphone-18-pro", "iphone-18-pro-max", "iphone-air", "android", "iphone-duo"]) {
          await page.click(`[data-model="${model}"]`);
          await pause(420);
          const postures = page.locator('#postures [role="radio"]');
          for (let n = 0; n < (await postures.count()); n += 1) {
            await postures.nth(n).click();
            await pause(320);
            const got = await page.evaluate((v) => {
              const q = (s) => document.querySelector(s);
              const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
              const parts = { phone: q("#phone"), postures: q("#postures"), tilt: q("#tilt [role=slider]"), colours: q("#dots"), name: q("#dot-name"), switches: q("#switches"), phones: q("#models"), menu: v === "desktop" ? q(".site-nav") : null, fold: q(".fold-bay").inert ? null : q("#fold [role=slider]"), words: v === "desktop" ? q('[data-spot="hero"] .col') : null };
              const there = Object.entries(parts).filter(([, e]) => e && getComputedStyle(e).visibility !== "hidden").map(([name, e]) => [name, box(e)]);
              const hits = [];
              for (const [n, [a, p]] of there.entries()) for (const [b, o] of there.slice(n + 1)) { const x = Math.min(p.r, o.r) - Math.max(p.l, o.l), y = Math.min(p.b, o.b) - Math.max(p.t, o.t); if (x > 0.5 && y > 0.5) hits.push(`${a} on ${b} by ${Math.round(x)}×${Math.round(y)}`); }
              for (const [name, p] of there) if (p.l < 0 || p.r > document.documentElement.clientWidth || p.t < 0 || p.b > innerHeight) hits.push(`${name} out of the window`);
              const at = Object.fromEntries(there);
              const [left, right] = [at.fold ?? at.postures, at.tilt ?? at.colours];
              return { hits, gap: Math.min(at.phone.l - left.r, right.l - at.phone.r), size: Math.round(at.phone.r - at.phone.l), still: ["postures", "tilt", "colours", "switches"].filter((name) => at[name]).map((name) => `${name} ${Math.round(at[name].l)} ${Math.round(at[name].r)}`).join() };
            }, view);
            const word = await postures.nth(n).textContent();
            if (got.hits.length) faults.push(`${model}, ${word}: ${got.hits.join(", ")}`);
            least = Math.min(least, got.gap);
            places.add(got.still);
            if ((model === "iphone-duo" && word === "Open") || (model === "iphone-18-pro" && word === "Upright")) {
              await shot(`m-${width}x${height}-${view}-${model === "iphone-duo" ? "duo" : "pro"}`);
              console.log(`     ${width}×${height} ${view}: the ${model === "iphone-duo" ? "open foldable" : "phone"} is ${got.size} px wide`);
            }
          }
        }
        say(`${width}×${height} ${view}: nothing lies on anything else (nearest ${Math.round(least)} px)`, faults.length === 0, faults.slice(0, 6));
        say(`${width}×${height} ${view}: no control moves for another phone`, places.size === 1, [...places].slice(0, 4));
      }
      say(`${width}×${height}: no errors`, errors.length === 0, errors.slice(0, 5));
      await context.close();
    }
  }

  /* ---------- pictures of the stage in five windows, for one who wants to look at them ---------- */
  if (PARTS.includes("pictures") && SHOTS) {
    for (const [width, height] of share([[1440, 900], [1920, 1080], [1100, 760], [900, 800], [1280, 680]])) {
      const { context, page, errors, pause, go, drawn, hold, model, shot, ready } = await visit({ width, height });
      const name = `${width}x${height}`;
      await page.goto(SITE);
      await ready();
      await shot(`w-${name}-1-desktop-3d`);
      await drawn("light");
      await shot(`w-${name}-2-desktop-2d`);
      await drawn("3d");
      for (const spot of ["sizes", "questions"]) {
        await page.evaluate((s) => document.querySelector(`[data-spot="${s}"]`).scrollIntoView({ block: "start", behavior: "instant" }), spot);
        await pause(500);
        await shot(`w-${name}-3-${spot}`);
      }
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await pause(1200);
      await go("mobile");
      await shot(`w-${name}-4-mobile-3d`);
      await hold("On its side");
      await shot(`w-${name}-5-side`);
      await model("iphone-duo");
      await hold("Open");
      await shot(`w-${name}-6-duo-open`);
      await hold("Closed");
      await shot(`w-${name}-7-duo-closed`);
      await model("iphone-18-pro");
      await drawn("light");
      await shot(`w-${name}-8-mobile-2d`);
      say(`${name}: no errors`, errors.length === 0, errors.slice(0, 5));
      await context.close();
    }
  }

  /* ---------- what is written can be read on the brightest ground it may stand on, in every finish ---------- */
  if (PARTS.includes("contrast")) {
    const { context, page, pause, ready } = await visit();
    await page.goto(SITE);
    await ready();
    for (const finish of await page.evaluate(() => [...document.querySelectorAll(".dot")].map((d) => d.dataset.finish))) {
      await page.click(`.dot[data-finish="${finish}"]`);
      await pause(900);
      const dim = await page.evaluate(() => {
        const px = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        const rgb = (words, over = [0, 0, 0]) => { px.fillStyle = `rgb(${over})`; px.fillRect(0, 0, 1, 1); px.fillStyle = words; px.fillRect(0, 0, 1, 1); return [...px.getImageData(0, 0, 1, 1).data].slice(0, 3); };
        const light = (c) => { const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const ratio = (a, b) => { const [p, q] = [light(a), light(b)]; return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); };
        const css = getComputedStyle(document.documentElement);
        const dim = [];
        for (const el of document.querySelectorAll("#site *, #stage .bay *, #switches *")) {
          if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || !el.getClientRects().length || el.closest('[aria-disabled="true"], [aria-hidden="true"], .panes, phone-sim')) continue;
          const s = getComputedStyle(el);
          if (s.visibility === "hidden") continue;
          let ground = rgb(css.getPropertyValue(el.closest(".ground, .site-foot") ? "--panel" : "--lit"));
          for (let p = el; p; p = p.parentElement) { const bg = getComputedStyle(p).backgroundColor; if (!/, 0\)$|transparent/.test(bg) && p !== document.documentElement) { ground = rgb(bg); break; } }
          const size = parseFloat(s.fontSize), large = size >= 24 || (size >= 18.6 && Number(s.fontWeight) >= 700), r = ratio(rgb(s.color, ground), ground);
          if (r < (large ? 3 : 4.5)) dim.push(`${el.tagName}.${el.className} ${el.textContent.trim().slice(0, 20)} ${r.toFixed(2)}`);
        }
        return dim.slice(0, 6);
      });
      say(`contrast in ${finish}`, dim.length === 0, dim);
    }
    await context.close();
  }

  /* ---------- what loads, and when ---------- */
  if (PARTS.includes("load") && engine === "chromium") {
    for (const path of ["/", "/docs/"]) {
      const text = readFileSync(join(dist, path, "index.html"), "utf8");
      const heavy = ["data-phone-sim-keyboard", "--phone-sim-3d-transform", "[data-phone-sim-part", ".other-half"].filter((style) => text.includes(style));
      say(`${path}: the page carries no styles that only the stage's script needs`, heavy.length === 0, heavy);
    }
    for (const [name, path, size] of [["home", "/", {}], ["docs", "/docs/", {}], ["home on a phone", "/", { width: 390, height: 844, isMobile: true, hasTouch: true }]]) {
      const { context, page, pause } = await visit(size, (p) =>
        p.addInitScript(() => {
          window.tasks = [];
          window.shifts = 0;
          new PerformanceObserver((l) => l.getEntries().forEach((e) => window.tasks.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: "longtask", buffered: true });
          new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) { window.shifts += e.value; (window.movers ??= []).push(...e.sources.map((s) => `${Math.round(e.startTime)} ms ${s.node?.nodeName}#${s.node?.id ?? ""}.${s.node?.className ?? ""}`)); } })).observe({ type: "layout-shift", buffered: true });
        }));
      await page.goto(SITE + path);
      await pause(5000);
      const load = await page.evaluate(() => {
        const paint = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0;
        const [nav] = performance.getEntriesByType("navigation");
        const rows = performance.getEntriesByType("resource").map((r) => ({ name: r.name.replace(location.origin, ""), start: Math.round(r.startTime), bytes: r.encodedBodySize }));
        return { paint: Math.round(paint), html: nav.encodedBodySize, before: rows.filter((r) => r.start < paint), after: rows.filter((r) => r.start >= paint), tasks: window.tasks, shift: Number(window.shifts.toFixed(4)) };
      });
      const sum = (rows) => rows.reduce((n, r) => n + r.bytes, 0);
      console.log(`load ${name}: first paint ${load.paint} ms; page ${load.html} B; asked for before it ${load.before.length} (${sum(load.before)} B), after it ${load.after.length} (${sum(load.after)} B); long tasks ${JSON.stringify(load.tasks)}; layout shift ${load.shift}`);
      for (const [when, rows] of [["before", load.before], ["after", load.after]]) for (const r of rows) console.log(`     ${when} ${String(r.start).padStart(5)} ms ${String(r.bytes).padStart(6)} B ${r.name}`);
      say(`${name}: nothing of the stage is asked for before the first paint`, !load.before.some((r) => /\/(stage|switches|phone-3d|register)\./.test(r.name)), load.before);
      say(`${name}: nothing jumps while it loads`, load.shift < 0.01, [load.shift, await page.evaluate(() => window.movers)]);
      await context.close();
    }
  }
  await browser.close();
}
for (const one of servers) one.close();
console.log(bad ? `${bad} of ${done} failed` : `all ${done} good`);
process.exit(bad ? 1 : 0);

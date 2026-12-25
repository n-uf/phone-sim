#!/usr/bin/env node
// Browser spec: @n-uf/phone-sim in a real headless Chromium with real mouse input (Playwright's mouse sends native
// pointer and mouse events; no touch events are made anywhere).
//
//   pnpm spec:browser            (builds the package, then runs this)
//   node scripts/phone-sim-spec.mjs [--url http://localhost:5173]
//
// Without --url it starts the playground's Vite dev server on a free port and stops it at the end. It needs the
// Chromium playwright-core finds in ~/Library/Caches/ms-playwright (or PHONE_SIM_SPEC_CHROMIUM).
//
// What it checks: the frame's exact size and box model with no reset and under Tailwind v3's Preflight (and, as a red
// control, that a layered copy of the CSS loses its border there); the status bar and island geometry in portrait and
// landscape; mouse swipes turning @n-uf/motion pages with the page under the pointer within 1 px; a short drag, Escape,
// a kept element, a scrollbar, text in code going back or staying native; the click at a swipe's end swallowed and a
// plain click not; the cursors; the overscroll and swiping marks; `fit="scale"` coordinates; toggling the frame
// off and on without remounting, scrolling or blurring the content; on frame.html, the ink's contrast, the page's place
// and the corners with dark and light finishes and screens, and turning, folding and dressing the phone in steps with
// the page's nodes and focus kept; and, on edges.html, the landscape chrome taking
// its presses, every preset's status bar at 320 px without overlaps, the click guard (element.click() during the
// release, expiry with no click, sibling surfaces, a release outside the surface), the lifecycle of a press (bindings
// sharing a composed sink, nested and closed shadow roots, slotted buttons, frames and hosts removed or put back
// mid-swipe), the click guard's host settled from the release (clicks made while the sink hears the end, a stopped
// release, another pointer let go meanwhile, clicks made by script while a real release ends a swipe, pointer capture,
// an outer host drawn as display: contents or overflowed by its content), the click guard against a sink that throws,
// lays the page out again or keeps it busy past the swallow window, and a shadow host holding the pointer, concurrent
// bindings and script input during a real release (pointer events sharing the real pointer's id too), a real click and
// a script drag's click in shadow roots, a release that cannot be read for one binding, forms whose controls shadow
// their own members (one focused at the press too), where a swipe's events go when a slotted pressed element moves or
// the pager sits in a shadow root under the surface, and scrollbar gutters on both edges under a scale.
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const urlAt = process.argv.indexOf("--url");
const givenUrl = urlAt >= 0 ? process.argv[urlAt + 1] : null;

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

async function startServer() {
  const { createServer } = await import("vite");
  const server = await createServer({
    root,
    configFile: resolve(root, "vite.config.ts"),
    logLevel: "error",
    server: { port: 0, strictPort: false, host: "127.0.0.1" },
  });
  await server.listen();
  return { server, url: `http://127.0.0.1:${server.httpServer.address().port}` };
}

let passed = 0;
let failed = 0;
function check(name, actual, expected) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) passed += 1;
  else {
    failed += 1;
    console.log(`FAIL  ${name}  ${JSON.stringify({ actual, expected })}`);
  }
}
function near(name, actual, expected, tolerance) {
  if (Math.abs(actual - expected) <= tolerance) passed += 1;
  else {
    failed += 1;
    console.log(`FAIL  ${name}  ${JSON.stringify({ actual, expected, tolerance })}`);
  }
}

const own = givenUrl == null ? await startServer() : null;
const base = givenUrl ?? own.url;
const executablePath = findChromium();
// Headless Chromium hides scrollbars by default; the scrollbar checks need real ones.
const browser = await chromium.launch({ executablePath, headless: true, ignoreDefaultArgs: ["--hide-scrollbars"] });

/** The longest a scene may take. */
const SCENE_LIMIT_MS = 180_000;

async function scene(name, path, run, viewport = { width: 1280, height: 1000 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(new URL(path, base).href, { waitUntil: "load", timeout: 120_000 });
  await page.waitForFunction(() => customElements.get("phone-sim") !== undefined, null, { timeout: 60_000 });
  let timer;
  // A page caught in an endless loop answers nothing: the scene fails instead of waiting for it.
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no end after ${SCENE_LIMIT_MS / 1000} s`)), SCENE_LIMIT_MS);
  });
  try {
    // A scene that makes an error on purpose takes it out of `errors` and checks it there.
    const running = run(page, errors);
    running.catch(() => {});
    await Promise.race([running, deadline]);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}: ${error instanceof Error ? error.stack : error}`);
  } finally {
    clearTimeout(timer);
  }
  check(`${name}: no page errors`, errors, []);
  await context.close();
}

const rectOf = (page, selector) =>
  page.evaluate((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  }, selector);
const styleOf = (page, selector, props) =>
  page.evaluate(
    ([s, p]) => {
      const cs = getComputedStyle(document.querySelector(s));
      return Object.fromEntries(p.map((name) => [name, cs.getPropertyValue(name)]));
    },
    [selector, props],
  );

/** A mouse drag from `from` by `dx`, `dy` in `steps` moves, with optional work before the release. */
async function drag(page, from, dx, dy, steps = 8, beforeUp) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) await page.mouse.move(from.x + (dx * i) / steps, from.y + (dy * i) / steps);
  await beforeUp?.();
  await page.mouse.up();
  await page.waitForTimeout(320);
}
const center = (r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
const pageIndex = (page) => page.evaluate(() => window.phoneSimPlayground.page());

// 1. Box model with no reset: exactly 390 × 844, border-box, the status bar and island where they belong.
await scene("plain page", "/plain.html", async (page) => {
  const frame = await rectOf(page, "#portrait");
  check("portrait frame size", [frame.width, frame.height], [390, 844]);
  const s = await styleOf(page, "#portrait", ["box-sizing", "border-top-width", "padding-top", "padding-left", "border-top-left-radius", "margin-left", "align-self"]);
  check("portrait box model", s, { "box-sizing": "border-box", "border-top-width": "1px", "padding-top": "62px", "padding-left": "2px", "border-top-left-radius": "40px", "margin-left": "0px", "align-self": "auto" });
  const bar = await rectOf(page, "#portrait [data-phone-sim-status-bar]");
  check("status bar", [bar.x - frame.x, bar.y - frame.y, bar.width, bar.height], [1, 1, 388, 60]);
  const island = await rectOf(page, "#portrait [data-phone-sim-cutout]");
  check("island", [island.x - frame.x, island.y - frame.y, island.width, island.height], [134, 12, 122, 36]);
  const time = await rectOf(page, "#portrait [data-phone-sim-time]");
  near("time on the island's middle line", time.y + time.height / 2 - frame.y, 12 + 18, 1);
  const sides = await page.evaluate(() => {
    const cs = (s) => getComputedStyle(document.querySelector(s));
    return { time: [cs("#portrait [data-phone-sim-time]").width, cs("#portrait [data-phone-sim-time]").paddingLeft], indicators: [cs("#portrait [data-phone-sim-indicators]").width, cs("#portrait [data-phone-sim-indicators]").paddingRight] };
  });
  check("full width: the sides keep their track and 8px padding", sides, { time: ["119px", "8px"], indicators: ["119px", "8px"] });
  const land = await rectOf(page, "#landscape");
  check("landscape frame size", [land.width, land.height], [844, 390]);
  const landIsland = await rectOf(page, "#landscape [data-phone-sim-cutout]");
  check("landscape island on the left edge", [landIsland.x - land.x, landIsland.width, landIsland.height], [12, 36, 122]);
  near("landscape island centred", landIsland.y + landIsland.height / 2 - land.y, 195, 1);
  // 26.12.1 padded the island's side only (49px, and 2px opposite) and drew a status bar here.
  check("landscape margins", await styleOf(page, "#landscape", ["padding-left", "padding-right", "padding-top"]), { "padding-left": "58px", "padding-right": "58px", "padding-top": "2px" });
  check("no landscape status bar unasked", await styleOf(page, "#landscape [data-phone-sim-time]", ["visibility"]), { visibility: "hidden" });
  check("no overscroll lock with overscroll=none", await page.evaluate(() => document.documentElement.getAttribute("data-phone-sim-overscroll")), null);
});

// 2. Under Tailwind v3's unlayered Preflight the border survives; layered, it would not.
await scene("tailwind v3 preflight", "/tailwind.html", async (page) => {
  const s = await styleOf(page, "#frame", ["border-top-width", "box-sizing", "border-top-style"]);
  check("border survives Preflight", s, { "border-top-width": "1px", "box-sizing": "border-box", "border-top-style": "solid" });
  const frame = await rectOf(page, "#frame");
  check("frame size under Preflight", [frame.width, frame.height], [390, 844]);
  const ring = await styleOf(page, "#frame [data-phone-sim-cutout]", ["box-shadow"]);
  check("dark surface ring", ring["box-shadow"].includes("rgba(255, 255, 255, 0.2)"), true);
});
await scene("red control: layered CSS", "/layered.html", async (page) => {
  const s = await styleOf(page, "#frame", ["border-top-width"]);
  check("layered CSS loses its border under Preflight", s["border-top-width"], "0px");
});

// 3. Mouse swipes on the main page.
await scene("mouse swipe", "/", async (page) => {
  const frame = await rectOf(page, "#main");
  check("main frame size", [frame.width, frame.height], [390, 844]);
  check("overscroll lock", await page.evaluate(() => document.documentElement.getAttribute("data-phone-sim-overscroll")), "x");
  check("swipe surface marked", await page.evaluate(() => document.querySelector("#main").hasAttribute("data-phone-sim-swipe")), true);
  const cursors = await page.evaluate(() => ({
    content: getComputedStyle(document.querySelector("#lead")).cursor,
    code: getComputedStyle(document.querySelector("#code")).cursor,
    field: getComputedStyle(document.querySelector("#field")).cursor,
    bar: getComputedStyle(document.querySelector("#main [data-phone-sim-status-bar]")).cursor,
  }));
  check("cursors", cursors, { content: "grab", code: "text", field: "text", bar: "default" });

  // The page follows the pointer within 1 px in every frame, then turns.
  const lead = center(await rectOf(page, "#lead"));
  await page.mouse.move(lead.x, lead.y);
  await page.mouse.down();
  const offsets = [];
  let swiping = false;
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(lead.x - 14 * i, lead.y + (i % 2));
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
    swiping ||= await page.evaluate(() => document.documentElement.hasAttribute("data-phone-sim-swiping"));
    offsets.push((await page.evaluate(() => window.phoneSimPlayground.trackX())) + 14 * i);
  }
  check("swiping mark while dragging", swiping, true);
  const worst = Math.max(...offsets.map(Math.abs));
  near("page under the pointer (max px off)", worst, 0, 1);
  await page.mouse.up();
  await page.waitForTimeout(320);
  check("a swipe turns the page", await pageIndex(page), 1);
  check("swiping mark cleared", await page.evaluate(() => document.documentElement.hasAttribute("data-phone-sim-swiping")), false);
  const kinds = await page.evaluate(() => window.phoneSimPlayground.calls.map((c) => c.kind));
  check("sink: start then move in the crossing frame, end", [kinds[0], kinds[1], kinds.at(-1)], ["start", "move", "end"]);

  // And back.
  const pager = center(await rectOf(page, "#pager"));
  await drag(page, pager, 150, 0);
  check("a swipe back turns back", await pageIndex(page), 0);

  // A short drag goes back.
  await drag(page, lead, -15, 0, 3);
  check("short drag: no page turn", await pageIndex(page), 0);
  check("short drag: cancelled", await page.evaluate(() => window.phoneSimPlayground.calls.at(-1)), { kind: "cancel", reason: "short-drag" });

  // Escape mid-swipe.
  await drag(page, lead, -150, 0, 8, () => page.keyboard.press("Escape"));
  check("Escape: no page turn", await pageIndex(page), 0);
  check("Escape: cancelled", await page.evaluate(() => window.phoneSimPlayground.calls.at(-1)?.reason), "escape");

  // Escape before the press has decided: the key stays the page's, and no swipe comes of the press.
  const calm = await page.evaluate(() => {
    addEventListener("keydown", (event) => (window.escapeUsed = event.defaultPrevented), { once: true });
    return window.phoneSimPlayground.calls.length;
  });
  await page.mouse.move(lead.x, lead.y);
  await page.mouse.down();
  await page.keyboard.press("Escape");
  await page.mouse.move(lead.x - 150, lead.y, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(320);
  check("Escape before a swipe: none comes, and the key is free", await page.evaluate((n) => [window.phoneSimPlayground.calls.length - n, window.escapeUsed], calm), [0, false]);
  check("Escape before a swipe: no page turn", await pageIndex(page), 0);

  // Kept content, a scrollbar, and code keep their drags.
  const before = await page.evaluate(() => window.phoneSimPlayground.calls.length);
  await drag(page, center(await rectOf(page, "#keep")), -150, 0);
  check("data-swipe-keep: no page turn", await pageIndex(page), 0);
  const list = await rectOf(page, "#list");
  await drag(page, { x: list.x + list.width - 6, y: list.y + 20 }, -150, 0);
  check("scrollbar: no page turn", await pageIndex(page), 0);
  const code = await rectOf(page, "#code");
  await drag(page, { x: code.x + 10, y: code.y + 10 }, 120, 0);
  check("code: no page turn", await pageIndex(page), 0);
  check("code: text selected", await page.evaluate(() => String(getSelection()).length > 0), true);
  check("kept presses never reach the sink", await page.evaluate(() => window.phoneSimPlayground.calls.length), before);

  // A swipe starting on a button swallows its click; a plain click does not.
  const tap = center(await rectOf(page, "#tap"));
  await drag(page, tap, -150, 0);
  check("swipe from a button: page turns", await pageIndex(page), 1);
  check("swipe from a button: no click", await page.evaluate(() => window.phoneSimPlayground.taps()), 0);
  await drag(page, center(await rectOf(page, "#pager")), 150, 0);
  check("back to the first page", await pageIndex(page), 0);
  await page.mouse.click(tap.x, tap.y);
  check("plain click counts", await page.evaluate(() => window.phoneSimPlayground.taps()), 1);
});

// 3b. fit="contain" at a narrow, short window: clamped to its container, never squeezed by its flex sibling, and
// no sideways page scroll.
await scene(
  "contain at 420 × 700",
  "/",
  async (page) => {
    const frame = await rectOf(page, "#main");
    const stage = await rectOf(page, ".stage");
    near("frame as wide as the stage allows", frame.width, Math.min(390, stage.width - 32), 1);
    check("frame no taller than the stage", frame.height <= stage.height - 32 + 0.5, true);
    check("no sideways page scroll", await page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth), true);
  },
  { width: 420, height: 700 },
);

// 4. fit="scale": the frame scales to its box and the sink gets unscaled coordinates.
await scene("fit scale", "/", async (page) => {
  const box = await rectOf(page, "#small-box");
  const scale = await page.evaluate(() => Number(getComputedStyle(document.querySelector("#scaled")).getPropertyValue("--phone-sim-scale")));
  near("scale fits the width", scale, Math.min(1, (box.width - 2) / 390, (box.height - 2) / 844), 0.01);
  const frame = await rectOf(page, "#scaled");
  near("scaled width", frame.width, 390 * scale, 0.5);
  const content = center(await rectOf(page, "#scaled-content"));
  await drag(page, content, -120, 0, 6);
  const calls = await page.evaluate(() => window.phoneSimPlayground.scaledCalls);
  const end = calls.find((c) => c.kind === "end");
  near("sink dx is unscaled", end?.dx ?? 0, -120 / scale, 0.01);
});

// 5. Toggling the frame keeps the content: the same nodes, scroll position and focus.
await scene("toggle without remount", "/", async (page) => {
  await page.evaluate(() => {
    window.listNode = document.querySelector("#list");
    window.listNode.scrollTop = 50;
    document.querySelector("#field").focus();
  });
  const results = [];
  for (const active of [false, true, false, true]) {
    results.push(
      await page.evaluate((next) => {
        const el = document.querySelector("#main");
        el.active = next;
        const list = document.querySelector("#list");
        return {
          state: el.getAttribute("data-phone-sim"),
          same: list === window.listNode,
          scrollTop: list.scrollTop,
          focused: document.activeElement === document.querySelector("#field"),
          bar: el.querySelector("[data-phone-sim-status-bar]") !== null,
          lock: document.documentElement.getAttribute("data-phone-sim-overscroll"),
          header: getComputedStyle(el.querySelector('[slot="header"]')).display,
        };
      }, active),
    );
  }
  check("toggle false → true → false → true", results, [
    { state: "inactive", same: true, scrollTop: 50, focused: true, bar: false, lock: null, header: "none" },
    { state: "active", same: true, scrollTop: 50, focused: true, bar: true, lock: "x", header: "flex" },
    { state: "inactive", same: true, scrollTop: 50, focused: true, bar: false, lock: null, header: "none" },
    { state: "active", same: true, scrollTop: 50, focused: true, bar: true, lock: "x", header: "flex" },
  ]);
  // The toggle button keeps its place while the frame changes.
  const before = await rectOf(page, "#toggle");
  await page.click("#toggle");
  const after = await rectOf(page, "#toggle");
  check("toggle button stable", [after.x, after.y, after.width, after.height], [before.x, before.y, before.width, before.height]);
  await page.click("#toggle");
});

const scrollTo = (page, selector) => page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: "start" }), selector);
const edges = (page, key) => page.evaluate((k) => window.phoneSimEdges[k].slice(), key);

// 6. Landscape chrome, with the status bar asked for: the island, the time and the icons take presses, with the default
// cursor and no swipe; the content still swipes.
await scene("landscape chrome", "/edges.html", async (page) => {
  await scrollTo(page, "#landscape");
  for (const part of ["[data-phone-sim-cutout]", "[data-phone-sim-time]", "[data-phone-sim-indicators]"]) {
    const r = await rectOf(page, `#landscape ${part}`);
    check(`landscape ${part}: drawn`, r.width > 0 && r.height > 0, true);
    const point = center(r);
    const hit = await page.evaluate(({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      return { chrome: el?.closest("[data-phone-sim-keep]") != null, cursor: el ? getComputedStyle(el).cursor : null };
    }, point);
    check(`landscape ${part}: takes the press, default cursor`, hit, { chrome: true, cursor: "default" });
    const before = (await edges(page, "landscapeCalls")).length;
    await drag(page, point, 150, 0);
    check(`landscape ${part}: a drag on it never swipes`, (await edges(page, "landscapeCalls")).length, before);
  }
  await drag(page, center(await rectOf(page, "#landscape-content")), -150, 0);
  check("landscape content still swipes", (await edges(page, "landscapeCalls")).at(-1), "end");
});

// 6b. Hardware and screen, on frame.html: every finish tone with every screen tone, in both orientations, contained and
// covering, with a page of its own background.
await scene("finish and surface", "/frame.html?bare&preset=iphone-18-pro&page=own&fit=none&status-bar=true", async (page) => {
  await page.addStyleTag({ content: "#phone { --phone-sim-duration: 0s }" });
  // The page sets the frame up after it is drawn: that change still moves at the usual pace.
  await page.waitForFunction(() => document.getAnimations().length === 0);
  for (const finish of ["black", "silver"]) {
    for (const surface of ["light", "dark"]) {
      for (const orientation of ["portrait", "landscape"]) {
        for (const viewportFit of ["contain", "cover"]) {
          const name = `${finish}, ${surface}, ${orientation}, ${viewportFit}`;
          const seen = await page.evaluate(
            async ([finish, surface, orientation, viewportFit]) => {
              const phone = document.getElementById("phone");
              Object.assign(phone, { finish, surface, orientation, viewportFit });
              await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
              const rgb = (colour) => (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
              const light = (colour) => {
                const [r, g, b] = rgb(colour).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
                return 0.2126 * r + 0.7152 * g + 0.0722 * b;
              };
              const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
              const cs = getComputedStyle(phone);
              const paper = cs.getPropertyValue("--phone-sim-screen");
              const ink = ["[data-phone-sim-time]", "[data-phone-sim-indicators]"].map((s) => getComputedStyle(phone.querySelector(s)).color);
              const home = getComputedStyle(phone.querySelector("[data-phone-sim-home-indicator]")).backgroundColor;
              const [frame, app] = [phone.getBoundingClientRect(), document.getElementById("page").getBoundingClientRect()];
              const band = Number.parseFloat(cs.borderTopWidth);
              const glass = { left: frame.left + band, top: frame.top + band, right: frame.right - band, bottom: frame.bottom - band };
              const bar = phone.querySelector("[data-phone-sim-time]").getBoundingClientRect();
              const under = document.elementFromPoint(bar.right + (orientation === "portrait" ? 4 : 60), glass.top + 6);
              const corner = document.elementFromPoint(glass.left + 5, glass.top + 5);
              return {
                contrast: Math.min(...[...ink, home, cs.color].map((colour) => contrast(colour, paper))),
                // Where the body's own curve is not known, a circle stands in for it, a little less round.
                screenRadius: (Number.parseFloat(cs.borderTopLeftRadius) - band) / (CSS.supports("corner-shape", "superellipse(1.293)") ? 1 : 0.84),
                fills: [app.left - glass.left, app.top - glass.top, glass.right - app.right, glass.bottom - app.bottom],
                pageUnderBar: under?.closest("#page") != null,
                pageInCorner: corner?.closest("#page") != null,
                titleBelowTime: document.querySelector("#page h1").getBoundingClientRect().top - bar.bottom,
              };
            },
            [finish, surface, orientation, viewportFit],
          );
          check(`${name}: ink at least 4.5 to 1 on the screen`, seen.contrast >= 4.5, true);
          check(`${name}: the screen's corner is concentric to the body's`, Math.round(seen.screenRadius * 100) / 100, 64);
          check(`${name}: the page is clipped to the corner`, seen.pageInCorner, false);
          check(`${name}: the page's title clears the time by the insets alone`, seen.titleBelowTime >= 14, true);
          const margins = viewportFit === "cover" ? [0, 0, 0, 0] : orientation === "portrait" ? [0, 62, 0, 34] : [62, 32, 62, 21];
          check(`${name}: the page's place on the glass`, seen.fills, margins);
          check(`${name}: presses beside the bar's parts reach a covering page`, seen.pageUnderBar, viewportFit === "cover");
        }
      }
    }
  }
});

// 6c. Turning, folding and dressing the phone: nothing of the page is lost, nothing jumps, reduced motion is at the end
// at once, and a waiting page is hidden under its chrome.
await scene("turning", "/frame.html?bare&preset=iphone-duo&finish=black&fit=none", async (page) => {
  await page.evaluate(() => {
    const phone = document.getElementById("phone");
    phone.preset = "iphone-18-pro";
    window.kept = ["#page", "#name", "[data-phone-sim-cutout]", "[data-phone-sim-layer]"].map((s) => [s, phone.querySelector(s)]);
    document.getElementById("page").scrollTop = 120;
    document.getElementById("name").focus();
  });
  await page.waitForTimeout(600);
  for (const change of [{ orientation: "landscape" }, { orientation: "landscape-secondary" }, { orientation: "portrait", finish: "sage" }, { preset: "iphone-duo", fold: 0 }, { fold: 180 }, { preset: "iphone", finish: undefined }]) {
    const run = await page.evaluate(async (next) => {
      const phone = document.getElementById("phone");
      const sizes = [phone.offsetWidth];
      Object.assign(phone, next);
      const start = performance.now();
      while (performance.now() - start < 650) {
        await new Promise((r) => requestAnimationFrame(r));
        sizes.push(phone.offsetWidth);
      }
      const [first, last] = [sizes[0], sizes.at(-1)];
      const running = document.getAnimations().filter((a) => phone.contains(a.effect?.target ?? null)).length;
      return {
        changed: first !== last,
        between: sizes.some((w) => w !== first && w !== last),
        overshoots: sizes.some((w) => w < Math.min(first, last) || w > Math.max(first, last)),
        running,
        kept: window.kept.every(([s, node]) => phone.querySelector(s) === node && node.isConnected),
        focused: document.activeElement === document.getElementById("name"),
      };
    }, change);
    const name = JSON.stringify(change);
    check(`${name}: moves there in steps`, [run.changed ? run.between : true, run.overshoots], [true, false]);
    check(`${name}: at rest afterwards`, run.running, 0);
    check(`${name}: the same nodes, the same focus`, [run.kept, run.focused], [true, true]);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  const atOnce = await page.evaluate(() => {
    const phone = document.getElementById("phone");
    phone.orientation = "landscape";
    return [phone.offsetWidth, phone.offsetHeight];
  });
  check("reduced motion: at the end at once", atOnce, [844, 390]);
  const columns = () => page.evaluate(() => getComputedStyle(document.getElementById("rows")).columnCount);
  check("container query: two columns on its side", await columns(), "2");
  await page.evaluate(() => (document.getElementById("phone").orientation = "portrait"));
  check("container query: one upright", await columns(), "auto");
  const seen = () => page.evaluate(() => ["#page", "[data-phone-sim-time]", "[data-phone-sim-cutout]"].map((s) => getComputedStyle(document.querySelector(`#phone ${s}`)).visibility));
  await page.evaluate(() => document.getElementById("phone").setAttribute("data-phone-sim-wait", ""));
  check("waiting: the page is hidden, the chrome is not", await seen(), ["hidden", "visible", "visible"]);
  await page.evaluate(() => document.getElementById("phone").removeAttribute("data-phone-sim-wait"));
  check("ready: the page shows", await seen(), ["visible", "visible", "visible"]);
});

// 6d. Every frame of a change, held still and looked at: the cutout, the time and the icons are never seen over a contained
// page, and a finish that comes or goes takes the glass from see-through to its colour and back, with no metal under it
// while it is not opaque.
await scene("nothing crosses the page", "/frame.html?bare&preset=iphone-18-pro&fit=none", async (page) => {
  await page.waitForFunction(() => document.getAnimations().length === 0);
  /** Makes `next` and samples 30 moments of it. */
  const samples = (next) =>
    page.evaluate((change) => {
      const phone = document.getElementById("phone");
      Object.assign(phone, change);
      const moving = document.getAnimations();
      for (const one of moving) one.pause();
      const parts = ["cutout", "time", "indicators"].map((name) => phone.querySelector(`[data-phone-sim-${name}]`));
      const content = document.getElementById("page");
      /** What is seen of a part: its opacity, and the filter that takes it away while it changes place. */
      const shownOf = (cs) => (cs.visibility === "visible" ? Number(cs.opacity) * Number(cs.filter.match(/opacity\(([\d.e-]+)\)/)?.[1] ?? 1) : 0);
      const alpha = (colour) => (colour.startsWith("rgba") ? Number(colour.match(/[\d.]+(?=\)$)/)[0]) : 1);
      const seen = [];
      for (let t = 0; t <= 450; t += 15) {
        for (const one of moving) one.currentTime = t;
        const p = content.getBoundingClientRect();
        const over = parts.map((part) => {
          const r = part.getBoundingClientRect();
          const cs = getComputedStyle(part);
          const across = Math.min(r.right, p.right) - Math.max(r.left, p.left);
          const down = Math.min(r.bottom, p.bottom) - Math.max(r.top, p.top);
          return shownOf(cs) > 0.02 && r.width > 0 ? Math.max(0, Math.min(across, down)) : 0;
        });
        const cs = getComputedStyle(phone);
        const image = cs.backgroundImage;
        seen.push({
          over: Math.max(...over),
          shown: shownOf(getComputedStyle(parts[0])),
          // A finish that is gone leaves the glass its colour for a moment, as a shadow that fills it.
          glass: image === "none" ? Math.max(...[cs.backgroundColor, cs.boxShadow.match(/rgba?\([^)]*\)/)?.[0] ?? "rgba(0, 0, 0, 0)"].map(alpha)) : alpha(image.match(/rgba?\([^)]*\)/)[0]),
          metal: Number(cs.getPropertyValue("--phone-sim-presence")),
          layered: image !== "none",
          // The background's first picture is only there to load: it has no size.
          unseen: image === "none" || cs.backgroundSize.startsWith("0px"),
          // The glass and its paper end where the band begins.
          within: image === "none" || cs.backgroundClip.includes("padding-box"),
          picture: cs.borderImageSource !== "none",
          covered: cs.outlineStyle === "solid" && Number.parseFloat(cs.outlineWidth) >= 5 && alpha(cs.outlineColor) > 0.95,
        });
      }
      for (const one of moving) one.finish();
      return seen;
    }, next);

  for (const change of [
    { finish: "black" },
    { orientation: "landscape" },
    { orientation: "landscape-secondary" },
    { orientation: "portrait" },
    { orientation: "landscape", statusBar: true },
    { orientation: "portrait" },
    { preset: "iphone-max" },
    { preset: "iphone-se" },
    { preset: "iphone-duo" },
    { fold: 0 },
    { fold: 180 },
    { preset: "android", finish: undefined },
    { orientation: "landscape" },
  ]) {
    const seen = await samples(change);
    check(`${JSON.stringify(change)}: nothing crosses the page (px of overlap)`, Math.round(Math.max(...seen.map((s) => s.over))), 0);
  }
  await samples({ preset: "iphone", orientation: "portrait", statusBar: "auto" });
  const turn = await samples({ orientation: "landscape" });
  check("turning: the cutout is there, gone in the middle third, there again", [turn[0].shown, ...turn.slice(10, 21).map((s) => Math.round(s.shown)), turn.at(-1).shown], [1, ...Array(11).fill(0), 1]);

  const on = await samples({ finish: "silver", surface: "dark" });
  const steps = (list) => Math.max(...list.slice(1).map((s, i) => Math.abs(s.glass - list[i].glass)));
  check("finish on: from see-through to opaque", [on[0].glass, on.at(-1).glass], [0, 1]);
  check("finish on: in steps", steps(on) < 0.2, true);
  check("finish on: no metal before the glass is opaque", on.every((s) => s.metal === 0 || s.glass === 1), true);
  check("finish on: the picture is not there at first, and is at the end", [on[0].picture, on.at(-1).picture], [false, true]);
  check("finish on: the metal is black when the picture comes, and shows at the end", [on.find((s) => s.picture)?.covered, on.at(-1).covered], [true, false]);
  check("finish on: the cutout stays", Math.min(...on.map((s) => s.shown)), 1);
  const off = await samples({ finish: undefined });
  check("finish off: from opaque to see-through", [off[0].glass, off.at(-1).glass], [1, 0]);
  check("finish off: in steps", steps(off) < 0.2, true);
  check("finish off: the picture is there at first and gone at the end", [off[0].picture, off.at(-1).picture], [true, false]);
  check("finish on and off: the body's picture is never seen in the glass", [...on, ...off].every((s) => s.unseen), true);
  check("finish on and off: the glass never lies over the metal", [...on, ...off].every((s) => s.within), true);
  check("finish off: the metal is black before the picture goes", off.findLast((s) => s.picture)?.covered, true);
  check("finish off: the metal is gone before the glass clears", off.every((s) => !s.layered || s.glass === 1), true);
});

// 6e. High contrast: the glass and its ink in the reader's colours, a band in the text's, and focus as a ring around it. On
// paper the metal and the glass are printed, though they are backgrounds.
await scene("high contrast and print", "/frame.html?bare&preset=iphone-18-pro&finish=silver&fit=none", async (page) => {
  for (const colorScheme of ["dark", "light"]) {
    await page.emulateMedia({ forcedColors: "active", colorScheme });
    const [ground, text] = colorScheme === "dark" ? ["rgb(0, 0, 0)", "rgb(255, 255, 255)"] : ["rgb(255, 255, 255)", "rgb(0, 0, 0)"];
    const seen = () =>
      page.evaluate(() => {
        const cs = getComputedStyle(document.getElementById("phone"));
        return { glass: cs.backgroundImage.match(/rgba?\([^)]*\)/)?.[0], ink: getComputedStyle(document.querySelector("[data-phone-sim-indicators]")).color, picture: cs.borderImageSource, band: [cs.outlineColor, cs.outlineOffset, cs.outlineWidth].join(" "), border: cs.borderTopColor };
      });
    await page.waitForTimeout(600);
    const rest = await seen();
    check(`high contrast, ${colorScheme}: glass, ink and band`, [rest.glass, rest.ink, rest.border, rest.picture === "none"], [ground, text, text, true]);
    await page.keyboard.press("Tab");
    await page.evaluate(() => {
      const phone = document.getElementById("phone");
      phone.tabIndex = 0;
      phone.focus({ focusVisible: true });
    });
    const focused = await seen();
    check(`high contrast, ${colorScheme}: focus is a ring outside the band`, focused.band.endsWith(" 2px 4px") && !focused.band.startsWith(text) && focused.border === text, true);
    await page.evaluate(() => document.getElementById("phone").blur());
  }
  await page.emulateMedia({ forcedColors: null, colorScheme: null, media: "print" });
  check("print: the backgrounds are printed", await page.evaluate(() => getComputedStyle(document.getElementById("phone")).printColorAdjust), "exact");
});

// 6f. An island that asks for room: the time and the icons keep clear of it, and leave when there is none.
await scene("room for the island", "/frame.html?bare&preset=iphone&finish=black&fit=none", async (page) => {
  await page.addStyleTag({ content: "#phone { --phone-sim-duration: 0s }" });
  for (const [width, shown] of [[122, true], [200, true], [330, false]]) {
    const parts = await page.evaluate((w) => {
      const phone = document.getElementById("phone");
      phone.style.setProperty("--phone-sim-island-width", `${w}px`);
      const middle = phone.getBoundingClientRect().left + phone.offsetWidth / 2;
      const top = phone.getBoundingClientRect().top;
      return ["time", "indicators"].map((name) => {
        const r = phone.querySelector(`[data-phone-sim-${name}]`).getBoundingClientRect();
        return { gap: Math.min(Math.abs(r.left - middle), Math.abs(r.right - middle)) - w / 2, shown: r.top > top };
      });
    }, width);
    check(`island of ${width} px: ${shown ? "both sides show" : "no room for the sides"}`, parts.map((part) => part.shown), [shown, shown]);
    check(`island of ${width} px: the sides keep clear of it`, parts.every((part) => part.gap >= -0.5), true);
  }
});

// 7. At 320 px every preset's time, cutout and icons stay apart, and the icons stay inside their side.
await scene(
  "narrow frames at 320 px",
  "/edges.html",
  async (page) => {
    for (const preset of ["iphone", "iphone-max", "iphone-notch", "iphone-se", "android"]) {
      await scrollTo(page, `#narrow-${preset}`);
      const parts = await page.evaluate((id) => {
        const root = document.getElementById(id);
        const box = (s) => {
          const el = root.querySelector(s);
          if (el === null) return null;
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        const indicators = root.querySelector("[data-phone-sim-indicators]").getBoundingClientRect();
        const icons = Array.from(root.querySelectorAll("[data-phone-sim-indicators] > svg:not([data-phone-sim-icon=ring])")).map((svg) => svg.getBoundingClientRect());
        return {
          frame: root.getBoundingClientRect().width,
          time: box("[data-phone-sim-time]"),
          cutout: box("[data-phone-sim-cutout]"),
          indicators: box("[data-phone-sim-indicators]"),
          iconsInside: icons.every((r) => r.left >= indicators.left - 0.01 && r.right <= indicators.right + 0.01),
          timeText: (() => {
            const el = root.querySelector("[data-phone-sim-time]");
            return el.scrollWidth <= el.clientWidth;
          })(),
        };
      }, `narrow-${preset}`);
      check(`${preset} at 320: frame width`, parts.frame, 320);
      const overlap = (a, b) => (a === null || b === null ? 0 : Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)));
      check(`${preset} at 320: time and cutout apart`, overlap(parts.time, parts.cutout), 0);
      check(`${preset} at 320: cutout and icons apart`, overlap(parts.cutout, parts.indicators), 0);
      check(`${preset} at 320: time and icons apart`, overlap(parts.time, parts.indicators), 0);
      check(`${preset} at 320: icons inside their side, time unclipped`, [parts.iconsInside, parts.timeText], [true, true]);
    }
  },
  { width: 1280, height: 1000 },
);

// 8. The click guard: element.click() during the release passes and the swipe's own click is still swallowed; with
// no click, its window listeners go within ~120 ms; a counted click on another surface passes; released outside the
// surface, the click on the element holding both is swallowed.
await scene("click guard", "/edges.html", async (page) => {
  await scrollTo(page, "#common");
  const text = center(await rectOf(page, "#a-text"));
  const resetClicks = () => page.evaluate(() => void (window.phoneSimEdges.clicks.length = 0));

  for (const during of ["pointerup", "mouseup"]) {
    await resetClicks();
    await page.evaluate((type) => {
      document.getElementById("surface-a").addEventListener(type, () => document.getElementById("button-a").click(), { once: true });
    }, during);
    await drag(page, text, -150, 0);
    check(`element.click() during ${during}: it passes (no count), the swipe's own click is swallowed`, await edges(page, "clicks"), [{ target: "button-a", detail: 0 }]);
    check(`element.click() during ${during}: the swipe ended`, (await edges(page, "aCalls")).at(-1), "end");
  }

  const before = await page.evaluate(() => window.phoneSimWindowListeners());
  await page.evaluate(({ x, y }) => {
    // A swipe whose release makes no click (synthetic pointer events make none).
    const target = document.getElementById("a-text");
    const fire = (type, dx, buttons) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 1, pointerType: "mouse", isPrimary: true, button: type === "pointermove" ? -1 : 0, buttons, clientX: x + dx, clientY: y }));
    fire("pointerdown", 0, 1);
    fire("pointermove", -40, 1);
    fire("pointerup", -40, 0);
  }, text);
  const armed = await page.evaluate(() => window.phoneSimWindowListeners());
  const added = armed.filter((type, i) => armed.indexOf(type) === i).flatMap((type) => Array(Math.max(0, armed.filter((t) => t === type).length - before.filter((t) => t === type).length)).fill(type));
  check("no click: the guard is armed", added, ["click", "pointerdown"]);
  await page.waitForTimeout(125);
  check("no click: its window listeners are gone after 125 ms", await page.evaluate(() => window.phoneSimWindowListeners()), before);

  await resetClicks();
  const bBefore = (await edges(page, "bCalls")).length;
  await page.evaluate(() => {
    document.getElementById("surface-a").addEventListener("pointerup", () => document.getElementById("button-b").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })), { once: true });
  });
  await drag(page, text, -150, 0);
  check("a counted click on surface B passes; A's own click is swallowed", await edges(page, "clicks"), [{ target: "button-b", detail: 1 }]);
  check("surface B never swiped", (await edges(page, "bCalls")).length, bBefore);

  await resetClicks();
  const a = await rectOf(page, "#surface-a");
  const gap = { x: a.x + a.width + 20, y: text.y };
  await drag(page, text, gap.x - text.x, 0);
  check("released outside A: the click on the element holding both is swallowed", await edges(page, "clicks"), []);
  await page.mouse.click(...Object.values(center(await rectOf(page, "#button-b"))));
  check("then a plain click on B counts", await edges(page, "clicks"), [{ target: "button-b", detail: 1 }]);
});

// 8b. The guard's claims: a binding that detaches inside its onEnd keeps the other binding's claim armed (nested
// surfaces, two bindings on one element), so the release's click on the dragged button is swallowed; in an open and a
// closed shadow root the dragged button's click is swallowed and an unrelated counted click passes. Each drag starts
// at the right of a 360 px button and stays on it, so the browser's own click lands on the button.
await scene("click guard claims", "/edges.html", async (page) => {
  await scrollTo(page, "#claims");
  const resetClicks = () => page.evaluate(() => void (window.phoneSimEdges.claimClicks.length = 0));
  const onButton = (r) => ({ x: r.x + r.width - 30, y: r.y + r.height / 2 });

  for (const [name, button, ends] of [
    ["nested surfaces", "#nest-button", ["nest-outer:end", "nest-inner:end"]],
    ["two bindings on one element", "#same-button", ["same-first:end", "same-second:end"]],
  ]) {
    await resetClicks();
    const before = (await edges(page, "claimCalls")).length;
    const r = await rectOf(page, button);
    await drag(page, onButton(r), -150, 0);
    const calls = (await edges(page, "claimCalls")).slice(before);
    check(`${name}: both bindings swiped and ended, the second detaching in its onEnd`, calls.filter((c) => c.endsWith(":end")), ends);
    check(`${name}: the release's click on the dragged button is swallowed`, await edges(page, "claimClicks"), []);
    await page.mouse.click(r.x + 20, r.y + r.height / 2);
    check(`${name}: then a plain click counts`, (await edges(page, "claimClicks")).map((c) => c.target), [button.slice(1)]);
  }

  for (const [mode, unrelated] of [
    ["open", "sibling"],
    ["closed", "outside"],
  ]) {
    await resetClicks();
    const r = await page.evaluate((m) => window.phoneSimEdges.shadowBox(m, "drag"), mode);
    await page.evaluate(([m, t]) => window.phoneSimEdges.clickOnRelease(m, t), [mode, unrelated]);
    const before = (await edges(page, "claimCalls")).length;
    await drag(page, onButton(r), -150, 0);
    check(`${mode} shadow root: the swipe ended`, (await edges(page, "claimCalls")).slice(before).at(-1), `${mode}-surface:end`);
    const expected = { target: unrelated === "sibling" ? `${mode}-sibling` : "closed-outside", detail: 1 };
    check(`${mode} shadow root: the unrelated counted click passes; the dragged button's own is swallowed`, await edges(page, "claimClicks"), [expected]);
    await resetClicks();
    await page.mouse.click(r.x + 20, r.y + r.height / 2);
    check(`${mode} shadow root: then a plain click on the button counts`, await edges(page, "claimClicks"), [{ target: `${mode}-drag`, detail: 1 }]);
  }
});

// 8c. The lifecycle of a press. Two bindings on one surface sharing a composed sink each get their own start and their
// own end or cancel. A surface in an open root inside a closed one: a counted click on a sibling in either root passes
// and keeps the guard, after a swipe that ends or one cancelled by Escape, while the dragged button's own click is
// swallowed. A slotted submit button dragged: its click is swallowed and the form is not submitted. Released on another
// slot's element, or on a closed root's direct child beside the surface: the browser's click on the host is
// swallowed. A closed host with a slotted pager, or a <phone-sim> with a pager, removed mid-swipe: the pager hears the
// cancel and swipes again once back. A pressed element moved out of the frame mid-swipe: the pager still hears the end.
// A <phone-sim> put back inside the teardown cancel its removal caused: a live frame that swipes again.
await scene("press lifecycle", "/edges.html", async (page) => {
  await scrollTo(page, "#lifecycle");
  const life = (key) => page.evaluate((k) => window.phoneSimEdges[k].slice(), key);
  const resetClicks = () => page.evaluate(() => void (window.phoneSimEdges.lifeClicks.length = 0));
  const lifeBox = (part) => page.evaluate((p) => window.phoneSimEdges.lifeBox(p), part);
  const submits = () => page.evaluate(() => window.phoneSimEdges.submits());
  const pagerOf = (name) => page.evaluate((n) => ({ heard: window.phoneSimEdges[n].heard.slice(), phase: window.phoneSimEdges[n].phase() }), name);
  const callsSince = async (before) => (await life("lifeCalls")).slice(before);
  const tally = (calls, entry) => calls.filter((c) => c === entry).length;

  // Two bindings, one composed sink.
  let before = (await life("lifeCalls")).length;
  const dualButton = await rectOf(page, "#dual-button");
  await drag(page, { x: dualButton.x + dualButton.width - 30, y: dualButton.y + dualButton.height / 2 }, -100, 0);
  const dual = await callsSince(before);
  for (const name of ["dual-a", "dual-b"]) {
    check(`two bindings sharing a composed sink: ${name} hears 2 starts, 1 end, 1 cancel`, [tally(dual, `${name}:start`), tally(dual, `${name}:end`), tally(dual, `${name}:cancel:short-drag`)], [2, 1, 1]);
  }

  // Open root in a closed one.
  const oic = await lifeBox("oic-drag");
  const onOic = { x: oic.x + oic.width - 30, y: oic.y + oic.height / 2 };
  for (const [which, escape] of [
    ["outer", false],
    ["inner", false],
    ["outer", true],
    ["inner", true],
  ]) {
    await resetClicks();
    before = (await life("lifeCalls")).length;
    await page.evaluate((w) => window.phoneSimEdges.oicClickOnRelease(w), which);
    await drag(page, onOic, -150, 0, 8, escape ? () => page.keyboard.press("Escape") : undefined);
    const how = escape ? "after an Escape" : "after a swipe";
    check(`open in closed, ${how}: the swipe ${escape ? "was cancelled" : "ended"}`, (await callsSince(before)).at(-1), escape ? "oic:cancel:escape" : "oic:end");
    check(`open in closed, ${how}: the ${which} sibling's counted click passes, the dragged button's own is swallowed`, await life("lifeClicks"), [`oic-${which}-sibling:1`]);
  }
  await resetClicks();
  await page.mouse.click(oic.x + 20, oic.y + oic.height / 2);
  check("open in closed: then a plain click on the button counts", await life("lifeClicks"), ["oic-drag:1"]);

  // A slotted submit button.
  const submit = await rectOf(page, "#slot-submit");
  await resetClicks();
  let sent = await submits();
  before = (await life("lifeCalls")).length;
  await drag(page, { x: submit.x + submit.width - 30, y: submit.y + submit.height / 2 }, -150, 0);
  check("slotted submit button: the swipe ended", (await callsSince(before)).at(-1), "slot:end");
  check("slotted submit button: its click is swallowed, the form not submitted", [await life("lifeClicks"), await submits()], [[], sent]);
  await page.mouse.click(submit.x + 20, submit.y + submit.height / 2);
  check("slotted submit button: then a plain click submits", [await life("lifeClicks"), await submits()], [["slot-host:1"], sent + 1]);

  // Released on another slot's element under the same host.
  await resetClicks();
  sent = await submits();
  before = (await life("lifeCalls")).length;
  const other = await rectOf(page, "#slot-other");
  await drag(page, { x: submit.x + 20, y: submit.y + submit.height / 2 }, other.x + other.width / 2 - (submit.x + 20), 0);
  check("slotted button released on another slot's element: the swipe ended", (await callsSince(before)).at(-1), "slot:end");
  check("slotted button released on another slot's element: the click on the host is swallowed", [await life("lifeClicks"), await submits()], [[], sent]);
  await page.mouse.click(...Object.values(center(other)));
  check("then a plain click on the other element counts", [await life("lifeClicks"), await submits()], [["slot-host:1"], sent]);

  // Released on a closed root's direct child beside the surface.
  await resetClicks();
  const directDrag = await lifeBox("direct-drag");
  const directSibling = await lifeBox("direct-sibling");
  before = (await life("lifeCalls")).length;
  await drag(page, { x: directDrag.x + 20, y: directDrag.y + directDrag.height / 2 }, directSibling.x + directSibling.width / 2 - (directDrag.x + 20), 0);
  check("released on a closed root's direct child: the swipe ended", (await callsSince(before)).at(-1), "direct:end");
  check("released on a closed root's direct child: the click on the host is swallowed", await life("lifeClicks"), []);
  await page.mouse.click(...Object.values(center(directSibling)));
  check("then a plain click on the sibling counts", await life("lifeClicks"), ["direct-sibling:1", "direct-host:1"]);

  // A closed host with a slotted pager, removed mid-swipe.
  const slotPager = center(await lifeBox("slot-pager"));
  await page.evaluate(() => window.phoneSimEdges.removeSlotHostInMove());
  await drag(page, slotPager, -150, 0);
  let pager = await pagerOf("slotPager");
  check("closed host removed mid-swipe: its slotted pager hears the cancel and is idle", [pager.heard, pager.phase], [["mouse-start", "mouse-move", "cancel"], "idle"]);
  await page.evaluate(() => window.phoneSimEdges.restoreSlotHost());
  let tracking = null;
  await drag(page, slotPager, -150, 0, 8, async () => (tracking = (await pagerOf("slotPager")).phase));
  pager = await pagerOf("slotPager");
  check("closed host put back: its pager swipes again and ends idle", [tracking, pager.heard.at(-1), pager.phase], ["tracking", "mouse-end", "idle"]);

  // A <phone-sim> with a pager, removed inside a move.
  await scrollTo(page, "#life-stage");
  const card = center(await rectOf(page, "#life-card"));
  await page.evaluate(() => window.phoneSimEdges.setLifeMode("remove-in-move"));
  await drag(page, card, -150, 0);
  pager = await pagerOf("framePager");
  check("frame removed inside a move: its pager hears the cancel and is idle", [pager.heard, pager.phase], [["mouse-start", "mouse-move", "cancel"], "idle"]);
  await page.evaluate(() => window.phoneSimEdges.restoreLife());
  tracking = null;
  await drag(page, card, -150, 0, 8, async () => (tracking = (await pagerOf("framePager")).phase));
  pager = await pagerOf("framePager");
  check("frame put back: its pager swipes again and ends idle", [tracking, pager.heard.at(-1), pager.phase], ["tracking", "mouse-end", "idle"]);

  // The pressed card's holder moved out of the frame mid-swipe.
  const heardBefore = (await pagerOf("framePager")).heard.length;
  await page.evaluate(() => window.phoneSimEdges.setLifeMode("reparent-in-move"));
  await drag(page, card, -150, 0);
  pager = await pagerOf("framePager");
  check("pressed element moved out mid-swipe: the pager still hears the end and is idle", [pager.heard.slice(heardBefore).at(-1), pager.phase], ["mouse-end", "idle"]);
  await page.evaluate(() => window.phoneSimEdges.restoreLife());

  // The frame put back inside the teardown cancel its removal caused.
  before = (await life("lifeCalls")).length;
  await page.evaluate(() => window.phoneSimEdges.setLifeMode("reappend-in-teardown"));
  await drag(page, card, -150, 0, 8, () => page.evaluate(() => document.getElementById("life-phone").remove()));
  check("frame put back inside its teardown cancel: the swipe was cancelled", (await callsSince(before)).at(-1), "life:cancel:teardown");
  check("frame put back inside its teardown cancel: live, locked, not swiping", await page.evaluate(() => window.phoneSimEdges.lifeState()), { connected: true, swipeMark: true, overscroll: "x", swiping: false });
  before = (await life("lifeCalls")).length;
  await drag(page, center(await rectOf(page, "#life-card")), -150, 0);
  check("frame put back inside its teardown cancel: it swipes again", await callsSince(before), ["life:start", "life:end"]);
});

// 8d. The click guard's host settled from the release, and where a swipe's events go. A submit button in a form on a
// surface in an open root inside a closed one, dragged: a counted click on a sibling in either root made inside the
// sink's onEnd or a short drag's onCancel, or at the mouseup after a page listener stopped the release at the
// document, passes, and the button's own click is still swallowed (the form is not submitted). Released on the closed
// root's sibling, which stops the release, while a pen, a finger or a second mouse is let go on the surface: the
// click on the host is swallowed. A slotted pager whose pressed card is moved mid-swipe to another slot or out of
// every slot (then the host taken out with its swipe, or not) hears the end or the cancel and is idle. A pager in a
// shadow root under the surface hears the whole swipe.
await scene("release and reach", "/edges.html", async (page) => {
  await scrollTo(page, "#release-reach");
  const guardState = () =>
    page.evaluate(() => {
      const g = window.phoneSimEdges.guard;
      return { clicks: g.clicks.slice(), calls: g.calls.slice(), submits: g.submits() };
    });
  const resetGuard = () =>
    page.evaluate(() => {
      window.phoneSimEdges.guard.clicks.length = 0;
      window.phoneSimEdges.guard.calls.length = 0;
    });
  const plan = (p) => page.evaluate((x) => window.phoneSimEdges.guard.plan(x), p);
  const guardBox = (part) => page.evaluate((p) => window.phoneSimEdges.guard.box(p), part);

  const submit = await guardBox("submit");
  const from = { x: submit.x + submit.width - 30, y: submit.y + submit.height / 2 };
  for (const [when, how, dx, last] of [
    ["end", "inside onEnd", -150, "end"],
    ["cancel", "inside a short drag's onCancel", -16, "cancel:short-drag"],
    ["mouseup", "at the mouseup after the document stopped the release", -150, "end"],
  ]) {
    for (const on of ["outer", "inner"]) {
      await resetGuard();
      const sent = (await guardState()).submits;
      await plan({ click: { on, when }, ...(when === "mouseup" ? { stopAt: "document" } : {}) });
      await drag(page, from, dx, 0);
      const s = await guardState();
      const label = `submit button dragged, a counted click on the ${on} sibling ${how}`;
      check(`${label}: the swipe's last call`, s.calls.at(-1), last);
      check(`${label}: it passes, the button's own click is swallowed, the form not submitted`, [s.clicks, s.submits - sent], [[`${on}-sibling:1:script`, "host:1:script"], 0]);
    }
  }

  const outerSibling = center(await guardBox("outer-sibling"));
  for (const second of ["pen", "touch", "mouse"]) {
    await resetGuard();
    await plan({ stopAt: "outer-sibling", second });
    await drag(page, from, outerSibling.x - from.x, 0);
    const s = await guardState();
    const label = `released on the closed root's sibling, which stops the release, a ${second === "mouse" ? "second mouse" : second} let go on the surface meanwhile`;
    check(`${label}: the swipe ended`, s.calls.at(-1), "end");
    check(`${label}: the click on the host is swallowed`, s.clicks, []);
  }

  await resetGuard();
  const sent = (await guardState()).submits;
  await page.mouse.click(submit.x + 20, submit.y + submit.height / 2);
  const plain = await guardState();
  check("then a plain click on the submit button submits", [plain.clicks, plain.submits - sent], [["submit:1", "host:1"], 1]);

  // A counted click made by script while the swipe ends never takes the place of the swipe's own click from the mouse,
  // whichever binding makes it and wherever the pointer is captured; and the host that click lands on is told from
  // the page's hit test, also when the outer host draws no box of its own or what it holds overflows its box.
  const layoutGuard = async (kind) => {
    await page.evaluate((k) => window.phoneSimEdges.guard.layout(k), kind);
    await scrollTo(page, "#release-reach");
  };
  /** A swipe from `start` 40 px to the left, then on to `to`, released there. */
  const dragTo = (start, to) =>
    drag(page, start, -40, 0, 4, async () => {
      for (let i = 1; i <= 8; i++) await page.mouse.move(start.x - 40 + ((to.x - start.x + 40) * i) / 8, start.y + ((to.y - start.y) * i) / 8);
    });
  const fromIn = (r) => ({ x: r.x + r.width - 30, y: r.y + r.height / 2 });
  const inside = (r, p) => p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height;
  const passesAndSwallows = (label, s, sent) =>
    check(`${label}: the script's click passes, the swipe's own click is swallowed, the form not submitted`, [s.clicks, s.submits - sent], [["inner-sibling:1:script", "host:1:script"], 0]);

  for (const [extra, how] of [
    [{ click: { on: "inner", when: "end" } }, "inside onEnd"],
    [{ click: { on: "inner", when: "end" }, capture: true }, "inside onEnd, the button capturing the pointer at its press"],
    [{ click: { on: "inner", when: "second-end" }, secondBinding: "surface" }, "inside the onEnd of a second binding on the surface"],
    [{ click: { on: "inner", when: "second-end" }, secondBinding: "form" }, "inside the onEnd of a second binding on the form under the surface"],
    [{ click: { on: "inner", when: "second-end" }, secondBinding: "form", capture: true }, "inside the onEnd of a second binding on the form, the button capturing the pointer"],
  ]) {
    await resetGuard();
    const sent = (await guardState()).submits;
    const start = fromIn(await guardBox("submit"));
    await plan(extra);
    await dragTo(start, center(await guardBox("outer-sibling")));
    const s = await guardState();
    const label = `submit button dragged onto the closed root's sibling, a counted click on the inner sibling made by script ${how}`;
    check(`${label}: the swipe ended`, s.calls.includes("end"), true);
    passesAndSwallows(label, s, sent);
  }

  for (const [kind, what] of [
    ["contents", "an outer host drawn as display: contents"],
    ["overflow", "an outer host whose content overflows its box"],
  ]) {
    await layoutGuard(kind);
    const host = await guardBox("host");
    const submitBox = await guardBox("submit");
    const start = fromIn(submitBox);
    const end = { x: start.x - 150, y: start.y };
    const sibling = center(await guardBox("outer-sibling"));
    if (kind === "contents") check(`${what}: it has no box`, [host.width, host.height], [0, 0]);
    else check(`${what}: the release on the submit button and on the sibling are outside its box`, [inside(host, end), inside(host, sibling)], [false, false]);

    for (const [stopAt, stopWhere] of [
      ["inner-host", "the inner host, capturing,"],
      ["document", "the document, capturing,"],
    ]) {
      for (const round of [1, 2]) {
        await resetGuard();
        const sent = (await guardState()).submits;
        await plan({ click: { on: "inner", when: "mouseup" }, stopAt });
        await drag(page, start, end.x - start.x, 0);
        const s = await guardState();
        const label = `${what}: submit button dragged and released on it, ${stopWhere} stopping the release, a counted click on the inner sibling made by script at the mouseup (round ${round})`;
        check(`${label}: the swipe ended`, s.calls.at(-1), "end");
        passesAndSwallows(label, s, sent);
      }
    }

    await resetGuard();
    await plan({ stopAt: "document" });
    await dragTo(start, sibling);
    const s = await guardState();
    const label = `${what}: submit button dragged onto the closed root's sibling, the document stopping the release`;
    check(`${label}: the swipe ended`, s.calls.at(-1), "end");
    check(`${label}: the click on the host is swallowed`, s.clicks, []);
  }
  await layoutGuard("default");

  // A slotted pager whose pressed card moves mid-swipe.
  const movedOf = () => page.evaluate(() => ({ heard: window.phoneSimEdges.moved.heard.slice(), phase: window.phoneSimEdges.moved.phase() }));
  await scrollTo(page, "#moved-pager-stage");
  const card = center(await rectOf(page, "#moved-card"));
  for (const [mode, how] of [
    ["to-other-slot", "to another slot beside the surface"],
    ["out-of-slots", "out of every slot under the same host"],
    ["to-other-slot-then-remove", "to another slot, then the host taken out with its swipe"],
    ["out-of-slots-then-remove", "out of every slot, then the host taken out with its swipe"],
  ]) {
    const before = (await movedOf()).heard.length;
    await page.evaluate((m) => window.phoneSimEdges.moved.setMode(m), mode);
    let tracking = null;
    await drag(page, card, -150, 0, 8, async () => (tracking = (await movedOf()).phase));
    const m = await movedOf();
    const removed = mode.endsWith("then-remove");
    // Before the release: still tracking, or (the host taken out) already let go of.
    check(`slotted pager, its pressed card moved ${how}: the pager hears the ${removed ? "cancel" : "end"} and is idle`, [removed || tracking, m.heard.slice(before).at(-1), m.phase], [removed || "tracking", removed ? "cancel" : "mouse-end", "idle"]);
    await page.evaluate(() => window.phoneSimEdges.moved.restore());
  }
  const before = (await movedOf()).heard.length;
  await drag(page, center(await rectOf(page, "#moved-card")), -150, 0);
  const again = await movedOf();
  check("slotted pager put back together: it swipes again and ends idle", [again.heard.slice(before).at(0), again.heard.at(-1), again.phase], ["mouse-start", "mouse-end", "idle"]);

  // A pager in a shadow root under the surface.
  const nestedOf = () => page.evaluate(() => ({ heard: window.phoneSimEdges.nested.heard.slice(), phase: window.phoneSimEdges.nested.phase(), targets: window.phoneSimEdges.nested.targets.slice() }));
  await scrollTo(page, "#nested-pager-surface");
  let tracking = null;
  await drag(page, center(await rectOf(page, "#nested-pager-host")), -150, 0, 8, async () => (tracking = (await nestedOf()).phase));
  const n = await nestedOf();
  check("pager in a shadow root under the surface: it hears the start, the moves and the end", [n.heard[0], n.heard.includes("mouse-move"), n.heard.at(-1)], ["mouse-start", true, "mouse-end"]);
  check("pager in a shadow root under the surface: it tracks the drag and ends idle", [tracking, n.phase], ["tracking", "idle"]);
  check("pager in a shadow root under the surface: the sink's target is the pressed card", n.targets, ["life-card"]);
});

// 8e. The click guard against the sink and the page. A submit button in a form on a surface in an open root inside a
// closed one, the closed root's sibling stacked under the inner host. A sink that throws in onEnd or a short drag's
// onCancel: the error goes on, and the button's click is still swallowed. Dragged onto the sibling, the document
// stopping the release, the inner host moved over it inside onEnd: the click on the outer host is still swallowed. A
// second binding that keeps the page busy past the swallow window inside its onEnd or a short drag's onCancel, makes a
// counted click on the sibling by script and detaches: that click passes, and the button's click is still swallowed.
// The outer or the inner host holding the pointer by capture: the click on it is swallowed.
await scene("click guard against the sink and the page", "/edges.html", async (page, errors) => {
  await scrollTo(page, "#stack-stage");
  const state = () =>
    page.evaluate(() => {
      const s = window.phoneSimEdges.stack;
      return { clicks: s.clicks.slice(), calls: s.calls.slice(), hits: s.hits.slice(), submits: s.submits() };
    });
  const reset = () =>
    page.evaluate(() => {
      window.phoneSimEdges.stack.clicks.length = 0;
      window.phoneSimEdges.stack.calls.length = 0;
    });
  const plan = (p) => page.evaluate((x) => window.phoneSimEdges.stack.plan(x), p);
  const stackBox = (part) => page.evaluate((p) => window.phoneSimEdges.stack.box(p), part);
  const thrown = await page.evaluate(() => window.phoneSimEdges.stack.error);
  const submit = await stackBox("submit");
  const from = { x: submit.x + submit.width - 30, y: submit.y + submit.height / 2 };
  const swallowed = (label, s, sent) => check(`${label}: no click gets through, the form not submitted`, [s.clicks, s.submits - sent], [[], 0]);

  for (const [throwIn, how, dx, last] of [
    ["end", "in onEnd", -100, "end"],
    ["cancel", "in a short drag's onCancel", -14, "cancel:short-drag"],
  ]) {
    await reset();
    const sent = (await state()).submits;
    await plan({ throwIn });
    await drag(page, from, dx, 0);
    const s = await state();
    const label = `the sink throwing ${how}`;
    check(`${label}: the swipe's last call`, s.calls.at(-1), last);
    check(`${label}: the error goes on to the page`, errors.splice(0).map((e) => e.includes(thrown)), [true]);
    swallowed(label, s, sent);
  }

  {
    await reset();
    const sent = (await state()).submits;
    const sibling = center(await stackBox("sibling"));
    await plan({ shiftInEnd: true, stopAtDocument: true });
    await drag(page, from, -40, 0, 4, async () => {
      for (let i = 1; i <= 8; i++) await page.mouse.move(from.x - 40 + ((sibling.x - from.x + 40) * i) / 8, from.y + ((sibling.y - from.y) * i) / 8);
    });
    const s = await state();
    const label = "dragged onto the stacked sibling, the document stopping the release, the inner host moved over it inside onEnd";
    check(`${label}: the swipe ended`, s.calls.at(-1), "end");
    check(`${label}: the page's hit test there found the sibling, then the inner host`, s.hits, ["sibling", "inner-host"]);
    swallowed(label, s, sent);
  }

  for (const on of ["form", "surface"]) {
    for (const [inWhat, how, dx] of [
      ["end", "its onEnd", -100],
      ["cancel", "its onCancel after a short drag", -14],
    ]) {
      await reset();
      const sent = (await state()).submits;
      await plan({ capture: "submit", second: { on, in: inWhat } });
      await drag(page, from, dx, 0);
      const s = await state();
      const label = `the button holding the pointer, a second binding on the ${on === "form" ? "form under the surface" : "surface itself"} busy past the swallow window in ${how}, then a counted click made by script on the sibling, then detaching`;
      check(`${label}: it heard the swipe end`, s.calls.includes(`second:${inWhat}`), true);
      check(`${label}: the script's click passes, the button's own click is swallowed, the form not submitted`, [s.clicks, s.submits - sent], [["sibling:1:script", "host:1:script"], 0]);
    }
  }

  for (const [capture, which] of [
    ["outer-host", "the outer host"],
    ["inner-host", "the inner host"],
  ]) {
    await reset();
    const sent = (await state()).submits;
    await plan({ capture });
    await drag(page, from, -100, 0);
    const s = await state();
    const label = `${which} holding the pointer by capture, released over the submit button`;
    check(`${label}: the swipe ended`, s.calls.at(-1), "end");
    swallowed(label, s, sent);
  }

  await reset();
  const sent = (await state()).submits;
  await page.mouse.click(submit.x + 20, submit.y + submit.height / 2);
  const plain = await state();
  check("then a plain click on the submit button submits", [plain.clicks, plain.submits - sent], [["submit:1", "host:1"], 1]);
});

// 8f. Concurrent bindings and script input during a real release: (1) a synchronous synthetic primary mouse
// pointerdown inside onEnd (100 px) or a short drag's onCancel (14 px), left open, still swallows the real release's
// click (0 submissions) while the open synthetic press's own click counts; (2) two bindings on the same surface with
// pointer capture, the first busy-waiting 130 ms and making a synthetic pointerup with the real pointer's id (then
// detaching or not): the second ends on the real pointerup, a counted composed script click on the surface at mouseup
// passes, and the real release's click is still swallowed (0 submissions); the first running a whole synthetic drag
// instead, then a script click on the submit button at mouseup: both clicks are swallowed (0 submissions); (3) nested
// shadow roots with two bindings (same-element on surface, and surface + form), dragged onto the outer sibling with
// pointerup stopped at document capture, the first translating the inner host down 90 px and detaching itself inside
// onEnd, still swallows the outer-host click (0 escaped clicks, 0 submissions).
await scene("concurrent bindings and script input during a real release", "/edges.html", async (page) => {
  await scrollTo(page, "#shared-stage");
  const state = () =>
    page.evaluate(() => {
      const s = window.phoneSimEdges.shared;
      return { clicks: s.clicks.slice(), calls: s.calls.slice(), hits: s.hits.slice(), submits: s.submits() };
    });
  const reset = () =>
    page.evaluate(() => {
      window.phoneSimEdges.shared.clicks.length = 0;
      window.phoneSimEdges.shared.calls.length = 0;
    });
  const plan = (p) => page.evaluate((x) => window.phoneSimEdges.shared.plan(x), p);
  const sharedBox = (part) => page.evaluate((p) => window.phoneSimEdges.shared.box(p), part);
  const submit = await sharedBox("submit");
  const from = { x: submit.x + submit.width - 30, y: submit.y + submit.height / 2 };

  for (const [inWhat, how, dx, last] of [
    ["end", "onEnd (100 px drag)", -100, "end"],
    ["cancel", "a short drag's onCancel (14 px)", -14, "cancel:short-drag"],
  ]) {
    await reset();
    const sent = (await state()).submits;
    await plan({ mode: "repress", in: inWhat });
    await drag(page, from, dx, 0);
    const s = await state();
    const label = `synthetic pointerdown left open inside ${how}`;
    check(`${label}: the swipe's last call`, s.calls.at(-1), last);
    check(`${label}: real release click swallowed, 0 submissions`, [s.clicks, s.submits - sent], [[], 0]);
    await page.evaluate(() => window.phoneSimEdges.shared.finishScriptClick());
    const after = await state();
    check(`${label}: subsequent synthetic press's own click still counts`, [after.clicks, after.submits - sent], [["submit:1:script", "host:1:script"], 1]);
    await page.evaluate(() => window.phoneSimEdges.shared.cleanup());
  }

  for (const [script, how, calls, clicks] of [
    ["late-release", "busy-wait 130 ms + synthetic pointerup + script click on the surface at mouseup", ["first:end:-100", "second:end:-100"], ["host:1:script"]],
    ["late-release-detach", "busy-wait 130 ms + synthetic pointerup + detaching + script click on the surface at mouseup", ["first:end:-100", "second:end:-100"], ["host:1:script"]],
    ["drag", "a whole synthetic drag + script click on the submit button at mouseup", ["first:end:-100", "first:start", "first:end:-60", "second:end:-100"], []],
  ]) {
    await reset();
    const sent = (await state()).submits;
    await plan({ mode: "mixed-claims", script });
    await drag(page, from, -100, 0);
    const s = await state();
    const label = `two bindings on the same surface with capture, the first in its onEnd: ${how}`;
    check(`${label}: both bindings end on the real pointerup`, s.calls, ["first:start", "second:start", ...calls]);
    check(`${label}: ${clicks.length > 0 ? "the script click passes, the real click is swallowed" : "script click and real click swallowed"}, 0 submissions`, [s.clicks, s.submits - sent], [clicks, 0]);
  }

  for (const [secondOn, where] of [
    ["surface", "same element (surface + surface)"],
    ["form", "nested (surface + form)"],
  ]) {
    await reset();
    const sent = (await state()).submits;
    const sibling = center(await sharedBox("sibling"));
    await plan({ mode: "relayout-detach", secondOn });
    await drag(page, from, -40, 0, 4, async () => {
      for (let i = 1; i <= 8; i++) await page.mouse.move(from.x - 40 + ((sibling.x - from.x + 40) * i) / 8, from.y + ((sibling.y - from.y) * i) / 8);
    });
    const s = await state();
    const label = `two bindings (${where}), dragged onto outer sibling, pointerup stopped at document, first shifts innerHost 90 px and detaches`;
    check(`${label}: both bindings ended`, [s.calls.includes("first:end"), s.calls.includes("second:end")], [true, true]);
    check(`${label}: hit test moved from sibling to inner-host`, s.hits, ["sibling", "inner-host"]);
    check(`${label}: surviving binding swallows outer-host click, 0 submissions`, [s.clicks, s.submits - sent], [[], 0]);
  }

  await reset();
  const sent = (await state()).submits;
  await page.mouse.click(submit.x + 20, submit.y + submit.height / 2);
  const plain = await state();
  check("then a plain click on the submit button submits", [plain.clicks, plain.submits - sent], [["submit:1", "host:1"], 1]);
});

// 8g. Script input against a real release, and forms that shadow their own members, each case one check. (1) Two
// bindings, on the same surface or surface + form, dragged 100 px and 14 px: the first makes a synthetic pointerdown
// inside its last call and detaches, before or after it; the second ends as usual (never "buttons-lost") and swallows
// the button's click. (2) Scene (3) of 8f made by script twice over, both drags ended by the same pointerup event: the
// click on the outer host is swallowed both times. (3) An onEnd that runs a whole synthetic drag, whose click comes
// 8 ms later, after the browser's own: both clicks are swallowed. (4) A form with hidden controls named like its own
// members (getRootNode, contains, parentElement and more), a binding on it and one on the surface around it: both end,
// no page error, no window listener or swiping mark is left, the submit button's click is swallowed, and a plain click
// after it submits.
await scene("script input against a real release, and forms that shadow their members", "/edges.html", async (page, errors) => {
  await scrollTo(page, "#shared-stage");
  const state = () =>
    page.evaluate(() => {
      const s = window.phoneSimEdges.shared;
      return { clicks: s.clicks.slice(), calls: s.calls.slice(), arrivals: s.arrivals.slice(), submits: s.submits() };
    });
  const plan = (p) =>
    page.evaluate((x) => {
      const s = window.phoneSimEdges.shared;
      s.clicks.length = 0;
      s.calls.length = 0;
      s.plan(x);
    }, p);
  const cleanup = () => page.evaluate(() => window.phoneSimEdges.shared.cleanup());
  const submit = await page.evaluate(() => window.phoneSimEdges.shared.box("submit"));
  const from = { x: submit.x + submit.width - 30, y: submit.y + submit.height / 2 };

  for (const [secondOn, where] of [
    ["surface", "surface + surface"],
    ["form", "surface + form"],
  ]) {
    for (const [inWhat, how, dx, last] of [
      ["end", "onEnd (100 px drag)", -100, "end"],
      ["cancel", "a short drag's onCancel (14 px)", -14, "cancel:short-drag"],
    ]) {
      for (const detachFirst of [false, true]) {
        const sent = (await state()).submits;
        await plan({ mode: "press-detach", in: inWhat, secondOn, detachFirst });
        await drag(page, from, dx, 0);
        const s = await state();
        check(
          `two bindings (${where}), the first making a synthetic pointerdown in ${how} and detaching ${detachFirst ? "before" : "after"} it: both end as usual, 0 clicks, 0 submissions`,
          [s.calls, s.clicks, s.submits - sent],
          [["first:start", "second:start", `first:${last}`, `second:${last}`], [], 0],
        );
        await cleanup();
      }
    }

    const rounds = await page.evaluate((on) => window.phoneSimEdges.shared.reuseRelease(on), secondOn);
    const round = { calls: ["first:end", "second:end"], hits: ["sibling", "inner-host"], clicks: [] };
    check(`two bindings (${where}), one synthetic pointerup ending two drags, the first binding laying the page out again and detaching in each: the outer host's click is swallowed both times`, rounds, [round, round]);
  }

  {
    const sent = (await state()).submits;
    await plan({ mode: "late-script-click" });
    await drag(page, from, -100, 0);
    const s = await state();
    check(
      "a synthetic drag inside onEnd, its click 8 ms later: the browser's click comes first, both are swallowed, 0 submissions",
      [s.arrivals, s.calls, s.clicks, s.submits - sent],
      [["browser", "script"], ["start", "end", "start", "end"], [], 0],
    );
    await cleanup();
  }

  await scrollTo(page, "#shadowed-stage");
  const button = await rectOf(page, "#shadowed-submit");
  const start = { x: button.x + button.width - 30, y: button.y + button.height / 2 };
  const shadowed = () =>
    page.evaluate(() => {
      const s = window.phoneSimEdges.shadowed;
      return { calls: s.calls.slice(), submits: s.submits(), listeners: window.phoneSimWindowListeners(), swiping: document.documentElement.hasAttribute("data-phone-sim-swiping") };
    });
  const members = ["getRootNode", "contains", "parentElement", "parentNode", "assignedSlot", "hasPointerCapture", "getBoundingClientRect", "querySelectorAll", "ownerDocument", "isConnected", "matches", "getAttribute"];
  // `parentElement` alone comes last: a walk up through it never ends, and takes the page with it.
  for (const names of [["getRootNode"], ["contains"], ["getBoundingClientRect"], ["matches"], ["getAttribute"], members, ["parentElement"]]) {
    const before = await shadowed();
    const thrown = errors.length;
    await page.evaluate((n) => window.phoneSimEdges.shadowed.shadow(n), names);
    await drag(page, start, -100, 0);
    const after = await shadowed();
    await page.mouse.click(button.x + 20, start.y);
    const plain = await shadowed();
    check(
      `a form with hidden controls named ${names.join(", ")}: both bindings end, no page error, nothing left behind, 0 submissions, then a plain click submits`,
      { calls: after.calls, errors: errors.slice(thrown), listeners: after.listeners, swiping: after.swiping, submits: [after.submits - before.submits, plain.submits - after.submits] },
      { calls: ["surface:start", "form:start", "surface:end", "form:end"], errors: [], listeners: before.listeners, swiping: false, submits: [0, 1] },
    );
    await page.evaluate(() => window.phoneSimEdges.shadowed.cleanup());
  }
});

// 8h. Pointer events made by script that share the real mouse's pointer id. (1) Two bindings, surface + surface or
// surface + form: inside its onEnd the first makes a pointermove without buttons, a pointercancel or a whole drag, and
// detaches; also dragged onto the outer sibling, the document stopping the release and the first binding moving the
// inner host over it before that. The second ends on the real pointerup, where it was let go, and swallows the
// browser's click. (2) The submit button holding the real pointer by capture, a whole synthetic drag onto the outer
// sibling inside onEnd, then a script click on the outer host at once or 8 ms later: both clicks are swallowed. (3)
// Synthetic events made while the real press is down, before it decides and mid-swipe, change nothing.
await scene("script pointer events sharing the real pointer's id", "/edges.html", async (page) => {
  await scrollTo(page, "#shared-stage");
  const state = () =>
    page.evaluate(() => {
      const s = window.phoneSimEdges.shared;
      return { clicks: s.clicks.slice(), calls: s.calls.slice(), submits: s.submits() };
    });
  const plan = (p) =>
    page.evaluate((x) => {
      const s = window.phoneSimEdges.shared;
      s.clicks.length = 0;
      s.calls.length = 0;
      s.plan(x);
    }, p);
  const cleanup = () => page.evaluate(() => window.phoneSimEdges.shared.cleanup());
  const submit = await page.evaluate(() => window.phoneSimEdges.shared.box("submit"));
  const sibling = center(await page.evaluate(() => window.phoneSimEdges.shared.box("sibling")));
  const from = { x: submit.x + submit.width - 30, y: submit.y + submit.height / 2 };

  for (const [secondOn, where] of [
    ["surface", "surface + surface"],
    ["form", "surface + form"],
  ]) {
    for (const [script, what] of [
      ["move", "a synthetic pointermove without buttons"],
      ["cancel", "a synthetic pointercancel"],
      ["drag", "a whole synthetic drag"],
    ]) {
      for (const relayout of [false, true]) {
        const sent = (await state()).submits;
        await plan({ mode: "shared-id", script, secondOn, relayout });
        if (relayout) {
          await drag(page, from, -40, 0, 4, async () => {
            for (let i = 1; i <= 8; i++) await page.mouse.move(from.x - 40 + ((sibling.x - from.x + 40) * i) / 8, from.y + ((sibling.y - from.y) * i) / 8);
          });
        } else await drag(page, from, -100, 0);
        const s = await state();
        const dx = relayout ? Math.round(sibling.x - from.x) : -100;
        check(
          `two bindings (${where}), the first making ${what} in onEnd and detaching${relayout ? ", released on the outer sibling, the release stopped and the page laid out again" : ""}: the second ends on the real pointerup, 0 clicks, 0 submissions`,
          [s.calls.filter((call) => call.startsWith("second:")), s.clicks, s.submits - sent],
          [["second:start", `second:end:${dx}`], [], 0],
        );
        await cleanup();
      }
    }
  }

  for (const late of [false, true]) {
    const sent = (await state()).submits;
    await plan({ mode: "captured-drag", late });
    await drag(page, from, -100, 0);
    const s = await state();
    const toSibling = Math.round(sibling.x - (submit.x + submit.width / 2));
    check(
      `the submit button holding the pointer, a synthetic drag onto the outer sibling in onEnd, its click on the outer host ${late ? "8 ms later" : "at once"}: both clicks swallowed, 0 submissions`,
      [s.calls, s.clicks, s.submits - sent],
      [["one:start", "one:end:-100", "one:start", `one:end:${toSibling}`], [], 0],
    );
    await cleanup();
  }

  {
    const sent = (await state()).submits;
    const interfere = () => page.evaluate(() => window.phoneSimEdges.shared.interfere());
    await plan({ mode: "one" });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await interfere();
    const undecided = (await state()).calls;
    for (let i = 1; i <= 4; i++) await page.mouse.move(from.x - 25 * i, from.y);
    await interfere();
    const swiping = (await state()).calls;
    await page.mouse.up();
    await page.waitForTimeout(320);
    const s = await state();
    check(
      "synthetic mousedown, pointermove, pointercancel and pointerup during a real press, undecided and mid-swipe: it swipes on, ends on the real pointerup, 0 clicks, 0 submissions",
      [undecided, swiping, s.calls, s.clicks, s.submits - sent],
      [[], ["one:start"], ["one:start", "one:end:-100"], [], 0],
    );
    await cleanup();
  }

  const ids = await page.evaluate(() => [...new Set(window.phoneSimEdges.shared.pointerIds)]);
  check("the real mouse's pointer id is the one the synthetic events carry", ids, [1]);
  const sent = (await state()).submits;
  await page.mouse.click(submit.x + 20, from.y);
  check("then a plain click on the submit button submits", (await state()).submits - sent, 1);
});

// 8i. A real drag in an open, a closed and nested shadow roots, whose onEnd runs a whole synthetic drag that arms a
// claim matching at the window (released on a sibling, so its click lands on the host; or made on a light-DOM wrapper
// with a binding of its own), then a script click on the submit button 8 ms later. The browser's click comes first and
// is swallowed in the shadow root, the script's at the window: 0 submissions from both.
await scene("the browser's click and a script drag's click in shadow roots", "/edges.html", async (page) => {
  await scrollTo(page, "#order-stage");
  const state = () =>
    page.evaluate(() => {
      const s = window.phoneSimEdges.order;
      return { calls: s.calls.slice(), arrivals: s.arrivals.slice(), clicks: s.clicks.slice(), submits: s.submits(), listeners: window.phoneSimWindowListeners() };
    });
  const idle = (await state()).listeners;
  for (const [kind, where] of [
    ["open", "an open shadow root"],
    ["closed", "a closed shadow root"],
    ["nested", "an open shadow root in a closed one"],
  ]) {
    const submit = await page.evaluate((k) => window.phoneSimEdges.order.box(k), kind);
    const from = { x: submit.x + submit.width - 30, y: submit.y + submit.height / 2 };
    for (const [via, how] of [
      ["sibling", "released on the sibling"],
      ["wrapper", "on the wrapper around the host"],
    ]) {
      const sent = (await state()).submits;
      await page.evaluate(([k, v]) => window.phoneSimEdges.order.plan(k, v), [kind, via]);
      await drag(page, from, -100, 0);
      const s = await state();
      check(
        `${where}, a synthetic drag ${how} in onEnd, its click 8 ms later: the browser's click comes first, both are swallowed, 0 submissions`,
        [s.calls, s.arrivals, s.clicks, s.submits - sent],
        [via === "wrapper" ? ["surface:end", "wrapper:end"] : ["surface:end"], ["browser", "script"], [], 0],
      );
      await page.evaluate(() => window.phoneSimEdges.order.cleanup());
      await page.mouse.click(submit.x + 20, from.y);
      const plain = await state();
      check(`${where}, a synthetic drag ${how}: nothing left behind, a plain click submits`, [plain.listeners, plain.submits - s.submits], [idle, 1]);
    }
  }
});

// 8j. A form with hidden controls named like the members a binding attaches and detaches with (addEventListener,
// setAttribute, removeEventListener, removeAttribute), a binding on it and one on the surface around it: both attach,
// swipe and end, the submit button's click is swallowed, and both detach, leaving no mark, listener or page error.
await scene("forms that shadow the members a binding attaches with", "/edges.html", async (page, errors) => {
  await scrollTo(page, "#shadowed-stage");
  const button = await rectOf(page, "#shadowed-submit");
  const start = { x: button.x + button.width - 30, y: button.y + button.height / 2 };
  const state = () =>
    page.evaluate(() => {
      const s = window.phoneSimEdges.shadowed;
      return { calls: s.calls.slice(), submits: s.submits(), marked: s.marked(), listeners: window.phoneSimWindowListeners() };
    });
  /** Runs `run` in the page; the error it throws there, if any. */
  const attempt = (run, arg) => page.evaluate(run, arg).then(() => null, (error) => String(error).split("\n")[0]);
  const members = ["addEventListener", "setAttribute", "removeEventListener", "removeAttribute"];
  for (const names of [...members.map((name) => [name]), members]) {
    const before = await state();
    const attached = await attempt((n) => window.phoneSimEdges.shadowed.shadow(n), names);
    const on = await state();
    await drag(page, start, -100, 0);
    const after = await state();
    const detached = await attempt(() => window.phoneSimEdges.shadowed.cleanup());
    await drag(page, start, -100, 0);
    const off = await state();
    const calls = ["surface:start", "form:start", "surface:end", "form:end"];
    check(
      `a form with hidden controls named ${names.join(", ")}: both bindings attach, end and detach, no error, 0 submissions, nothing left behind`,
      { thrown: [attached, detached], errors: errors.splice(0), marked: [before.marked, on.marked, off.marked], calls: [after.calls, off.calls], submits: after.submits - before.submits, listeners: off.listeners },
      { thrown: [null, null], errors: [], marked: [false, true, false], calls: [calls, calls], submits: 0, listeners: before.listeners },
    );
  }
});

// 8k. (1) A release that cannot be read for one of two bindings, in a closed shadow root: the root's second hit test
// throws, once, and the first binding moves the sibling over the release in its onEnd, the document stopping the
// release. It is not read again after that: a counted click on the outer host passes and the submit button's is
// swallowed; the same release event ending a second drag is read afresh for both bindings. (2) A focused form with a
// hidden control named nodeType, dragged by its submit button 100 px and 14 px with the real mouse: the press takes the
// focus from the form, whose blur is not the window's, so both bindings end as usual and the click is swallowed.
await scene("a release that cannot be read once, and a focused form that shadows nodeType", "/edges.html", async (page) => {
  await scrollTo(page, "#unread-stage");
  const rounds = await page.evaluate(() => window.phoneSimEdges.unread.release());
  const round = { calls: ["surface:end", "form:end"], under: ["submit", "sibling"], clicks: ["host"], submits: 0 };
  check(
    "two bindings (surface + form) in a closed root, the second's hit test throwing once, the first moving the sibling over the release: read once per binding and drag, the outer host's click passes, the submit button's is swallowed, 0 submissions",
    rounds,
    [2, 4].map((hitTests) => ({ calls: round.calls, under: round.under, hitTests, clicks: round.clicks, submits: round.submits })),
  );

  await scrollTo(page, "#shadowed-stage");
  const button = await rectOf(page, "#shadowed-submit");
  const start = { x: button.x + button.width - 30, y: button.y + button.height / 2 };
  const state = () =>
    page.evaluate(() => {
      const s = window.phoneSimEdges.shadowed;
      return { calls: s.calls.slice(), submits: s.submits(), blurs: s.blurs(), listeners: window.phoneSimWindowListeners() };
    });
  for (const [how, dx, last] of [
    ["100 px", -100, "end"],
    ["14 px", -14, "cancel:short-drag"],
  ]) {
    const before = await state();
    await page.evaluate(() => window.phoneSimEdges.shadowed.shadow(["nodeType"]));
    const focused = await page.evaluate(() => window.phoneSimEdges.shadowed.focus());
    await drag(page, start, dx, 0);
    const after = await state();
    await page.mouse.click(button.x + 20, start.y);
    const plain = await state();
    check(
      `a focused form with a hidden control named nodeType, dragged ${how} by its submit button: the form's blur ends nothing, both bindings end as usual, 0 submissions, then a plain click submits`,
      { focused, blurs: after.blurs - before.blurs, calls: after.calls, submits: [after.submits - before.submits, plain.submits - after.submits], listeners: after.listeners },
      { focused: true, blurs: 1, calls: ["surface:start", "form:start", `surface:${last}`, `form:${last}`], submits: [0, 1], listeners: before.listeners },
    );
    await page.evaluate(() => window.phoneSimEdges.shadowed.cleanup());
  }
});

// 9. Scrollbar gutters on both edges (`scrollbar-gutter: stable both-edges`), with borders, under transform: scale.
await scene("scrollbar gutters on both edges, scaled", "/edges.html", async (page) => {
  await scrollTo(page, "#gutter-stage");
  const g = await page.evaluate(() => {
    const el = document.getElementById("gutter-list");
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height, clientLeft: el.clientLeft, clientWidth: el.clientWidth, offsetWidth: el.offsetWidth };
  });
  const s = g.width / g.offsetWidth;
  near("drawn at scale 0.8", s, 0.8, 0.001);
  const leftGutter = g.clientLeft - 4;
  const rightGutter = g.offsetWidth - 4 - g.clientLeft - g.clientWidth;
  check("gutters reserved on both edges", [leftGutter >= 8, rightGutter >= 8], [true, true]);
  const y = g.top + g.height / 2;
  const at = (layoutX) => ({ x: g.left + layoutX * s, y });
  const presses = [
    ["left gutter", at(4 + leftGutter / 2), 100, false],
    ["right scrollbar", at(g.clientLeft + g.clientWidth + rightGutter / 2), -100, false],
    ["content", at(g.clientLeft + g.clientWidth / 2), -100, true],
    ["content by the left gutter", at(g.clientLeft + 3), 100, true],
  ];
  for (const [name, point, dx, swipes] of presses) {
    const before = (await edges(page, "gutterCalls")).length;
    await drag(page, point, dx, 0);
    const calls = (await edges(page, "gutterCalls")).slice(before);
    check(`${name}: ${swipes ? "swipes" : "stays native"}`, swipes ? calls.at(-1) : calls.length, swipes ? "end" : 0);
  }
});

await browser.close();
await own?.server.close();
console.log(`phone-sim spec: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);

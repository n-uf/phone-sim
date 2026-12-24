#!/usr/bin/env node
// Browser spec of @n-uf/phone-sim/controls, with a real mouse and keyboard on playground/controls.html.
//
//   node scripts/controls-spec.mjs [--url http://localhost:5173] [--engine chromium|firefox|webkit] [--only name,name] [--faults]
//
// Without --url it starts the playground's Vite dev server on a free port and stops it at the end. PW names another
// Playwright package folder. What it checks: each host has its size before any script; no hit box moves or changes size
// when anything is hovered, pressed, dragged or switched; one tab stop for each piece, and every piece by keys; drags
// that keep what they hold under the pointer; marks that hold for a moment and tick, with a stand-in for
// `navigator.vibrate`; words that lie on the ring's band; the light frame without the 3D body; what waits keeps the
// focus; font sizes; right to left; touch scrolls the page past the ring; nothing runs at rest and nothing listens on the window;
// forced colours and reduced motion; destroy, twice.
//
// `--faults` breaks the library in one place at a time, as the browser loads it, and expects the check that is there for
// it to fail.
import { createRequire } from "node:module";
import { findChromium, startOptions, startPlayground } from "./playground-server.mjs";

const flag = (name, other) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : other);
const engine = flag("--engine", "chromium");
const playwright = createRequire(import.meta.url)(process.env.PW ?? "playwright-core");
const gpu = process.platform === "darwin" ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
const server = await startPlayground(flag("--url", null));
const browser = await playwright[engine].launch(startOptions(engine, { args: gpu, executablePath: findChromium() }));
{ // without WebGL2 there is no 3D phone to control
  const page = await browser.newPage();
  const draws = await page.evaluate(() => document.createElement("canvas").getContext("webgl2") !== null);
  await page.close();
  if (!draws) {
    console.log("FAIL  this browser was refused WebGL2, so nothing is checked: run it again");
    await browser.close();
    process.exit(1);
  }
}

/** A runner without a graphics card draws the phone in software: a quarter of the pixels, and more patience. */
const SLOW = process.platform !== "darwin";
const fresh = async ({ width = 1440, height = 900, ...context } = {}) => (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: SLOW ? 0.5 : 1, ...context })).newPage();

let results = [];
/** While a fault is in: what the browser loads is changed on its way. */
let fault = null;
/** The section that runs, and the pages that are being closed. */
let section = "";
const closing = new WeakSet();
/** Ends a section: the fault that is in was noticed. */
class Caught extends Error {}
const RESTS = "comes to rest";
const ok = (name, pass, got = "") => {
  results.push([name, Boolean(pass)]);
  // A phone that is only slow is no fault noticed.
  if (fault !== null && !pass && name !== RESTS) throw new Caught(name);
  if (fault === null && (!pass || process.env.VERBOSE)) console.log(`${pass ? "ok  " : "FAIL"}  ${name}  ${typeof got === "string" ? got : JSON.stringify(got)}`);
};
const near = (a, b, by) => Math.abs(a - b) <= by;

/** Counts what a page schedules, and who listens on the window or the document. */
const spy = () => {
  window.spy = { frames: 0, timers: 0, global: [] };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (run) => ((window.spy.frames += 1), raf(run));
  for (const name of ["setTimeout", "setInterval"]) {
    const own = window[name].bind(window);
    window[name] = (...args) => ((window.spy.timers += 1), own(...args));
  }
  for (const on of [window, document]) {
    const add = on.addEventListener.bind(on);
    on.addEventListener = (type, ...rest) => {
      if (/\/dist\/controls/.test(new Error().stack)) window.spy.global.push(type);
      add(type, ...rest);
    };
  }
};
/** What the checks read, in the page. */
const tools = () => {
  const HOSTS = "[data-phone-sim-control]";
  window.look = {
    slider: (id) => (id === "ring" ? document.querySelector("[data-phone-sim-part=near]") : document.querySelector(`#${id} [role=slider]`)),
    radio: (id, i) => document.querySelectorAll(`#${id} [role=radio]`)[i],
    middle: (el) => {
      const box = el.getBoundingClientRect();
      return [box.x + box.width / 2, box.y + box.height / 2];
    },
    /** Every hit box but the ring's words, which turn with it. */
    boxes: () =>
      Object.fromEntries(
        [...document.querySelectorAll(`${HOSTS}, ${HOSTS} :is([role=slider], [role=radio])`)].filter((el) => !el.matches("[data-phone-sim-control=ring]")).map((el, i) => {
          const box = el.getBoundingClientRect();
          return [`${el.closest(HOSTS).id || "ring"} ${el.getAttribute("role") ?? "host"} ${i}`, [box.x, box.y, box.width, box.height]];
        }),
      ),
    says: (el) => Object.fromEntries(["valuenow", "valuetext", "checked", "disabled"].map((name) => [name, el.getAttribute(`aria-${name}`)])),
  };
};
/** Puts the fault into what `page` is going to load. */
const breakIt = (page) =>
  page.route(new RegExp(`dist/${fault.file}`), async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    const broken = body.split(fault.from).join(fault.to);
    fault.in ||= broken !== body;
    await route.fulfill({ response, body: broken });
  });
const open = async (query = "", context = {}) => {
  const page = await fresh(context);
  if (fault === null) {
    page.on("pageerror", (error) => ok(`no page error (${query})`, false, String(error.stack)));
    const [where, opened] = [section, performance.now()];
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const says = `${message.text()} (${where}, ${Math.round(performance.now() - opened)} ms after it was opened${closing.has(page) ? ", while it is closed" : ""})`;
      // A page that goes takes its drawing context with it, and WebKit may say so.
      if (closing.has(page) && /context lost/i.test(says)) console.log(`      ${says}`);
      else ok(`no console error (${query})`, false, says);
    });
  }
  if (fault !== null) await breakIt(page);
  await page.addInitScript(spy);
  await page.addInitScript(tools);
  await page.goto(`${server.url}/controls.html?${query}`);
  if (context.javaScriptEnabled !== false) {
    await page.waitForFunction(() => window.controls !== undefined);
    await settle(page);
  }
  return page;
};
/** Waits until the phone rests and the light has settled. */
const settle = async (page) => {
  // By pictures, not by time: five in a row in which nothing moves. The first ones after a call may still say so.
  const rests = await page.evaluate((limit) => new Promise((tell) => {
    const until = performance.now() + limit;
    let still = 0;
    const look = () => {
      still = !window.controls.phone.state.moving && document.getAnimations().every((one) => one.playState !== "running") ? still + 1 : 0;
      if (still >= 5 || performance.now() > until) tell(still >= 5);
      else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }), SLOW && fault === null ? 90_000 : 20_000);
  if (!rests) ok(RESTS, false);
};
/** Waits until the page has drawn what it was told. */
const pictures = (page, count = 3) => page.evaluate((n) => new Promise((tell) => {
  const next = (left) => (left === 0 ? tell() : requestAnimationFrame(() => next(left - 1)));
  next(n);
}), count);
const done = (page) => {
  closing.add(page);
  return page.context().close();
};
const state = (page) => page.evaluate(() => {
  const { yaw, pitch, weight, ring } = window.controls.phone.state;
  return { yaw, pitch, weight, ring: ring !== null, fold: window.controls.frame.fold, orientation: window.controls.frame.orientation };
});
const says = (page, id, i) => page.evaluate(([one, n]) => window.look.says(n === undefined ? window.look.slider(one) : window.look.radio(one, n)), [id, i]);
const middle = (page, id, i) => page.evaluate(([one, n]) => window.look.middle(n === undefined ? window.look.slider(one) : window.look.radio(one, n)), [id, i]);
const boxes = (page) => page.evaluate(() => window.look.boxes());
const ringed = (name) => name.startsWith("ring ");
/** What moved or changed size by more than half a px. */
const moved = (before, after) => {
  const names = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...names].flatMap((name) => {
    const by = before[name] && after[name] ? Math.max(...before[name].map((v, i) => Math.abs(v - after[name][i]))) : Infinity;
    return by > 0.5 ? [`${name}: ${by.toFixed(2)}`] : [];
  });
};
const drag = async (page, path, { steps = 6, hold = 0, release = true } = {}) => {
  await page.mouse.move(...path[0]);
  await page.mouse.down();
  for (const point of path.slice(1)) await page.mouse.move(...point, { steps });
  await page.waitForTimeout(hold);
  if (release) await page.mouse.up();
};
/**
 * A quick push: its events are sent without waiting for the page to have handled each, as a hand doesn't either; `every`
 * ms apart. In Chromium the test tool runs a script in the page before each move, and a release would overtake them: there
 * the browser is told itself. Safari makes one move of all that wait, and with all of them in the press's own millisecond
 * the throw would have taken no time and have no speed. So elsewhere the first move is heard before the rest set out,
 * and the release leaves with the last of them: a slow machine makes the throw longer, never a hand that rested.
 */
const fling = async (page, [x0, y], [x1], { steps = 5, every = 0 } = {}) => {
  await page.mouse.move(x0, y);
  const places = Array.from({ length: steps }, (_, i) => x0 + ((x1 - x0) * (i + 1)) / steps);
  const cdp = engine === "chromium" ? await page.context().newCDPSession(page) : null;
  const send = (type, x) => cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
  const sent = [cdp ? send("mousePressed", x0) : page.mouse.down()];
  for (const [i, x] of places.entries()) {
    const second = !cdp && every === 0 && i === 1;
    if (second) await Promise.all(sent);
    if (second || every > 0) await new Promise((next) => setTimeout(next, every || 40));
    sent.push(cdp ? send("mouseMoved", x) : page.mouse.move(x, y));
  }
  sent.push(cdp ? send("mouseReleased", x1) : page.mouse.up());
  await Promise.all(sent);
  await cdp?.detach();
};

const DUO = "preset=iphone-duo";
const sections = {
  async size() {
    for (const query of ["", DUO, "dir=rtl"]) {
      // The page's markup and stylesheets alone; a dev server brings the latter by script, so they are written in here.
      const page = await open(query);
      const css = await page.evaluate(() => [...document.styleSheets].map((sheet) => [...sheet.cssRules].map((rule) => rule.cssText).join("\n")).join("\n"));
      const markup = await (await page.request.get(`${server.url}/controls.html`)).text();
      const bare = await fresh({ javaScriptEnabled: false });
      await bare.setContent(markup.replace(/<script[^>]*>\s*<\/script>/g, "").replace("<html", `<html data-ground="dark" dir="${query === "dir=rtl" ? "rtl" : "ltr"}"`).replace("</head>", () => `<style>${css}</style></head>`));
      for (const id of ["postures", "fold", "tilt", "depth", "view"]) {
        const { x, y, width, height } = await bare.locator(`#${id}`).boundingBox();
        const own = await page.locator(`#${id}`).boundingBox();
        ok(`${query || "slab"}: #${id} has its size and place before any script`, [x - own.x, y - own.y, width - own.width, height - own.height].every((by) => Math.abs(by) <= 0.5) && width > 40 && height > 40, { bare: [x, y, width, height], own });
      }
      await done(bare);
      await done(page);
    }
  },

  async boxes() {
    for (const query of ["", DUO, "size=12&ground=light"]) {
      const page = await open(query);
      const before = await boxes(page);
      const same = async (what) => {
        const list = moved(before, await boxes(page));
        ok(`${query || "slab"}: no hit box moves: ${what}`, list.length === 0, list);
      };
      for (const id of ["tilt", "fold", "ring"]) {
        const [x, y] = await middle(page, id);
        await page.mouse.move(x, y);
        await page.waitForTimeout(60);
        await same(`${id} hovered`);
        await page.mouse.down();
        await same(`${id} pressed`);
        await page.mouse.move(x + 30, y - 30, { steps: 5 });
        if (id !== "fold") await same(`${id} dragged`); // a fold gives the phone, and its ring, another size
        await page.mouse.move(x, y, { steps: 5 });
        await page.waitForTimeout(100);
        await page.mouse.up();
        if (id !== "fold" || query !== DUO) await same(`${id} let go`);
        else await page.evaluate(() => window.controls.hold("open"));
        await settle(page);
      }
      for (const [id, count] of [["postures", query === DUO ? 7 : 4], ["depth", 2], ["view", 2]]) {
        for (let i = 0; i < count; i += 1) {
          await page.mouse.move(...(await middle(page, id, i)));
          await page.mouse.down();
          // The ring moves with the phone's own shape, and that is another posture's; what is pressed stays.
          const list = moved(before, await boxes(page)).filter((name) => !ringed(name));
          ok(`${query || "slab"}: no hit box moves: ${id} ${i} pressed`, list.length === 0, list);
          await page.mouse.up();
          await page.waitForTimeout(80);
          const later = moved(before, await boxes(page)).filter((name) => !ringed(name));
          ok(`${query || "slab"}: no hit box moves: ${id} ${i} picked`, later.length === 0, later);
        }
      }
      await done(page);
    }
  },

  async keys() {
    const page = await open();
    // One tab stop for each piece, in the page's order.
    const stops = [];
    await page.evaluate(() => document.getElementById("count").focus());
    for (let i = 0; i < 9; i += 1) {
      await page.keyboard.press(engine === "webkit" ? "Alt+Tab" : "Tab");
      stops.push(await page.evaluate(() => {
        const at = document.activeElement;
        const host = at?.closest("[data-phone-sim-control]");
        return host ? host.id || "ring" : at?.getAttribute("data-phone-sim-3d") ?? (at?.dataset?.preset ? "phones" : "other");
      }));
    }
    const pieces = stops.filter((stop) => ["ring", "postures", "fold", "tilt", "depth", "view"].includes(stop));
    ok("one tab stop for each piece", pieces.join() === "ring,postures,fold,tilt,depth,view", stops);

    // From the page on the glass to the phone, to its ring, to what follows, and back, whichever of the two was made last.
    const tab = engine === "webkit" ? "Alt+Tab" : "Tab";
    const round = async () => {
      const seen = [];
      const look = async () => seen.push(await page.evaluate(() => {
        const at = document.activeElement;
        const host = at.closest("[data-phone-sim-control]");
        return host ? host.id || "ring" : at.getAttribute("data-phone-sim-3d") ?? (at.id || at.localName);
      }));
      await page.evaluate(() => document.getElementById("count").focus());
      await look();
      for (const key of [tab, tab, tab, `Shift+${tab}`, `Shift+${tab}`, `Shift+${tab}`]) {
        await page.keyboard.press(key);
        await look();
      }
      return seen.join();
    };
    const both = "count,grip,ring,postures,ring,grip,count";
    const bodyLast = await round();
    ok("Tab: phone, then ring, and back, with the body made last", bodyLast === both, bodyLast);
    await page.evaluate(() => {
      const { pieces, kit, frame, phone } = window.controls;
      pieces.ring.destroy();
      pieces.ring = kit.ringGrip(frame, phone, { label: "Turn the phone", words: { front: "Front", side: "Side", back: "Back" } });
    });
    await settle(page);
    const ringLast = await round();
    ok("Tab: and with the ring made last", ringLast === both, ringLast);
    // A new body while the ring has the focus.
    await page.evaluate(() => window.look.slider("ring").focus());
    const kept = await page.evaluate(() => {
      window.controls.weigh("light");
      window.controls.weigh("3d");
      window.controls.hold("angle"); // the light one faces front, where the phone is no tab stop
      return document.activeElement === window.look.slider("ring");
    });
    await settle(page);
    const again = await round();
    ok("Tab: and with a new body, which leaves the ring its focus", kept && again === both, [kept, again]);

    const focus = (id, i) => page.evaluate(([one, n]) => (n === undefined ? window.look.slider(one) : window.look.radio(one, n)).focus(), [id, i]);
    const press = async (...keys) => {
      for (const key of keys) await page.keyboard.press(key);
      await settle(page);
    };
    await focus("tilt");
    await press("ArrowUp");
    const first = await state(page);
    await press("ArrowUp", "ArrowUp", "ArrowUp");
    const quick = await state(page);
    ok("tilt: arrows go to round degrees, and quick ones add up", near(first.pitch, 10, 0.1) && near(quick.pitch, 25, 0.1), [first, quick]);
    await press("End");
    const end = await state(page);
    await press("Home");
    ok("tilt: Home and End", near(end.pitch, 45, 0.1) && near((await state(page)).pitch, -45, 0.1) && (await says(page, "tilt")).valuenow === "-45", end);

    await focus("ring");
    await press("ArrowRight");
    ok("ring: arrows turn the phone", near((await state(page)).yaw, -30, 0.1), await state(page));
    await press("End");
    const back = await says(page, "ring");
    await press("Home");
    ok("ring: Home is the front, End the back", back.valuetext === "Back" && (await says(page, "ring")).valuetext === "Front", back);

    // What something else has brought back goes one step from where it is.
    for (const [id, axis, step] of [["ring", "yaw", 15], ["tilt", "pitch", 5]]) {
      const back = async () => {
        await page.evaluate(() => window.controls.phone.set({ pose: { yaw: 0, pitch: 0 } }));
        await settle(page);
      };
      await back();
      await focus(id);
      await press("ArrowRight");
      await back();
      await press("ArrowRight");
      ok(`${id}: one step after a posture has brought it back`, near((await state(page))[axis], step, 0.1), await state(page));
    }

    await focus("postures", 1);
    await press("ArrowDown");
    ok("postures: an arrow holds the phone the next way", (await state(page)).orientation === "landscape" && (await says(page, "postures", 2)).checked === "true", await state(page));
    await press("ArrowDown", "ArrowDown");
    ok("postures: and goes round", (await says(page, "postures", 0)).checked === "true");
    await focus("depth", 1);
    await press("ArrowLeft");
    ok("switch: an arrow switches", (await state(page)).weight === "light" && (await says(page, "depth", 0)).checked === "true");
    await done(page);

    const duo = await open(DUO);
    await duo.evaluate(() => window.look.slider("fold").focus());
    for (const key of ["ArrowDown", "ArrowDown", "ArrowDown"]) await duo.keyboard.press(key);
    await settle(duo);
    ok("fold: arrows fold the phone and the picker follows", (await state(duo)).fold === 150 && (await says(duo, "postures", 3)).checked === "true", await state(duo));
    await duo.keyboard.press("Home");
    await settle(duo);
    ok("fold: Home shuts it", (await state(duo)).fold === 0 && (await says(duo, "postures", 6)).checked === "true");
    await done(duo);
  },

  async drags() {
    const page = await open();
    const bead = (id) => page.evaluate((one) => window.look.middle(document.querySelector(`#${one} [data-phone-sim-part=bead]`)), id);
    for (const id of ["tilt"]) {
      const [x, y] = await bead(id);
      let worst = 0;
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (const to of [-20, -50, -62, -30, 40, 70]) { // none of them where a mark holds it
        await page.mouse.move(x, y + to, { steps: 4 });
        await page.waitForTimeout(50);
        worst = Math.max(worst, Math.abs((await bead(id))[1] - y - to));
      }
      // All of the way, but for the 4 px it took to be a drag.
      ok(`${id}: the bead stays under the pointer`, worst > 2.5 && worst < 5.5, worst.toFixed(2));
      await page.waitForTimeout(120);
      const held = await state(page);
      await page.mouse.up();
      await settle(page);
      ok(`${id}: and the phone stays where it was let go`, near((await state(page)).pitch, held.pitch, 0.5) && held.pitch < -20, held);
    }
    // The long marks take a click.
    const [x, y] = await middle(page, "tilt");
    await page.mouse.click(x, y - 100);
    await settle(page);
    const up = (await state(page)).pitch;
    await page.mouse.click(x, y + 4);
    await settle(page);
    ok("tilt: a click goes to the nearest long mark", near(up, 45, 0.1) && near((await state(page)).pitch, 0, 0.1), up);

    // On the ring the word under the pointer goes with it.
    const word = () => page.evaluate(() => window.look.middle(document.querySelector("[data-phone-sim-control=ring] button")));
    const [wx, wy] = await word();
    await page.mouse.move(wx, wy);
    await page.mouse.down();
    let off = 0;
    for (const to of [20, 45, 60, 35]) { // not as far as the front, which holds it
      await page.mouse.move(wx + to, wy, { steps: 4 });
      await pictures(page);
      off = Math.max(off, Math.abs((await word())[0] - wx - to));
    }
    ok("ring: the word stays under the pointer", off > 2 && off < 6, off.toFixed(2)); // but for the 4 px, as above
    await page.waitForTimeout(120);
    await page.mouse.up();
    await settle(page);
    const slow = (await state(page)).yaw;
    const [rx, ry] = await middle(page, "ring");
    await fling(page, [rx - 60, ry], [rx + 60]);
    const thrown = (await state(page)).yaw;
    await settle(page);
    ok("ring: a throw spins on", (await state(page)).yaw - thrown > 15, [slow, thrown, (await state(page)).yaw]);
    // As a slow computer sends it.
    await page.evaluate(() => window.controls.phone.set({ pose: { yaw: -40, pitch: 6 } }));
    await settle(page);
    await fling(page, [rx - 60, ry], [rx + 60], { steps: 3, every: 60 });
    const few = (await state(page)).yaw;
    await settle(page);
    ok("ring: a throw of three moves spins on as well", (await state(page)).yaw - few > 40, [few, (await state(page)).yaw]);
    // A word is clicked where it is seen.
    await page.evaluate(() => window.controls.phone.set({ pose: { yaw: -40, pitch: 6 } }));
    await settle(page);
    const side = await page.evaluate(() => window.look.middle([...document.querySelectorAll("[data-phone-sim-control=ring] button")][1]));
    await page.mouse.click(...side);
    await settle(page);
    ok("ring: a click on a word brings it to the front", near((((await state(page)).yaw % 360) + 360) % 360, 270, 0.1) && (await says(page, "ring")).valuetext === "Side", await state(page));
    // The words keep their size however far the phone is scaled, and the page under them is still there.
    const sizes = await page.evaluate(() => {
      const el = document.querySelector("[data-phone-sim-control=ring] button");
      const scale = Number(getComputedStyle(document.getElementById("place")).scale);
      return { scale, seen: Number.parseFloat(getComputedStyle(el).fontSize) * scale };
    });
    ok("ring: its words are 14 px at any scale", sizes.scale < 0.9 && near(sizes.seen, 14, 0.2), sizes);
    await page.evaluate(() => window.controls.hold("front"));
    await settle(page);
    const foot = await page.evaluate(() => {
      const box = window.controls.frame.getBoundingClientRect();
      return [0.2, 0.5, 0.8].map((at) => window.controls.frame.contains(document.elementFromPoint(box.x + box.width * at, box.bottom - 24)));
    });
    ok("ring: it leaves the page's foot free", foot.every(Boolean), foot);
    await done(page);

    const duo = await open(DUO);
    const at = () => duo.evaluate(() => window.look.middle(document.querySelector("#fold [data-phone-sim-part=bead]")));
    const [fx, fy] = await at();
    await duo.mouse.move(fx, fy);
    await duo.mouse.down();
    let worst = 0;
    for (const to of [30, 75, 60]) {
      await duo.mouse.move(fx, fy + to, { steps: 4 });
      await duo.waitForTimeout(50);
      worst = Math.max(worst, Math.abs((await at())[1] - fy - to));
    }
    await duo.waitForTimeout(120);
    await duo.mouse.up();
    await settle(duo);
    const { fold } = await state(duo);
    ok("fold: the bead stays under the pointer and the phone follows", worst > 2.5 && worst < 5.5 && fold > 90 && fold < 170 && (await says(duo, "postures", 3)).checked === "true", [worst, fold]);
    ok("fold: the bead rests where the phone does", Number((await says(duo, "fold")).valuenow) === fold);
    await done(duo);
  },

  async feel() {
    const listen = async (page) => {
      await page.evaluate(() => {
        window.ticks = [];
        window.snaps = [];
        Object.defineProperty(Navigator.prototype, "vibrate", { configurable: true, value: (ms) => (window.ticks.push(ms), true) });
        window.lit = 0;
        const onSnap = (value) => {
          window.snaps.push(value);
          window.lit = document.getAnimations().length;
        };
        for (const name of ["tilt", "fold", "ring"]) window.controls.pieces[name].set({ onSnap });
      });
    };
    const told = (page) => page.evaluate(() => ({ ticks: window.ticks.splice(0), snaps: window.snaps.splice(0) }));
    const bead = (page, id) => page.evaluate((one) => window.look.middle(document.querySelector(`#${one} [data-phone-sim-part=bead]`)), id);
    const set = async (page, pose) => {
      await page.evaluate((to) => window.controls.phone.set({ pose: to }), pose);
      await settle(page);
    };
    /** Moves the hand px by px and writes down a value at each. */
    const slide = async (page, [x, y], [dx, dy], px, axis) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      const values = [];
      for (let i = 1; i <= px; i += 1) {
        await page.mouse.move(x + dx * i, y + dy * i);
        await page.waitForTimeout(8);
        values.push((await state(page))[axis]);
      }
      return values;
    };
    const leap = (values) => Math.max(...values.map((v, i, all) => (i === 0 ? 0 : Math.abs(v - all[i - 1]))));

    const page = await open();
    await listen(page);
    const before = await boxes(page);
    await set(page, { yaw: -26, pitch: 24 });
    await set(page, { yaw: 30, pitch: -10 });
    let heard = await told(page);
    ok("feel: what the page moves ticks nothing", heard.ticks.length === 0 && heard.snaps.length === 0, heard);
    await set(page, { yaw: -26, pitch: 24 });
    let values = await slide(page, await bead(page, "tilt"), [0, 1], 92, "pitch");
    await page.waitForTimeout(100);
    heard = await told(page);
    const lit = await page.evaluate(() => window.lit);
    await page.mouse.up();
    const zero = values.filter((v) => Math.abs(v) < 0.06).length;
    ok("feel: the tilt holds level for about 12 px, ticks once, and never jumps", zero >= 9 && zero <= 16 && heard.snaps.join() === "0" && heard.ticks.join() === "14" && leap(values) < 2.2, { zero, heard, leap: leap(values) });
    await settle(page);
    const left = await page.evaluate(() => document.getAnimations().length);
    ok("feel: the light comes and goes, and no box has moved", lit > 0 && left === 0 && moved(before, await boxes(page)).length === 0, [lit, left, moved(before, await boxes(page))]);

    // Near a mark, and at an end, a drag begins without a jump; an end holds on its inner side.
    await set(page, { yaw: -26, pitch: 3 });
    await told(page);
    values = await slide(page, await bead(page, "tilt"), [0, -1], 40, "pitch");
    await page.mouse.up();
    heard = await told(page);
    ok("feel: a drag that begins near a mark doesn't jump and doesn't tick", Math.abs(values[4] - 3) < 1.2 && leap(values) < 1.2 && heard.snaps.length === 0, { values: values.slice(0, 10), heard });
    await set(page, { yaw: -26, pitch: 45 });
    values = await slide(page, await bead(page, "tilt"), [0, 1], 30, "pitch");
    await page.mouse.up();
    heard = await told(page);
    const kept = values.filter((v) => v > 44.9).length;
    // For 3 px it is no drag yet, and for 6 more the mark holds it.
    ok("feel: an end holds on its inner side", kept >= 8 && kept <= 11 && leap(values) < 2.2 && heard.snaps.length === 0, { kept, heard });

    // However fast.
    await set(page, { yaw: -26, pitch: 20 });
    await told(page);
    const [x, y] = await bead(page, "tilt");
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 80);
    await page.waitForTimeout(150);
    heard = await told(page);
    await page.mouse.up();
    ok("feel: a hand that passes a mark in one go ticks once", heard.snaps.join() === "0" && heard.ticks.join() === "14", heard);
    await settle(page);

    // Keys.
    await set(page, { yaw: -26, pitch: 7 });
    await told(page);
    await page.evaluate(() => window.look.slider("tilt").focus());
    for (let i = 0; i < 3; i += 1) await page.keyboard.press("ArrowDown");
    await settle(page);
    heard = await told(page);
    ok("feel: quick keys past a mark tick once", heard.snaps.join() === "0" && near((await state(page)).pitch, -5, 0.1), [heard, await state(page)]);

    // The ring.
    await set(page, { yaw: -26, pitch: 6 });
    await told(page);
    const [rx, ry] = await middle(page, "ring");
    values = await slide(page, [rx, ry], [1, 0], 110, "yaw");
    await pictures(page); // the ring is told with the next picture
    await page.waitForTimeout(150);
    heard = await told(page);
    await page.mouse.up();
    const front = values.filter((v) => Math.abs(v) < 0.06).length;
    ok("feel: the ring holds at the front, ticks once, and never jumps", front >= 5 && heard.snaps.join() === "0" && heard.ticks.join() === "14" && leap(values) < 3, { front, heard, leap: leap(values) });
    await settle(page);
    await told(page);
    const start = (await state(page)).yaw;
    await fling(page, [rx - 70, ry], [rx + 70]);
    await settle(page);
    const end = (await state(page)).yaw;
    heard = await told(page);
    const passed = Math.floor((end + 0.4) / 90) - Math.floor((start + 0.4) / 90);
    ok("feel: a pushed ring ticks at every quarter it passes", passed >= 1 && heard.snaps.length >= passed && heard.snaps.length <= passed + 1, { start, end, heard });
    await page.mouse.click(...(await middle(page, "postures", 2)));
    await settle(page);
    await page.mouse.click(...(await middle(page, "postures", 0)));
    await settle(page);
    heard = await told(page);
    ok("feel: a posture ticks nothing", heard.ticks.length === 0 && heard.snaps.length === 0, heard);
    // Taken over while it still spins.
    await page.mouse.click(...(await middle(page, "postures", 1)));
    await settle(page);
    await told(page);
    await fling(page, [rx - 70, ry], [rx + 70]);
    await page.evaluate(() => window.controls.hold("landscape"));
    await told(page);
    await settle(page);
    heard = await told(page);
    ok("feel: nor does one that takes a spinning phone over", heard.snaps.length === 0, heard);
    await page.evaluate(() => window.controls.hold("angle"));
    await settle(page);
    await page.evaluate(() => {
      window.controls.pieces.tilt.set({ haptic: false });
      window.look.slider("tilt").focus();
    });
    await told(page);
    await page.keyboard.press("End");
    await settle(page);
    heard = await told(page);
    ok("feel: without haptic the page is told and the hand is not", heard.snaps.join() === "45" && heard.ticks.length === 0, heard);
    await done(page);

    // A phone whose state is that of its last picture, and several moves in each picture.
    const late = await open("late");
    await listen(late);
    for (const [id, axis, pose, from, way] of [
      ["ring", "yaw", { yaw: -26, pitch: 6 }, () => middle(late, "ring"), [1, 0]],
      ["tilt", "pitch", { yaw: -26, pitch: -20 }, () => bead(late, "tilt"), [0, -1]],
    ]) {
      await set(late, pose);
      await told(late);
      const [lx, ly] = await from();
      await late.mouse.move(lx, ly);
      await late.mouse.down();
      const seen = [];
      for (let i = 1; i <= 110; i += 1) {
        await late.mouse.move(lx + way[0] * i, ly + way[1] * i);
        if (i % 5 === 0) {
          await pictures(late, 2);
          seen.push((await state(late))[axis]);
        }
      }
      heard = await told(late);
      await late.mouse.up();
      await settle(late);
      const back = Math.min(...seen.map((v, i) => (i === 0 ? 0 : v - seen[i - 1])));
      ok(`feel: ${id} of a phone with a late state goes its way and ticks once`, heard.snaps.join() === "0" && back > -0.1 && seen.at(-1) > 3, { heard, back, seen });
    }
    await done(late);

    const duo = await open(DUO);
    await listen(duo);
    values = await slide(duo, await bead(duo, "fold"), [0, 1], 118, "fold");
    heard = await told(duo);
    await duo.mouse.up();
    ok("feel: the fold clicks in half open, once", heard.snaps.join() === "90" && heard.ticks.join() === "14" && values.filter((v) => v === 90).length >= 9, { heard, held: values.filter((v) => v === 90).length });
    await duo.evaluate(() => window.controls.hold("closed"));
    await settle(duo);
    await told(duo);
    await duo.evaluate(() => window.controls.hold("open"));
    await settle(duo);
    heard = await told(duo);
    ok("feel: a foldable's posture ticks nothing", heard.snaps.length === 0, heard);
    await done(duo);
    await sections.calm();
  },

  /** The end of "feel", and by itself for the faults that only it can notice. */
  async calm() {
    const calm = await open("", { reducedMotion: "reduce" });
    await calm.evaluate(() => window.look.slider("tilt").focus());
    await calm.keyboard.press("End");
    // With the next picture, however long that takes to draw.
    await calm.waitForFunction(() => document.getAnimations().length > 0, null, { timeout: 5000 }).catch(() => {});
    const moves = await calm.evaluate(() => document.getAnimations().map((one) => one.effect.target.getAttribute("data-phone-sim-part")));
    ok("feel: with less motion the mark lights up and nothing grows", moves.join() === "flash", moves);
    await done(calm);

    // Nobody has used the page yet: the hand is a script's. The browser's own `vibrate` must not even be asked.
    // A test tool's `evaluate` counts as a visitor's hand, so the page does it all by itself and is asked only afterwards.
    const quiet = await fresh();
    const said = [];
    quiet.on("console", (message) => said.push(message.text()));
    if (fault !== null) await breakIt(quiet);
    await quiet.addInitScript(() => {
      window.own = { asked: 0, snaps: [], used: null };
      const own = Navigator.prototype.vibrate;
      if (own) Navigator.prototype.vibrate = function (ms) {
        window.own.asked += 1;
        return own.call(this, ms);
      };
      addEventListener("load", () => setTimeout(() => {
        window.controls.pieces.tilt.set({ onSnap: (value) => window.own.snaps.push(value) });
        document.querySelector("#tilt [role=slider]").dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
        setTimeout(() => {
          window.own.used = navigator.userActivation?.hasBeenActive;
        }, 1500);
      }, 2000));
    });
    await quiet.goto(`${server.url}/controls.html`);
    await quiet.waitForTimeout(SLOW ? 20_000 : 5000);
    said.splice(0, said.length, ...said.filter((text) => !text.startsWith("[vite]")));
    const did = await quiet.evaluate(() => window.own);
    ok("feel: before anybody has used the page nobody asks for a vibration, and the console stays silent", did.snaps.join() === "45" && did.used === false && did.asked === 0 && said.length === 0, [did, said]);
    await done(quiet);
  },

  async slant() {
    for (const [query, tilts] of [["", [0, 25, -25]], ["hold=landscape", [0]], [`${DUO}&hold=half`, [0]]]) {
      const page = await open(query);
      for (const pitch of tilts) {
        for (const yaw of [-40, 0, 38]) {
          await page.evaluate((pose) => window.controls.phone.set({ pose }), { yaw, pitch });
          await settle(page);
          const words = await page.evaluate(() => {
            const { ring, yaw: now } = window.controls.phone.state;
            const degrees = (y, x) => (Math.atan2(y, x) * 180) / Math.PI;
            return [...document.querySelectorAll("[data-phone-sim-control=ring] button")].flatMap((el, i) => {
              if (el.style.visibility === "hidden" || Number(el.style.opacity) < 0.05) return [];
              const at = ((((now + i * 90 + 180) % 360) + 360) % 360) - 180;
              const [a, b] = [ring(at - 4, 0.46), ring(at + 4, 0.46)];
              const m = new DOMMatrix(getComputedStyle(el).transform);
              return [{ word: el.textContent, band: degrees(b.y - a.y, b.x - a.x), slant: degrees(m.b, m.a), lean: m.c }];
            });
          });
          ok(`${query || "slab"}, pitch ${pitch}, yaw ${yaw}: the words lie on the band`, words.length > 0 && words.every(({ band, slant, lean }) => near(band, slant, 1.5) && Math.abs(lean) < 0.001) && (yaw === 0 || words.some(({ band }) => Math.abs(band) > 5)), words);
        }
      }
      await done(page);
    }
  },

  async light() {
    const page = await open("weight=light");
    const waits = await page.evaluate(() => [...document.querySelectorAll("#postures [role=radio]")].map((el) => el.getAttribute("aria-disabled")));
    ok("light: what needs the body waits", waits.join() === "false,true,false,true" && (await says(page, "tilt")).disabled === "true" && (await says(page, "ring")).disabled === "true" && (await says(page, "fold")).disabled === "true", waits);
    const dim = await page.evaluate(() => [...document.querySelectorAll("#postures [role=radio]")].map((el) => Number(getComputedStyle(el.firstElementChild).opacity)));
    ok("light: and is dimmed in its place", near(dim[1], 0.32, 0.01) && dim[0] === 1, dim);
    await page.mouse.click(...(await middle(page, "postures", 1)));
    await page.mouse.click(...(await middle(page, "tilt")));
    ok("light: a click on it does nothing", (await says(page, "postures", 0)).checked === "true" && (await state(page)).weight === "light");
    await page.mouse.click(...(await middle(page, "postures", 2)));
    await settle(page);
    ok("light: the light frame lies on its side", (await state(page)).orientation === "landscape");
    await done(page);

    const duo = await open(`weight=light&${DUO}`);
    await drag(duo, [await duo.evaluate(() => window.look.middle(document.querySelector("#fold [data-phone-sim-part=bead]"))), [(await middle(duo, "fold"))[0], (await middle(duo, "fold"))[1] - 40]], { hold: 120 });
    await settle(duo);
    const { fold } = await state(duo);
    ok("light: the arc folds the light frame", fold > 90 && fold < 170 && (await says(duo, "postures", 3)).checked === "true", fold);
    await done(duo);

    // From the body to the light frame and back, with the focus on what then waits.
    const both = await open();
    for (const id of ["tilt", "ring"]) {
      await both.evaluate((one) => window.look.slider(one).focus(), id);
      const before = await both.evaluate(() => window.look.boxes());
      await both.evaluate(() => window.controls.weigh("light"));
      await settle(both);
      const kept = await both.evaluate((one) => document.activeElement === window.look.slider(one), id);
      await both.keyboard.press("ArrowUp");
      ok(`light: ${id} keeps the focus and waits`, kept && (await says(both, id)).disabled === "true", await says(both, id));
      // By itself, whatever the page says of it.
      const own = await both.evaluate((one) => {
        window.controls.pieces[one].set({ disabled: false });
        return window.look.says(window.look.slider(one)).disabled;
      }, id);
      ok(`light: ${id} waits by itself`, own === "true", own);
      const list = moved(before, await boxes(both));
      ok(`light: ${id}: nothing has moved`, list.length === 0, list);
      await both.evaluate(() => window.controls.weigh("3d"));
      await settle(both);
      await both.evaluate(() => window.controls.hold("angle"));
      await settle(both);
      await both.keyboard.press("ArrowUp");
      await settle(both);
      const now = await state(both);
      ok(`light: ${id} works again`, (await says(both, id)).disabled === "false" && (id === "tilt" ? near(now.pitch, 10, 0.1) : near(now.yaw, -30, 0.1)), now);
    }
    await done(both);
  },

  async models() {
    const page = await open();
    // The pictures of one engine leave the depth out; its boxes don't.
    const lefts = await page.evaluate(() => ["#postures [role=radio]:nth-child(4) i", "#depth [role=radio]:nth-child(2) i"].map((q) => [...document.querySelectorAll(q)].map((el) => el.getBoundingClientRect().x)));
    ok("models: the sheets of a phone taken apart, and the sides of a deep one, lie behind each other", lefts.every((x) => x.length === 3 && Math.abs(x[2] - x[0]) > 3 && Math.sign(x[1] - x[0]) === Math.sign(x[2] - x[1])), lefts);
    await done(page);
    const duo = await open(DUO);
    const wide = await duo.evaluate(() => [...document.querySelectorAll("#postures [role=radio]")].map((el) => [...el.querySelectorAll("i")].map((half) => half.getBoundingClientRect().width)));
    // Together they are less wide; how the depth shows one by one depends on which comes nearer.
    ok("models: the halves of a foldable bend", wide[0][0] + wide[0][1] - wide[3][0] - wide[3][1] > 2, wide);
    await done(duo);
  },

  async fonts() {
    const sizes = {};
    for (const size of [10, 16, 26]) {
      const page = await open(`size=${size}&${DUO}`, { height: 1500, width: 1800 });
      sizes[size] = await page.evaluate(() => ["fold", "tilt", "depth"].map((id) => {
        const { width, height } = document.getElementById(id).getBoundingClientRect();
        return [width, height];
      }));
      const loose = await page.evaluate(() => {
        // Every word lies in its host, but for an arc's name, which may be wider than the arc; every bead on its arc.
        const out = [];
        for (const el of document.querySelectorAll("[role=radio] > span:last-child")) {
          const [a, b] = [el.getBoundingClientRect(), el.parentElement.getBoundingClientRect()];
          if (a.left < b.left - 0.5 || a.right > b.right + 0.5 || a.bottom > b.bottom + 0.5) out.push(el.textContent);
        }
        for (const id of ["tilt", "fold"]) {
          const [x, y] = window.look.middle(document.querySelector(`#${id} [data-phone-sim-part=bead]`));
          const line = document.querySelector(`#${id} path`);
          const m = line.getScreenCTM();
          let best = Infinity;
          for (let i = 0; i <= 200; i += 1) {
            const p = line.getPointAtLength((line.getTotalLength() * i) / 200).matrixTransform(m);
            best = Math.min(best, Math.hypot(p.x - x, p.y - y));
          }
          if (best > 1.2) out.push(`${id} bead ${best.toFixed(1)}`);
        }
        return out;
      });
      ok(`${size} px: words fit and beads lie on their arcs`, loose.length === 0, loose);
      await done(page);
    }
    ok("hosts grow with the font size", [10, 26].every((size) => sizes[size].every((box, i) => box.every((v, k) => near(v, (sizes[16][i][k] * size) / 16, 0.6)))), sizes);
  },

  async rtl() {
    for (const dir of ["ltr", "rtl"]) {
      const page = await open(`dir=${dir}`);
      const under = async () => page.evaluate(() => {
        const on = window.look.middle(document.querySelector("#depth [aria-checked=true]"));
        const bead = window.look.middle(document.querySelector("#depth > i"));
        const line = document.querySelector("#depth > svg").getBoundingClientRect();
        return [on[0] - bead[0], (bead[1] - line.top) / line.height];
      });
      const [first, height] = await under();
      await page.mouse.click(...(await middle(page, "depth", 0)));
      await settle(page);
      const [second] = await under();
      ok(`${dir}: the bead lies on the line under the one in use`, near(first, 0, 1) && near(second, 0, 1) && height > 0.3 && height < 0.6, [first, second, height]);
      const order = await page.evaluate(() => window.look.middle(window.look.radio("depth", 0))[0] < window.look.middle(window.look.radio("depth", 1))[0]);
      ok(`${dir}: the first one stands where one begins to read`, order === (dir === "ltr"));
      await done(page);
    }
  },

  async touch() {
    const page = await open("", { hasTouch: true });
    const actions = await page.evaluate(() => [document.querySelector("[data-phone-sim-control=ring]"), window.look.slider("tilt")].map((el) => getComputedStyle(el).touchAction));
    ok("touch: the ring leaves up and down to the page, an arc left and right", /pan-y/.test(actions[0]) && /pan-x/.test(actions[1]), actions);
    if (engine === "chromium") {
      const cdp = await page.context().newCDPSession(page);
      const swipe = async (from, [dx, dy]) => {
        const at = (k) => [{ x: from[0] + dx * k, y: from[1] + dy * k }];
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
        for (let i = 1; i <= 10; i += 1) {
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(i / 10) });
          await page.waitForTimeout(16);
        }
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await page.waitForTimeout(300);
      };
      const ring = await middle(page, "ring");
      const { yaw } = await state(page);
      await swipe(ring, [0, -200]);
      const scrolled = await page.evaluate(() => scrollY);
      ok("touch: a swipe up on the ring scrolls the page and leaves the phone alone", scrolled > 100 && near((await state(page)).yaw, yaw, 0.1), [scrolled, yaw, (await state(page)).yaw]);
      // The page may still glide.
      for (let i = 0; i < 6; i += 1) {
        await page.evaluate(() => scrollTo(0, 0));
        await page.waitForTimeout(150);
      }
      const top = () => page.evaluate(() => scrollY);
      const box = await page.evaluate(() => window.look.slider("ring").getBoundingClientRect().toJSON());
      await swipe([box.x + box.width / 2 - 60, box.y + box.height / 2], [120, 0]);
      ok("touch: a swipe along the ring turns the phone", (await state(page)).yaw - yaw > 20 && (await top()) === 0, [await state(page), await top()]);
      await settle(page);
      await swipe(await page.evaluate(() => window.look.middle(document.querySelector("#tilt [data-phone-sim-part=bead]"))), [0, -60]);
      ok("touch: a swipe up on an arc moves its bead, not the page", (await state(page)).pitch > 15 && (await top()) === 0, [await state(page), await top()]);
    }
    await done(page);
  },

  async rest() {
    for (const query of ["", `weight=light&${DUO}`]) {
      const page = await open(query);
      await page.waitForTimeout(500);
      const ran = await page.evaluate(async () => {
        const wait = new Promise((next) => new ResizeObserver((_, all) => (all.disconnect(), next())).observe(document.body));
        await wait;
        const [frames, timers] = [window.spy.frames, window.spy.timers];
        const channel = new MessageChannel();
        const until = performance.now() + 700;
        await new Promise((next) => {
          channel.port1.onmessage = () => (performance.now() > until ? next() : channel.port2.postMessage(0));
          channel.port2.postMessage(0);
        });
        return { frames: window.spy.frames - frames, timers: window.spy.timers - timers, global: window.spy.global, running: document.getAnimations().filter((one) => one.playState === "running").length };
      });
      ok(`${query || "slab"}: nothing runs at rest and nothing listens on the window`, ran.frames === 0 && ran.timers === 0 && ran.global.length === 0 && ran.running === 0, ran);
      await done(page);
    }
  },

  async media() {
    const still = await open("", { reducedMotion: "reduce" });
    const timed = await still.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll("[data-phone-sim-control] *")) for (const part of [null, "::before", "::after"]) if (getComputedStyle(el, part).transitionDuration.split(", ").some((time) => Number.parseFloat(time) > 0)) out.push(el.outerHTML.slice(0, 60));
      return out;
    });
    ok("reduced motion: no transition", timed.length === 0, timed.slice(0, 4));
    await done(still);
    if (engine !== "chromium") return; // the other engines can't be told to force colours
    const forced = await open("weight=light", { forcedColors: "active", colorScheme: "dark" });
    const drawn = await forced.evaluate(() => {
      const css = (q, part) => getComputedStyle(document.querySelector(q), part);
      return {
        line: css("#tilt path").stroke, ground: getComputedStyle(document.body).backgroundColor, word: css("#postures [aria-checked=true]").color, waits: css("#postures [aria-disabled=true]").color,
        used: css("#postures [aria-checked=true] > span:last-child").textDecorationLine, other: css("#postures [aria-checked=false] > span:last-child").textDecorationLine,
      };
    });
    ok("forced colours: lines and words are seen, what is in use is underlined, what waits is grey", drawn.line !== drawn.ground && drawn.word !== drawn.ground && drawn.waits !== drawn.word && drawn.used === "underline" && drawn.other === "none", drawn);
    await done(forced);
  },

  async end() {
    for (const query of ["", `weight=light&${DUO}`]) {
      const page = await open(query);
      const left = await page.evaluate(() => {
        const { pieces, frame, phone } = window.controls;
        const parent = frame.parentElement;
        for (const piece of Object.values(pieces)) {
          piece.destroy();
          piece.destroy();
        }
        const ids = ["postures", "fold", "tilt", "depth", "view"];
        return { hosts: ids.map((id) => document.getElementById(id).childNodes.length), marks: ids.map((id) => document.getElementById(id).hasAttribute("data-phone-sim-control")), roles: ids.filter((id) => document.getElementById(id).hasAttribute("role")), beside: document.querySelectorAll("[data-phone-sim-part]").length + [...parent.children].filter((el) => el.hasAttribute("data-phone-sim-control")).length, weight: phone.state.weight };
      });
      ok(`${query || "slab"}: destroy, twice, leaves the hosts as they were`, left.hosts.every((n) => n === 0) && left.marks.every(Boolean) && left.roles.length === 0 && left.beside === 0, left);
      const gone = await page.evaluate(() => {
        const { kit, phone, frame } = window.controls;
        const host = document.createElement("div");
        document.body.append(host);
        const options = { label: "x", words: { front: "a", side: "b", back: "c" }, items: [{ id: "light", label: "a" }, { id: "3d", label: "b" }], value: null, onPick() {} };
        const made = [kit.modelSwitch(host, options), kit.tiltArc(host, phone, options), kit.foldArc(host, frame, phone, options), kit.ringGrip(frame, phone, options)];
        frame.remove();
        host.remove();
        for (const piece of made) {
          piece.destroy();
          piece.destroy();
          piece.set({ label: "y" });
        }
        return host.outerHTML;
      });
      ok(`${query || "slab"}: and works after the frame has left the page`, gone === "<div></div>", gone);
      await done(page);
    }
  },
};

/** [what is broken, the section that must notice, file, from, to] */
const FAULTS = [
  ["a host without its size", "size", "controls\\.css", "height:15.25em", "height:auto"],
  ["a button that grows under the pointer", "boxes", "controls\\.css", "user-select:none;-webkit-user-select:none}", "}[role=radio]:hover{margin-left:1px}"],
  ["an arc that gives way when it is held", "boxes", "controls\\.css", "cursor:grabbing}", "cursor:grabbing;top:2px}"],
  ["a ring before its phone", "keys", "controls/ring\\.js", "last.after(node)", "frame.after(node)"],
  ["two tab stops in a group", "keys", "controls/radios\\.js", "i === stop ? 0 : -1", "0"],
  ["quick keys that don't add up", "keys", "controls/arcs\\.js", "places.goal() ?? rules.value()", "rules.value()"],
  ["a goal that is never forgotten", "keys", "controls/detent\\.js", "rests || v === mover", "false"],
  ["a mark that doesn't hold", "feel", "controls/detent\\.js", "2 * (far - zone)", "far"],
  ["a tick for what the page moves", "feel", "controls/detent\\.js", 'mover === "hand" ||', "true ||"],
  ["a vibration before anybody has used the page", "calm", "controls/tick\\.js", "navigator.userActivation?.hasBeenActive", "true"],
  ["growing light for who wants less motion", "calm", "controls/tick\\.js", "!opens ||", "true ||"],
  ["a bead that lags behind the hand", "drags", "controls/dom\\.js", "i < 8", "i < 1"],
  ["a throw without its speed", "drags", "internal/pace\\.js", "* 1000 : 0", "* 10 : 0"],
  // None at all: in Chromium the push is over in a millisecond, and a hundredth of its speed still turns the ring round.
  ["a pushed ring without its speed", "feel", "internal/pace\\.js", "* 1000 : 0", "* 0 : 0"],
  ["words that shrink with the phone", "drags", "controls/ring\\.js", "|| RULER)", "* 0 + RULER)"],
  ["words that stay level on a sloping band", "slant", "controls/ring\\.js", "piece(degrees).map((v) => v / piece(0)[0])", "[1, 0]"],
  ["a grip over the page's foot", "drags", "controls/ring\\.js", "- 1em)", "- 12em)"],
  ["what waits is not dimmed", "light", "controls\\.css", "opacity:.32", "opacity:1"],
  ["an arc that forgets the light frame", "light", "controls/arcs\\.js", '=== "3d"', "!== undefined"],
  ["models without depth", "models", "controls\\.css", "transform-style:preserve-3d", "transform-style:flat"],
  ["a finger that loses the ring at once", "touch", "controls/drag\\.js", 'type !== "lostpointercapture" || target === el', "true"],
  ["a word that is held where it is", "drags", "controls/ring\\.js", "ours = true;", 'ours = true; now().phone?.hold("yaw");'],
  ["a bead sized in px", "fonts", "controls\\.css", "17.45em", "279px"],
  ["a switch that reads one way only", "rtl", "controls\\.css", "--_way:-1", "--_way:1"],
  ["a ring that keeps every touch", "touch", "controls\\.css", "pan-y pinch-zoom", "none"],
  ["a listener on the window", "rest", "controls/dom\\.js", "host.append(...parts);", "host.append(...parts); window.addEventListener('scroll', () => {});"],
  ["a light that never rests", "rest", "controls\\.css", "contain:layout;", "contain:layout;animation:x 1s infinite}@keyframes x{to{opacity:.9}}[data-x]{"],
  ["motion for who wants none", "media", "controls\\.css", "--_slow:0s", "--_slow:1s"],
  ["a subscription, or a node, left behind", "end", "controls/ring\\.js", "node.remove();", ""],
].map(([name, section, file, from, to]) => ({ name, section, file, from, to }));

let failed = 0;
const only = flag("--only", "").split(",").filter(Boolean);
if (process.argv.includes("--faults")) {
  const faults = FAULTS.filter(({ section }) => only.length === 0 || only.includes(section));
  for (const one of faults) {
    results = [];
    fault = one;
    let caught = null;
    let threw = "";
    try {
      await sections[one.section]();
    } catch (error) {
      // Only a check counts: a tool that gave up says nothing of the fault.
      if (error instanceof Caught) caught = error.message;
      else threw = ` (threw: ${String(error).slice(0, 200)})`;
    }
    if (!one.in) console.log(`      the library has no "${one.from}" any more`);
    const good = one.in && caught !== null;
    if (!good) failed += 1;
    console.log(`${good ? "ok  " : "FAIL"}  fault: ${one.name}  →  ${caught ?? `nobody noticed${threw}`}`);
    for (const context of browser.contexts()) await context.close();
  }
  console.log(`${engine}: ${faults.length - failed} of ${faults.length} faults caught`);
} else {
  for (const [name, run] of Object.entries(sections)) {
    if (only.length > 0 ? !only.includes(name) : name === "calm") continue;
    section = name;
    await run();
  }
  failed = results.filter(([, pass]) => !pass).length;
  console.log(`${engine}: ${results.length - failed} passed, ${failed} failed`);
}
await browser.close();
await server.stop();
process.exit(failed === 0 ? 0 : 1);

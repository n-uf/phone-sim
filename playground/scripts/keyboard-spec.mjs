#!/usr/bin/env node
// Browser spec of @n-uf/phone-sim/bridge and /keyboard, with a real mouse and keyboard on playground/keyboard.html.
//
//   node scripts/keyboard-spec.mjs [--url http://localhost:5173] [--engine chromium|firefox|webkit|all] [--only part of a name]
//                                  [--faults] [--stills folder]
//
// Without --url it starts the playground's Vite dev server on a free port and stops it at the end. PW names another
// Playwright package folder. `--faults` runs each check again with the fault it is there to catch put into the library, as
// the browser loads it, and fails where a check does not notice. `--stills` only keeps pictures.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { FAULTS } from "./keyboard-faults.mjs";
import { findChromium, startOptions, startPlayground } from "./playground-server.mjs";

const flag = (name, other) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : other);
const playwright = createRequire(import.meta.url)(process.env.PW ?? "playwright-core");
const server = await startPlayground(flag("--url", null));
const only = flag("--only", "");

let browser;
let engine;
let results = [];
let fault = null;
const ok = (name, pass, got = "") => results.push([name, Boolean(pass), typeof got === "string" ? got : JSON.stringify(got)]);
const near = (a, b, by) => Math.abs(a - b) <= by;
/** What a check says where the browser gives no WebGL2 all the same. */
const NO_3D = "(this browser gives no WebGL2 now)";

/** Puts the page's own tools where the checks find them. */
const open = async (query = "", { width = 1000, height = 960, touch = false, both = false, from: among = browser, pages = {}, ...context } = {}) => {
  const page = await (await among.newContext({ viewport: { width, height }, hasTouch: touch, ...context })).newPage();
  for (const [path, body] of Object.entries(pages)) await page.route(`**${path}`, (route) => route.fulfill({ contentType: "text/html", body }));
  page.on("pageerror", (error) => ok(`no page error (${query})`, false, String(error.stack).slice(0, 500)));
  if (both) {
    await page.addInitScript(() => {
      const ask = window.matchMedia.bind(window);
      window.matchMedia = (query) => (query === "(any-pointer: fine)" ? { matches: true } : ask(query));
    });
  }
  if (fault !== null) {
    const [file, from, to] = fault;
    await page.route(`**/dist/${file}*`, async (route) => {
      const response = await route.fetch();
      const text = await response.text();
      if (!text.includes(from)) ok("the fault fits the file", false, `${file}: ${from}`);
      await route.fulfill({ response, body: text.replaceAll(from, to) });
    });
  }
  await page.goto(`${server.url}/keyboard.html?clean&${query}`);
  await page.waitForFunction(() => window.lab !== undefined);
  if (!/view=own|bare|src=/.test(query)) await page.waitForFunction(() => window.lab.bridge.state === "ready" && window.lab.iframe.contentDocument.body?.children.length > 0);
  await page.waitForTimeout(80);
  return page;
};
const inner = async (page) => (await page.$("iframe")).contentFrame();
/**
 * Until nothing has moved for a while: neither the phone nor the keys, nor the push, which has a clock among the keys'
 * animations. A slow machine takes longer to get there, and what doesn't get to its end stays wrong here too.
 */
const settle = (page) =>
  page.evaluate(async () => {
    const { phone, keyboard } = window.lab;
    const until = performance.now() + 10_000;
    for (let still = performance.now(); performance.now() < Math.min(still + 200, until); ) {
      for (let i = 0; i < 3; i += 1) await new Promise((next) => requestAnimationFrame(next));
      if ([phone, keyboard?.root].some((el) => el?.getAnimations().length > 0)) still = performance.now();
    }
  });
/** Waits so many ms, or for the movements that an act sets off; a long wait is one for both. */
const pause = async (page, ms = 0) => {
  if (ms > 0) await page.waitForTimeout(ms);
  if (ms === 0 || ms >= 600) await settle(page);
};
/** What one can see and read of the keyboard. */
const look = (page, id = null) =>
  page.evaluate((id) => {
    const { phone, iframe, keyboard } = window.lab;
    const scale = phone.getBoundingClientRect().height / phone.offsetHeight;
    const own = !iframe.isConnected;
    const doc = own ? document : iframe.contentDocument;
    const root = keyboard.root;
    const top = root.getBoundingClientRect().top;
    const find = (from) => from.querySelector(`#${id}`) ?? [...from.querySelectorAll("*")].map((el) => el.shadowRoot && find(el.shadowRoot)).find(Boolean);
    const field = id === null ? null : find(doc);
    const box = field?.getBoundingClientRect();
    const glass = phone.getBoundingClientRect().top + phone.clientTop * scale;
    const at = own ? 0 : iframe.getBoundingClientRect().top;
    const by = own ? 1 : scale;
    const css = getComputedStyle(phone);
    const clear = Number.parseFloat(css.getPropertyValue("--phone-sim-safe-top")) + Number.parseFloat(css.getPropertyValue("--phone-sim-pad-top"));
    return {
      ...keyboard.state,
      pan: Number.parseFloat(phone.style.getPropertyValue("--phone-sim-pan")) || 0,
      says: (own ? phone : doc.documentElement).style.getPropertyValue("--phone-sim-keyboard-height"),
      scroll: own ? doc.querySelector(".page").scrollTop : doc.scrollingElement.scrollTop,
      box: doc.querySelector("#box")?.scrollTop ?? 0,
      page: root.dataset.page,
      enter: root.dataset.enter,
      caps: root.dataset.caps,
      shown: getComputedStyle(root).visibility === "visible" && root.isConnected,
      high: root.offsetHeight,
      glass: phone.clientHeight,
      // The room between the field and the keys, and between the field and the clock.
      above: box ? (top - (at + box.bottom * by)) / scale : null,
      below: box ? (at + box.top * by - glass) / scale - clear : null,
      value: field ? (field.value ?? field.innerHTML) : null,
      focus: doc.activeElement?.id,
    };
  }, id);
const heard = async (page) => (await inner(page)).evaluate(() => window.heard.splice(0));
const focus = async (page, id) => {
  await (await inner(page)).locator(`#${id}`).click();
  await pause(page);
};
/** Scrolls so that a field ends `bottom` px below the top of the glass, and presses it there, as a visitor does. */
const press = async (page, id, bottom = 780) => {
  // The keys of the last field would lie over it.
  await page.evaluate(() => window.lab.iframe.contentDocument.activeElement.blur());
  await pause(page);
  const at = await page.evaluate(
    ({ id, bottom }) => {
      const { iframe, phone } = window.lab;
      const doc = iframe.contentDocument;
      const el = doc.getElementById(id);
      doc.scrollingElement.scrollTop += el.getBoundingClientRect().bottom - bottom;
      const [box, out] = [el.getBoundingClientRect(), iframe.getBoundingClientRect()];
      const scale = phone.getBoundingClientRect().height / phone.offsetHeight;
      return [out.left + (box.left + box.width / 2) * scale, out.top + (Math.min(box.bottom, doc.defaultView.innerHeight) - 12) * scale, doc.scrollingElement.scrollTop];
    },
    { id, bottom },
  );
  await page.mouse.click(at[0], at[1]);
  await pause(page);
  return at[2];
};
const keyAt = (page, k) =>
  page.evaluate((k) => {
    const el = [...window.lab.keyboard.root.querySelectorAll("[data-k]")].find((key) => key.dataset.k === k);
    const box = el?.getBoundingClientRect();
    return box ? [box.x + box.width / 2, box.y + box.height / 2] : null;
  }, k);
const tap = async (page, ...keys) => {
  for (const k of keys) {
    const at = await keyAt(page, k);
    if (at === null) return ok(`there is a key ${k}`, false);
    await page.mouse.click(...at);
  }
};
const log = (page) => page.evaluate(() => window.lab.log.slice());
const done = (page) => page.context().close();
const fits = ({ above }) => near(above, 26, 1.5);

const CHECKS = {
  async "the mirror"() {
    const page = await open();
    const read = () =>
      page.evaluate(() => {
        const { phone, iframe } = window.lab;
        const html = iframe.contentDocument.documentElement;
        const names = ["safe-top", "safe-right", "safe-bottom", "safe-left"].map((name) => `--phone-sim-${name}`);
        return { page: names.map((name) => html.style.getPropertyValue(name)), frame: names.map((name) => getComputedStyle(phone).getPropertyValue(name)), turned: html.getAttribute("data-phone-sim-orientation"), hinge: html.getAttribute("data-phone-sim-hinge"), fold: html.style.getPropertyValue("--phone-sim-fold") };
      });
    const first = await read();
    ok("the safe area is in the page", first.page.join() === first.frame.join() && first.page[0] === "62px", first);
    await heard(page);
    await page.evaluate(() => window.lab.phone.setAttribute("orientation", "landscape"));
    const turned = await read();
    ok("and turns with the phone, at once", turned.page.join() === turned.frame.join() && turned.page[3] === "62px" && turned.turned === "landscape", turned);
    await page.evaluate(() => window.lab.phone.dispatchEvent(new CustomEvent("phone-sim-shape", { bubbles: true, detail: { width: 1, height: 2, safe: {} } })));
    const events = await heard(page);
    ok("one change and one shape are heard there", events.length === 2 && /change.*"width":906/.test(events[0]) && /shape.*"width":1/.test(events[1]), events);
    await page.evaluate(() => {
      const { phone } = window.lab;
      phone.setAttribute("preset", "iphone-duo");
      phone.setAttribute("fold", "100");
    });
    const folded = await read();
    ok("the fold and the hinge too", folded.fold === "100" && folded.hinge === "horizontal", folded);
    await page.evaluate(() => window.lab.phone.setAttribute("active", "false"));
    const off = await read();
    ok("nothing is left while the frame is off", off.page.join("") === "" && off.turned === null, off);
    await done(page);
  },

  async "a new shape that is held back"() {
    // As the 3D body does it on a slow computer: the frame says that it turns, and its insets follow seconds later.
    const page = await open();
    const read = () =>
      page.evaluate(() => {
        const { phone, iframe } = window.lab;
        const names = ["safe-top", "safe-right", "safe-bottom", "safe-left"].map((name) => `--phone-sim-${name}`);
        return [getComputedStyle(phone), iframe.contentDocument.documentElement.style].map((css) => names.map((name) => css.getPropertyValue(name)).join(" "));
      });
    await page.addStyleTag({ content: "#phone#phone { transition: 0s 130ms; transition-property: --phone-sim-safe-top, --phone-sim-safe-right, --phone-sim-safe-bottom, --phone-sim-safe-left }" });
    await page.evaluate(async () => {
      const { phone } = window.lab;
      await new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next)));
      phone.setAttribute("orientation", "landscape");
      const held = phone.getAnimations().filter((change) => change.transitionProperty?.startsWith("--phone-sim-safe"));
      for (const change of held) change.pause();
      setTimeout(() => held.forEach((change) => change.finish()), 3000);
    });
    await page.waitForTimeout(1500);
    const held = await read();
    ok("the page keeps the insets that the frame still has", held[0] === held[1] && held[0].startsWith("62px"), held);
    await pause(page, 2000);
    const now = await read();
    ok("and has the new ones when the frame has, seconds later", now[0] === now[1] && now[0] === "0px 62px 21px 62px", now);
    const frames = await page.evaluate(async () => {
      let count = 0;
      const ask = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (run) => ((count += 1), ask(run));
      await new Promise((next) => setTimeout(next, 300));
      return count;
    });
    ok("then nothing runs any more", frames === 0, frames);
    await done(page);

    const body = await open("weight=3d", { width: 1100 });
    if (await body.evaluate(() => window.lab.body.state.weight === "3d")) {
      await pause(body, 1200);
      await body.evaluate(() => window.lab.phone.setAttribute("orientation", "landscape"));
      await body.waitForFunction(() => getComputedStyle(window.lab.phone).getPropertyValue("--phone-sim-safe-left") === "62px", null, { timeout: 20_000 });
      await pause(body, 200);
      const left = await body.evaluate(() => window.lab.iframe.contentDocument.documentElement.style.getPropertyValue("--phone-sim-safe-left"));
      ok("the same under the 3D body itself", left === "62px", left);
    }
    await done(body);
  },

  async "an app that measures the safe area"() {
    const page = await open();
    // As Expo's code and Flutter's do it: a hidden element under the body. Here the one is read only when a transition of its
    // padding ends, the other only when the visual viewport tells of a new size.
    const app = `<!doctype html><style>p { padding-top: env(safe-area-inset-top) }</style><p>text</p><div id="within"><b></b></div><script>
      window.sizes = 0;
      addEventListener("resize", (event) => (sizes += event.isTrusted ? 0 : 1));
      window.measure = (name, important, into = document.body) => {
        const el = document.createElement("div");
        el.style.cssText = "position: fixed; visibility: hidden";
        if (name === "expo") el.style.transition = "padding 0.05s";
        for (const side of ["top", "right", "bottom", "left"]) el.style.setProperty("padding-" + side, "env(safe-area-inset-" + side + ")", important);
        const read = () => { const s = getComputedStyle(el); window[name] = [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat).join(); };
        into.append(el);
        if (name === "expo") el.addEventListener("transitionend", read);
        else visualViewport.addEventListener("resize", read);
        read();
        return el;
      };
      document.body.append(document.createElementNS("urn:another", "one"));
      measure("expo", "");
    </script>`;
    const load = async (html) => {
      await page.evaluate((srcdoc) => {
        window.before = window.lab.bridge.page?.document;
        window.lab.iframe.srcdoc = srcdoc;
      }, html);
      await page.waitForFunction(() => window.lab.bridge.page !== null && window.lab.bridge.page.document !== window.before);
      await pause(page, 300);
      return page.frames().at(-1);
    };
    /**
     * What the app believes, what the frame says, and how often the bridge told of a new size since it was last asked: what the
     * browser tells by itself is trusted, and Firefox and WebKit do that where nothing has changed for the app.
     */
    const seen = (frame) =>
      frame.evaluate(() => {
        const css = getComputedStyle(document.documentElement);
        const says = ["top", "right", "bottom", "left"].map((side) => parseFloat(css.getPropertyValue(`--phone-sim-safe-${side}`)) || 0).join();
        const heard = window.sizes;
        window.sizes = 0;
        return { says, expo: window.expo, flutter: window.flutter, heard };
      });
    const frame = await load(app);
    const first = await seen(frame);
    ok("one that was there with the page has the phone's insets, and heard of it once", first.says.startsWith("62,0,") && first.expo === first.says && first.heard === 1, first);
    await frame.evaluate(() => {
      window.last = window.measure("flutter", "important");
      window.inner = window.measure("within", "", document.querySelector("#within")).style;
    });
    await pause(page, 300);
    const second = await seen(frame);
    const kept = await frame.evaluate(() => [window.last.style.getPropertyPriority("padding-top"), window.last.style.paddingTop.replaceAll(" ", ""), window.inner.paddingTop, getComputedStyle(document.querySelector("p")).paddingTop]);
    ok("one that comes later too, as important as it was, with env() behind", second.flutter === second.says && second.heard === 1 && kept[0] === "important" && kept[1] === "var(--phone-sim-safe-top,env(safe-area-inset-top))", [second, kept]);
    ok("an element further in and the page's own styles are left alone", kept[2] === "env(safe-area-inset-top)" && kept[3] === "0px", kept);
    // Another bridge for the same page, as a component makes that is taken out and put in again.
    await page.evaluate(() => window.lab.bridge.destroy());
    await pause(page, 300);
    const gone = await seen(frame);
    await frame.evaluate(() => (window.flutter = "not asked"));
    await page.evaluate(() => {
      const { phone, iframe, connectPage } = window.lab;
      window.lab.bridge = connectPage(iframe, phone);
    });
    await pause(page, 300);
    const again = await seen(frame);
    ok("a bridge that is gone says nothing, and the next one knows the app", gone.heard === 0 && gone.expo === "0,0,0,0" && again.heard === 1 && again.flutter === again.says && again.expo === again.says && again.says === first.says, [gone, again]);
    // The same size, and no insets any more: the frame goes, and the page is just a page.
    await page.evaluate(() => {
      const { phone, iframe } = window.lab;
      Object.assign(iframe.style, { position: "fixed", width: `${iframe.clientWidth}px`, height: `${iframe.clientHeight}px`, flex: "none" });
      phone.setAttribute("active", "false");
    });
    await pause(page, 400);
    const off = await seen(frame);
    ok("without the frame env() holds again, and the app hears of that", off.says === "0,0,0,0" && off.expo === off.says && off.flutter === off.says && off.heard === 1, off);
    await page.evaluate(() => window.lab.phone.setAttribute("active", "true"));
    await pause(page, 400);
    const plain = await load(app.replace('measure("expo", "");', ""));
    const early = await seen(plain);
    await page.evaluate(() => window.lab.phone.setAttribute("active", "false"));
    await pause(page, 400);
    const last = await seen(plain);
    ok("a page that measures nothing hears nothing, neither at first nor later", early.heard === 0 && early.says === first.says && last.heard === 0 && last.says === "0,0,0,0", [early, last]);
    await done(page);
  },

  async "each document once"() {
    const page = await open();
    const pages = async () => (await log(page)).filter((line) => line.startsWith("page"));
    ok("the first, and not the empty one before it", (await pages()).join() === "page /framed.html?view=form&tone=dark", await pages());
    // DOM-ready comes before `load`, which waits for a picture here.
    await page.route("**/slow.png", (route) => setTimeout(() => route.abort().catch(() => {}), 900));
    const early = await page.evaluate(async () => {
      const { iframe, bridge } = window.lab;
      let loaded = false;
      iframe.addEventListener("load", () => (loaded = true), { once: true });
      iframe.srcdoc = "<!doctype html><p>text<img src='/slow.png'>";
      const states = [];
      for (let i = 0; i < 60; i += 1) {
        await new Promise((next) => setTimeout(next, 10));
        if (bridge.page?.document.URL === "about:srcdoc") return { loaded, state: bridge.state, states };
        states.push(bridge.state);
      }
      return { never: true, states };
    });
    ok("at DOM-ready, before load", early.loaded === false && early.state === "ready" && early.states.includes("loading"), early);
    await pause(page, 1200);
    await page.evaluate(() => {
      window.lab.iframe.removeAttribute("srcdoc");
      window.lab.iframe.src = "./framed.html?view=talk";
    });
    await pause(page, 500);
    await (await inner(page)).evaluate(() => location.reload());
    await pause(page, 600);
    const all = await log(page);
    ok("each new address and each reload once, with the last one let go before", all.join("|") === ["page /framed.html?view=form&tone=dark", "page gone", "page srcdoc", "page gone", "page /framed.html?view=talk", "page gone", "page /framed.html?view=talk"].join("|"), all);
    // An empty iframe with an address given later, in another bridge.
    const later = await page.evaluate(async () => {
      const seen = [];
      const iframe = document.createElement("iframe");
      window.lab.phone.append(iframe);
      const bridge = window.lab.connectPage(iframe, window.lab.phone, { onPage: (w) => void seen.push(w.location.pathname) });
      const first = bridge.state;
      await new Promise((next) => setTimeout(next, 150));
      iframe.src = "./framed.html";
      await new Promise((next) => setTimeout(next, 700));
      const at = [first, ...seen, bridge.state];
      iframe.remove();
      await new Promise((next) => setTimeout(next, 200));
      at.push(bridge.page === null ? "gone" : "still there");
      bridge.destroy();
      bridge.destroy();
      return at;
    });
    ok("an iframe that gets its address later, and goes", later.join() === "loading,/framed.html,ready,gone", later);
    await done(page);
  },

  async "links that leave"() {
    const far = `${server.url.replace("127.0.0.1", "localhost")}/framed.html`;
    const page = await open();
    const frame = await inner(page);
    await frame.evaluate((href) => (document.getElementById("far").href = href), far);
    await frame.locator("#far").click();
    await pause(page, 400);
    ok("one to another origin is told and not loaded", (await log(page)).at(-1) === `leave ${far}` && page.frames()[1].url().startsWith(server.url), [await log(page), page.frames()[1].url()]);
    await frame.evaluate(() => document.getElementById("far").addEventListener("click", (event) => event.preventDefault()));
    const before = (await log(page)).length;
    await frame.locator("#far").click();
    await pause(page, 150);
    ok("one the page takes itself is the page's", (await log(page)).length === before);
    await frame.locator("#near").click();
    await pause(page, 500);
    ok("one that stays is loaded in the frame", page.frames()[1].url().includes("view=talk") && (await log(page)).at(-1).startsWith("page"), page.frames()[1].url());
    // Without `onLeave`: a tab.
    const other = await open("bare");
    await other.evaluate(() => window.lab.connectPage(window.lab.iframe, window.lab.phone));
    const second = await inner(other);
    await second.evaluate((href) => (document.getElementById("far").href = href), far);
    const popup = other.context().waitForEvent("page", { timeout: 3000 }).catch(() => null);
    await second.locator("#far").click();
    ok("without a taker it opens in a tab", (await popup) !== null && other.frames()[1].url().startsWith(server.url));
    await done(page);
    await done(other);
    // A `download` from another origin: what the browser makes of it by itself, and what the bridge does with it.
    for (const bare of [true, false]) {
      const get = await open(bare ? "bare" : "");
      await get.waitForFunction(() => window.lab.iframe.contentDocument?.getElementById("far"));
      const third = await inner(get);
      await third.evaluate((href) => {
        document.getElementById("far").href = href;
        document.getElementById("far").download = "";
      }, far);
      await third.locator("#far").click();
      await get.waitForTimeout(700);
      const at = get.frames()[1]?.url();
      if (bare) ok("a browser loads a download from another origin in the frame", at === far, at);
      else ok("so the bridge takes it for a link that leaves", at.startsWith(server.url) && (await log(get)).at(-1) === `leave ${far}`, [at, await log(get)]);
      await done(get);
    }
  },

  async "a page that fades"() {
    // Two pages of a site whose browser fades from one to the other, and a script that fades within one.
    const fades = (name, colour) => `<!doctype html><title>${name}</title><style>@view-transition{navigation:auto} body{background:${colour};font:24px sans-serif;height:1200px}</style>
      <h1>${name}</h1><a id="go" href="/fade-2.html">On</a><script>addEventListener("pagereveal",(event)=>{parent.revealed=Boolean(event.viewTransition)})</script>`;
    const pages = { "/fade-1.html": fades("One", "#fed"), "/fade-2.html": fades("Two", "#cde") };
    const can = await browser.newPage().then(async (page) => {
      const has = await page.evaluate(() => "onpageswap" in window && "startViewTransition" in document);
      await page.context().close();
      return has;
    });
    if (!can) return ok("(this browser has no fade between pages)", true);
    const crashes = engine === "firefox";
    /**
     * In a browser of its own: Firefox goes down as a whole where this isn't seen to. Says what `act` left on the phone, or
     * that there is no browser any more. Errors in the framed pages are failures by themselves.
     */
    const visit = async (query, act) => {
      const mine = await launch(engine);
      let gone = false;
      mine.on("disconnected", () => (gone = true));
      try {
        const page = await open(`src=/fade-1.html&${query}`, { width: 1100, from: mine, pages });
        page.on("crash", () => (gone = true));
        await page.waitForFunction(() => window.lab.bridge.state === "ready");
        await page.waitForTimeout(1800); // the body turns from the front to its angle
        if (query.includes("3d") && (await page.evaluate(() => window.lab.body.state.weight)) !== "3d") return NO_3D;
        await act(page);
        await page.waitForTimeout(1500);
        const at = await page.evaluate(() => [window.lab.iframe.contentDocument.querySelector("h1").textContent, window.revealed ?? null, window.told ?? null]);
        return gone ? "the browser has crashed" : at;
      } catch (error) {
        return gone || !mine.isConnected() ? "the browser has crashed" : String(error.message).slice(0, 200);
      } finally {
        await mine.close().catch(() => {});
      }
    };
    const follow = async (page) => {
      await page.evaluate(() => (window.revealed = null));
      await page.evaluate(() => window.lab.iframe.contentDocument.getElementById("go").click());
      // A machine without a graphics card takes its time for the pictures of it.
      await page.waitForFunction(() => window.revealed !== null, undefined, { timeout: 30_000 });
    };
    /** By the page's own script, as a router does it: what became of its call, and whether there was a picture. */
    const start = (page) =>
      page.evaluate(async () => {
        const doc = window.lab.iframe.contentDocument;
        const fade = doc.startViewTransition(() => (doc.querySelector("h1").textContent = "Three"));
        const ready = fade.ready.then(() => "faded", () => "at once");
        await fade.updateCallbackDone;
        await fade.finished;
        window.told = await ready;
      });

    const link = await visit("weight=3d", follow);
    if (link === NO_3D) return ok(NO_3D, true);
    ok("a link under the turned body: the next page is there, in Firefox without the fade", String(link) === `Two,${!crashes},`, link);
    const light = await visit("", follow);
    ok("in the light frame it fades in every browser", String(light) === "Two,true,", light);
    const script = await visit("weight=3d", start);
    ok("a fade by the page's own script: its change is made, in Firefox without the fade", String(script) === `Three,false,${crashes ? "at once" : "faded"}`, script);
    const own = await visit("", start);
    ok("in the light frame that fades too", String(own) === "Three,false,faded", own);
    const middle = await visit("", (page) =>
      page.evaluate(async () => {
        const doc = window.lab.iframe.contentDocument;
        const slow = doc.createElement("style");
        slow.textContent = "::view-transition-old(root),::view-transition-new(root){animation-duration:3s}";
        doc.head.append(slow);
        const fade = doc.startViewTransition(() => (doc.querySelector("h1").textContent = "Four"));
        await fade.ready;
        window.lab.body = window.lab.attachPhone3D(window.lab.phone, { pose: "angle" });
        await Promise.race([fade.finished.then(() => (window.told = "ended")), new Promise((next) => setTimeout(next, 700))]);
      }),
    );
    ok("a body that comes in the middle of a fade ends it, in Firefox", String(middle) === `Four,false,${crashes ? "ended" : ""}`, middle);
  },

  async "a page the browser brings back"() {
    const page = await open("wait=600");
    const read = () => page.evaluate(() => [window.lab.bridge.state, window.lab.phone.getAttribute("data-phone-sim-wait"), getComputedStyle(window.lab.iframe).visibility, window.lab.log.filter((line) => line.startsWith("page /")).length]);
    await pause(page, 1200);
    ok("it shows after its wait", (await read()).join() === "ready,,visible,1", await read());
    await page.evaluate(() => {
      const w = window.lab.iframe.contentWindow;
      w.dispatchEvent(new w.PageTransitionEvent("pagehide", { persisted: true }));
      window.between = window.lab.phone.hasAttribute("data-phone-sim-wait");
      w.dispatchEvent(new w.PageTransitionEvent("pageshow", { persisted: true }));
    });
    await pause(page, 1000);
    ok("told by its events: it is there again, and in sight", (await page.evaluate(() => window.between)) && (await read()).join() === "ready,,visible,2", await read());
    // By the browser itself, where it keeps pages for the way back; not all do under test.
    await page.evaluate(() => (window.mine = true));
    await page.goto(`${server.url}/framed.html?view=talk`);
    await page.goBack();
    await page.waitForTimeout(1200);
    const kept = await page.evaluate(() => window.mine === true);
    if (kept) await pause(page, 1000);
    ok(kept ? "and on the way back through the history" : "(this browser loads it anew on the way back)", !kept || (await read()).join() === "ready,,visible,3", kept ? await read() : "");
    await done(page);
  },

  async "let go of in the middle"() {
    // In a page that is the frame's children the field is in the very document that a keyboard without a page looks at.
    for (const act of ["end", "destroy"]) {
      const page = await open("bare&view=own");
      await page.evaluate(() => {
        const { attachKeyboard, phone } = window.lab;
        window.lab.keyboard = attachKeyboard(phone);
        window.lab.end = window.lab.keyboard.watch(document.querySelector(".page"));
      });
      await page.locator("#first").click();
      await pause(page);
      const was = await page.evaluate((act) => {
        const { keyboard, end, phone } = window.lab;
        const { open } = keyboard.state;
        const field = document.getElementById("first");
        field.blur();
        field.focus();
        if (act === "end") end();
        else keyboard.destroy();
        phone.setAttribute("orientation", "landscape");
        return open;
      }, act);
      await pause(page, 800);
      const at = await page.evaluate(() => [window.lab.keyboard.state.open, document.querySelector("[data-phone-sim-keyboard][data-open]") !== null, document.activeElement.id]);
      ok(`${act}(), with a look at the focus to come and a turn after it: it stays away`, was && at.join() === "false,false,first", [was, at]);
      await done(page);
    }
    const next = await open("bare&view=own");
    const taken = await next.evaluate(() => {
      const { attachKeyboard, phone } = window.lab;
      const own = document.querySelector(".page");
      const keyboard = (window.lab.keyboard = attachKeyboard(phone));
      document.getElementById("first").focus();
      keyboard.watch(own);
      const was = keyboard.state.open;
      // Who hears that the last watch ends destroys it, in the middle of the next one's beginning.
      phone.addEventListener("phone-sim-keyboard", () => keyboard.destroy(), { once: true });
      keyboard.watch(own);
      return [was, keyboard.state.open, keyboard.root.isConnected];
    });
    ok("destroyed while another watch begins: it doesn't open", taken.join() === "true,false,false", taken);
    await done(next);
    const start = async (view = "form") => {
      const page = await open(`bare&view=${view}`);
      await page.waitForFunction(() => window.lab.iframe.contentDocument?.querySelector("input"));
      await page.evaluate(() => {
        const { attachKeyboard, phone, iframe } = window.lab;
        window.lab.keyboard = attachKeyboard(phone);
        window.lab.end = window.lab.keyboard.watch(iframe.contentWindow);
      });
      return page;
    };
    const there = (page) => page.evaluate(() => [window.lab.keyboard.state.open, window.lab.phone.querySelector("[data-phone-sim-keyboard][data-open]") !== null]);

    const ended = await start();
    await focus(ended, "name");
    const before = await there(ended);
    await ended.evaluate(() => {
      window.lab.end();
      window.lab.phone.setAttribute("orientation", "landscape");
    });
    await pause(ended, 800);
    ok("a turn after the end of its watch doesn't bring it back", before.join() === "true,true" && (await there(ended)).join() === "false,false", [before, await there(ended)]);
    await done(ended);

    const gone = await start();
    await focus(gone, "name");
    await gone.evaluate(() => {
      const field = window.lab.iframe.contentDocument.getElementById("name");
      // A look at the focus is still to come when it is destroyed.
      field.blur();
      field.focus();
      window.lab.keyboard.destroy();
    });
    await gone.waitForTimeout(400);
    ok("nor a look at the focus that was still to come", (await there(gone)).join() === "false,false" && !(await gone.evaluate(() => window.lab.keyboard.root.isConnected)), await there(gone));
    await done(gone);

    const held = await start();
    await focus(held, "name");
    await held.keyboard.type("abcdefgh");
    await (await inner(held)).evaluate(() => {
      window.heard.length = 0;
      document.getElementById("name").addEventListener("input", () => window.parent.lab.keyboard.destroy(), { once: true });
    });
    await held.mouse.move(...(await keyAt(held, "back")));
    // The clock of the repeats: 420 ms, and then every 70.
    await held.evaluate(() => {
      window.repeats = [];
      const own = window.setTimeout.bind(window);
      window.setTimeout = (run, ms, ...more) => (ms === 420 || ms === 70 ? window.repeats.push(ms) : 0, own(run, ms, ...more));
    });
    await held.mouse.down();
    await held.waitForTimeout(1400);
    const strokes = (await heard(held)).filter((line) => line.startsWith("keydown"));
    const repeats = await held.evaluate(() => window.repeats);
    ok("and leaves no clock running", repeats.length === 0, repeats);
    await held.mouse.up();
    ok("a delete held down ends with it", strokes.length === 1 && (await (await inner(held)).evaluate(() => document.getElementById("name").value)) === "abcdefg", strokes);
    await done(held);

    for (const how of ["destroy", "end"]) {
      const page = await start();
      const from = await press(page, "find");
      const pushed = await look(page);
      const now = await page.evaluate((how) => {
        if (how === "end") window.lab.end();
        else window.lab.keyboard.destroy();
        return window.lab.iframe.contentDocument.scrollingElement.scrollTop;
      }, how);
      await pause(page);
      const scroll = await page.evaluate(() => window.lab.iframe.contentDocument.scrollingElement.scrollTop);
      ok(`${how}() while it is open gives back what was pushed`, pushed.scroll > from + 100 && near(scroll, from, 1) && (how === "end" || near(now, from, 1)), [from, pushed.scroll, now, scroll]);
      await done(page);
    }
    const stays = await start();
    await press(stays, "find");
    await stays.evaluate(() => (window.lab.iframe.contentDocument.scrollingElement.scrollTop += 80));
    const own = await stays.evaluate(() => {
      const el = window.lab.iframe.contentDocument.scrollingElement;
      const at = el.scrollTop;
      window.lab.keyboard.destroy();
      return [at, el.scrollTop];
    });
    ok("but not from where somebody has scrolled since", own[0] === own[1], own);
    await done(stays);
  },

  async "a password goes nowhere"() {
    const page = await open();
    await (await inner(page)).evaluate(() => (document.getElementById("pass").style.height = "760px")); // more than there is room for
    await page.evaluate(() => {
      window.written = [];
      new MutationObserver((changes) => {
        for (const { addedNodes, target } of changes) for (const node of [target, ...addedNodes]) window.written.push(node.textContent);
      }).observe(document, { subtree: true, childList: true, characterData: true });
    });
    await focus(page, "pass");
    await page.keyboard.type("Hunter2x");
    await tap(page, "a", "b");
    await pause(page);
    const { value, open: up } = await look(page, "pass");
    const written = await page.evaluate(() => window.written.filter((text) => /Hun|unt|2xa/.test(text)));
    ok("not into an element of the page outside, however tall its field", up && value === "Hunter2xab" && written.length === 0, [value, written.slice(0, 3)]);
    await done(page);
  },

  async "forms, and fields that change under a key"() {
    const page = await open();
    const frame = await inner(page);
    await frame.evaluate(() => {
      const form = document.createElement("form");
      form.innerHTML = '<input id="only" name="only"><input type="checkbox" checked><input type="range"><input type="hidden">';
      document.body.prepend(form);
      window.told = [];
      for (const type of ["change", "submit"]) form.addEventListener(type, () => window.told.push(type));
      form.addEventListener("submit", (event) => event.preventDefault());
    });
    const told = () => frame.evaluate(() => window.told.splice(0).join());
    await focus(page, "only");
    await tap(page, "a", "enter");
    ok("Enter sends a form of one line that has a box and a slider too", (await told()) === "change,submit" && (await look(page)).focus === "only");
    await tap(page, "enter");
    ok("a second Enter tells of no change", (await told()) === "submit");
    await frame.evaluate(() => document.activeElement.blur());
    await pause(page);
    ok("nor does the browser when the field is left", (await told()) === "");
    await focus(page, "only");
    await tap(page, "b");
    await frame.evaluate(() => document.activeElement.blur());
    await pause(page);
    ok("a new change is told, once", (await told()) === "change");

    await frame.evaluate(() => {
      const email = document.getElementById("email");
      email.maxLength = 3;
      email.value = "abc";
    });
    await focus(page, "email");
    await tap(page, "z");
    ok("a full address field takes no more", (await look(page, "email")).value === "abc", await look(page, "email"));
    await frame.evaluate(() => document.getElementById("email").select());
    await tap(page, "x");
    ok("but a letter in place of what is selected", (await look(page, "email")).value === "x", (await look(page, "email")).value);

    await frame.evaluate(() => {
      const own = document.execCommand;
      document.execCommand = () => ((document.execCommand = own), false);
      document.getElementById("email").value = "abc";
      document.getElementById("email").select();
    });
    await tap(page, "y");
    ok("also where the browser refuses the command", (await look(page, "email")).value === "y", (await look(page, "email")).value);

    // The browser's own `change` doesn't leave a shadow root.
    await frame.evaluate(() => {
      const root = document.getElementById("pair").shadowRoot;
      root.innerHTML = '<form><input id="deep"></form>';
      root.querySelector("form").addEventListener("submit", (event) => event.preventDefault());
      window.deep = [];
      root.querySelector("input").addEventListener("change", () => window.deep.push("change"));
      root.querySelector("input").focus();
    });
    await pause(page);
    await tap(page, "a", "enter");
    await frame.evaluate(() => document.getElementById("pair").shadowRoot.activeElement.blur());
    await pause(page);
    const deep = await frame.evaluate(() => window.deep);
    ok("a field in a shadow root hears of its change once too", deep.length === 1, deep);

    await focus(page, "name");
    await frame.evaluate(() => {
      const name = document.getElementById("name");
      name.addEventListener("beforeinput", () => (name.readOnly = true), { once: true });
    });
    await tap(page, "q");
    ok("a field closed by the page in the middle of a key is left alone", (await look(page, "name")).value === "", (await look(page, "name")).value);
    await done(page);
  },

  async "a page of another origin"() {
    const page = await open(`src=${encodeURIComponent(`${server.url.replace("127.0.0.1", "localhost")}/framed.html`)}`);
    await pause(page, 700);
    const state = () => page.evaluate(() => [window.lab.bridge.state, window.lab.bridge.page === null, window.lab.log.length, window.lab.keyboard.watch(window.lab.iframe.contentWindow)?.name ?? "", window.lab.keyboard.state.open]);
    ok("is foreign, and left alone", JSON.stringify((await state()).toSpliced(3, 1)) === '["foreign",true,1,false]' && (await log(page))[0] === "lost", [await state(), await log(page)]);
    await (await inner(page)).locator("#name").click();
    await pause(page, 300);
    ok("its fields open nothing", !(await page.evaluate(() => window.lab.keyboard.state.open)));
    await page.evaluate(() => (window.lab.iframe.src = "./framed.html"));
    await pause(page, 700);
    ok("one of ours after it is a page again", (await state())[0] === "ready", await state());
    await done(page);
  },

  async "a page that never comes, and one still at its scripts"() {
    const page = await open();
    let answer = null;
    const held = new Promise((next) => (answer = next));
    const html = (body) => ({ contentType: "text/html", body: `<!doctype html>${body}` });
    await page.route("**/never.html", async (route) => {
      await held;
      await route.fulfill(html("<p>late")).catch(() => {});
    });
    await page.route("**/modules.html", (route) => route.fulfill(html('<p>x<img src="/slow.png"><script type="module" src="/slow.js"></script>')));
    await page.route("**/slow.js", (route) => setTimeout(() => route.fulfill({ contentType: "text/javascript", body: "window.ran = true;" }).catch(() => {}), 500));
    await page.route("**/slow.png", (route) => setTimeout(() => route.abort().catch(() => {}), 1500));
    await page.evaluate(() => {
      window.seen = {};
      for (const [name, src] of [["never", "/never.html"], ["error", "http://127.0.0.1:1/"], ["refused", "http://127.0.0.1:59999/"], ["modules", "/modules.html"]]) {
        const iframe = document.createElement("iframe");
        // How often the bridge looks.
        const own = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentDocument").get;
        const mine = (window.seen[name] = { looks: 0, lost: 0, pages: [] });
        Object.defineProperty(iframe, "contentDocument", { get: () => ((mine.looks += 1), own.call(iframe)) });
        iframe.src = src;
        document.body.append(iframe);
        const bridge = window.lab.connectPage(iframe, window.lab.phone, { onPage: (w) => void mine.pages.push([w.ran === true, w.document.readyState]), onLost: () => (mine.lost += 1) });
        Object.defineProperty(mine, "state", { enumerable: true, get: () => bridge.state });
      }
    });
    const read = () => page.evaluate(() => JSON.parse(JSON.stringify(window.seen)));
    await pause(page, 3000);
    const early = await read();
    ok("a page is ready when its module scripts have run, and before its load", JSON.stringify(early.modules.pages) === '[[true,"interactive"]]', early.modules);
    ok("one on its way is waited for", early.never.state === "loading" && early.never.lost === 0, early.never);
    await pause(page, 7600);
    const lost = await read();
    ok("after 10 s it is given up and told once", lost.never.state === "foreign" && lost.never.lost === 1, lost.never);
    for (const [name, what] of [["error", "an address the browser refuses"], ["refused", "a server that isn't there"]]) ok(`so is ${what}`, lost[name].state === "foreign" && lost[name].lost === 1 && lost[name].pages.length === 0, lost[name]);
    await pause(page, 1000);
    const quiet = await read();
    ok("nobody looks any more", ["never", "error", "refused", "modules"].every((name) => quiet[name].looks === lost[name].looks), [lost, quiet]);
    answer();
    await pause(page, 1000);
    const late = await read();
    ok("and it is taken when it comes all the same", late.never.state === "ready" && late.never.pages.length === 1 && late.never.lost === 1, late.never);
    await done(page);
  },

  async "waiting"() {
    const page = await open("wait=700");
    const read = () => page.evaluate(() => [window.lab.phone.getAttribute("data-phone-sim-wait"), getComputedStyle(window.lab.iframe).visibility]);
    const at = await read();
    ok("the page is hidden at first", /^bridge-\d+$/.test(at[0]) && at[1] === "hidden", at);
    await page.evaluate(() => window.lab.phone.setAttribute("data-phone-sim-wait", `${window.lab.phone.getAttribute("data-phone-sim-wait")} another`));
    await pause(page, 1100);
    ok("for so long after its load, and only our own word goes", (await read()).join() === "another,hidden", await read());
    await page.evaluate(() => window.lab.phone.removeAttribute("data-phone-sim-wait"));
    await (await inner(page)).evaluate(() => location.reload());
    await page.waitForFunction(() => window.lab.phone.hasAttribute("data-phone-sim-wait"));
    await page.waitForFunction(() => window.lab.bridge.state === "ready");
    await (await inner(page)).evaluate(() => document.documentElement.setAttribute("data-phone-sim-ready", ""));
    await pause(page, 30);
    ok("a page that says it is ready shows at once", (await read()).join() === ",visible", await read());
    await done(page);
  },

  async "Escape in three steps"() {
    const page = await open();
    const frame = await inner(page);
    await focus(page, "name");
    ok("it is open", (await look(page)).open);
    await frame.evaluate(() => {
      window.keep = true;
      // Late and far out: the page may answer anywhere.
      window.addEventListener("keydown", (event) => event.key === "Escape" && window.keep && event.preventDefault());
    });
    await page.keyboard.press("Escape");
    await pause(page, 60);
    ok("first the page's", (await look(page)).open && !(await log(page)).includes("escape"));
    await frame.evaluate(() => (window.keep = false));
    await page.keyboard.press("Escape");
    await pause(page);
    const down = await look(page);
    ok("then the keyboard's, which leaves the focus", !down.open && !down.shown && down.focus === "name" && !(await log(page)).includes("escape"), down);
    await page.keyboard.press("Escape");
    await pause(page, 60);
    ok("then the site's", (await log(page)).at(-1) === "escape", await log(page));
    await focus(page, "name");
    ok("the next press in the field brings the keys back", (await look(page)).open);
    await frame.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", isComposing: true, bubbles: true })));
    await pause(page, 60);
    ok("a word being composed keeps the key", (await look(page)).open);
    await page.evaluate(() => window.lab.keyboard.hide());
    await frame.locator("#ask").click();
    await pause(page);
    await page.evaluate(() => window.lab.keyboard.hide());
    await pause(page);
    await page.keyboard.press("Escape");
    await pause(page, 60);
    const all = await frame.evaluate(() => document.getElementById("dialog").open);
    ok("a dialog that the browser closes has used it", !all && !(await look(page)).open && (await log(page)).filter((line) => line === "escape").length === 1, [all, await log(page)]);
    await done(page);
  },

  async "the push by scrolling"() {
    const page = await open();
    await focus(page, "name");
    const top = await look(page, "name");
    ok("a field that is in sight moves nothing", top.open && top.scroll === 0 && top.pan === 0, top);
    const frame = await inner(page);
    const from = await press(page, "find");
    const at = await look(page, "find");
    ok("the page scrolls until the field is 26 px above the keys", fits(at) && near(at.scroll - from, 780 - 602 + 26, 2) && at.pan === 0, [from, at]);
    ok("the height is told", at.says === "272px" && at.height === 272 && at.high === 272, at);
    await frame.evaluate(() => document.activeElement.blur());
    await pause(page);
    const back = await look(page);
    ok("and all of it is given back", !back.open && near(back.scroll, from, 1) && back.says === "" && back.height === 0, back);
    await press(page, "find");
    await page.mouse.move(500, 300);
    await page.mouse.wheel(0, 90);
    await pause(page, 400);
    const { scroll } = await look(page);
    await frame.evaluate(() => document.activeElement.blur());
    await pause(page);
    ok("who has scrolled since stays", scroll > at.scroll + 40 && near((await look(page)).scroll, scroll, 1), [at.scroll, scroll, (await look(page)).scroll]);
    // Up again, for a field that lies above the glass.
    await frame.evaluate(() => {
      document.scrollingElement.scrollTop = 500;
      document.getElementById("email").focus({ preventScroll: true });
    });
    await pause(page);
    const up = await look(page, "email");
    ok("a field above the glass comes down, clear of the clock", up.below > -1 && up.above >= 25, up);
    await done(page);
  },

  async "the push in a box, and by the pan"() {
    const page = await open("view=inner");
    await press(page, "f0", 0);
    const at = await look(page, "f0");
    ok("the box scrolls, the page can't, the phone shifts the rest", fits(at) && at.scroll === 0 && at.pan > 5 && at.box > 10, at);
    const inside = await (await inner(page)).evaluate(() => document.getElementById("f0").getBoundingClientRect().top - document.getElementById("box").getBoundingClientRect().top);
    ok("the box keeps the field inside itself", inside > -1, inside);
    await (await inner(page)).evaluate(() => document.activeElement.blur());
    await pause(page);
    const back = await look(page);
    ok("both are given back", back.pan === 0 && near(back.box, 0, 1) && (await page.evaluate(() => window.lab.phone.style.getPropertyValue("--phone-sim-pan"))) === "", back);
    await done(page);

    const talk = await open("view=talk");
    const scrolled = () => talk.evaluate(() => window.lab.iframe.contentDocument.querySelector(".talk").scrollTop);
    const before = await scrolled();
    await focus(talk, "line");
    const bar = await look(talk, "line");
    ok("a fixed bar is lifted by the pan alone", fits(bar) && bar.pan > 150 && bar.pan <= bar.height && (await scrolled()) === before, bar);
    const layer = await talk.evaluate(() => {
      const { phone } = window.lab;
      const [bar, cutout, glass] = ["[data-phone-sim-status-bar]", "[data-phone-sim-cutout]"].map((s) => phone.querySelector(s).getBoundingClientRect().top).concat(phone.getBoundingClientRect().top);
      return [bar - glass, cutout - glass];
    });
    ok("the clock and the cutout stay where they are", layer.every((y) => y >= 0 && y < 31), layer);
    await talk.keyboard.press("Escape");
    await pause(talk);
    ok("and comes down again", (await look(talk)).pan === 0);
    await done(talk);

    // One in a page that scrolls: scrolling wouldn't move it.
    const mixed = await open();
    await (await inner(mixed)).evaluate(() => {
      const bar = document.createElement("div");
      bar.className = "bar";
      bar.innerHTML = '<input id="fixed" aria-label="Fixed" />';
      document.body.append(bar);
      document.scrollingElement.scrollTop = 200;
      document.getElementById("fixed").focus({ preventScroll: true });
    });
    await pause(mixed);
    const fixed = await look(mixed, "fixed");
    ok("a fixed bar in a page that scrolls doesn't scroll it", fits(fixed) && fixed.scroll === 200 && fixed.pan > 100, fixed);
    await done(mixed);

    const form = await open();
    await (await inner(form)).locator("#ask").click();
    await pause(form);
    const dialog = await look(form, "answer");
    ok("a dialog at the foot too", dialog.open && fits(dialog) && dialog.pan > 60, dialog);
    await done(form);

    const none = await open("view=talk&push=none");
    await focus(none, "line");
    const still = await look(none, "line");
    ok('push: "none" moves nothing and tells the height', still.open && still.pan === 0 && still.says === "272px", still);
    await done(none);
  },

  async "nothing slips"() {
    /** Whatever is scrolled between the page and the window: nothing of it may be. */
    const slips = (page) =>
      page.evaluate(() => {
        const { iframe, phone, keyboard } = window.lab;
        const around = [phone.querySelector("[data-phone-sim-layer]"), keyboard.root];
        for (let el = iframe.isConnected ? iframe : document.querySelector(".page"); el; el = el.parentElement) around.push(el);
        return around.slice(0, 2).concat(around.slice(3)).filter((el) => el.scrollTop !== 0 || el.scrollLeft !== 0).map((el) => `${el.localName}#${el.id} ${el.scrollLeft} ${el.scrollTop}`).join();
      });
    for (const view of ["form", "talk", "form&contain", "own", "own&contain"]) {
      const page = await open(`view=${view}`);
      const own = view.startsWith("own");
      const where = own ? page : await inner(page);
      const [first, last] = own ? ["first", "third"] : view === "talk" ? ["line", "line"] : ["name", "own"];
      const reveal = () =>
        where.evaluate(
          ([first, last]) => {
            const all = [document.getElementById(first), document.getElementById(last), document.querySelector(".talk p:last-child"), document.querySelector(".talk p")];
            for (const el of all) for (const block of ["end", "start", "center"]) el?.scrollIntoView({ block });
          },
          [first, last],
        );
      const seen = [];
      const note = async (when) => {
        await reveal();
        const at = await slips(page);
        if (at !== "") seen.push(`${when}: ${at}`);
      };
      await note("before any keys");
      await where.locator(`#${first}`).click();
      await pause(page, 60);
      await note("on their way up");
      await pause(page);
      await note("open");
      const { open: was, pan } = await look(page);
      await page.keyboard.press("Escape");
      await pause(page, 60);
      await note("on their way down");
      await pause(page);
      await note("closed");
      for (let i = 0; i < 16; i += 1) {
        await page.keyboard.press("Tab");
        await pause(page, 50);
        const at = await slips(page);
        if (at !== "") seen.push(`Tab ${i}: ${at}`);
      }
      ok(`${view}: closed, open${pan > 0 ? ", panned" : ""} and by Tab, what is around the page stays`, was && seen.length === 0, [was, ...new Set(seen)]);
      await done(page);
    }
    // The frame by itself, without any keyboard.
    for (const view of ["form&bare", "form&bare&contain"]) {
      const page = await open(`view=${view}`);
      await page.waitForFunction(() => window.lab.iframe.contentDocument?.getElementById("own"));
      const at = await page.evaluate(() => {
        for (const id of ["own", "name"]) window.lab.iframe.contentDocument.getElementById(id).scrollIntoView({ block: "end" });
        const { phone } = window.lab;
        phone.scrollTop = 500;
        phone.scrollLeft = 500;
        return [phone.scrollTop, phone.scrollLeft];
      });
      ok(`${view}: the frame alone can't be scrolled`, at.join() === "0,0", at);
      await done(page);
    }
  },

  async "a contained page"() {
    const page = await open("view=talk&contain");
    await focus(page, "line");
    const at = await look(page, "line");
    const end = await page.evaluate(() => window.lab.keyboard.root.getBoundingClientRect().top - window.lab.iframe.getBoundingClientRect().bottom);
    ok("is shifted until its own end lies on the keys, and no further", near(end, 0, 1) && near(at.above, 8, 1.5) && at.pan > 100, [end, at]);
    const clip = await page.evaluate(() => getComputedStyle(window.lab.iframe).clipPath);
    ok("and cut off at its own top, not drawn under the clock", near(Number.parseFloat(clip.match(/inset\(([\d.]+)/)?.[1]), at.pan, 1), clip);
    await done(page);
  },

  async "the caret in a tall field"() {
    const page = await open();
    const frame = await inner(page);
    const from = await frame.evaluate(() => {
      const long = document.getElementById("long");
      long.value = `${"A line that is long enough to be broken into two or more of them by the field. ".repeat(6)}\n${"line\n".repeat(9)}last`;
      long.focus({ preventScroll: true });
      long.setSelectionRange(long.value.length, long.value.length);
      // The text ends below the keys to come.
      document.scrollingElement.scrollTop += long.getBoundingClientRect().top - 160;
      return document.scrollingElement.scrollTop;
    });
    await pause(page);
    await tap(page, "a");
    await pause(page);
    const line = () =>
      page.evaluate(() => {
        // The caret's line in a copy of the field in its own page.
        const { iframe, phone, keyboard } = window.lab;
        const doc = iframe.contentDocument;
        const long = doc.getElementById("long");
        const css = doc.defaultView.getComputedStyle(long);
        const copy = doc.createElement("div");
        for (const name of css) copy.style.setProperty(name, css.getPropertyValue(name));
        copy.style.cssText += `;position:absolute;left:0;top:0;height:auto;overflow:visible;visibility:hidden;width:${css.width}`;
        const mark = doc.createElement("i");
        mark.textContent = "|";
        copy.append(long.value.slice(0, long.selectionEnd), mark);
        doc.body.append(copy);
        const bottom = long.getBoundingClientRect().top + mark.getBoundingClientRect().bottom - copy.getBoundingClientRect().top - long.scrollTop;
        copy.remove();
        const pan = Number.parseFloat(phone.style.getPropertyValue("--phone-sim-pan")) || 0;
        return keyboard.root.offsetTop - (bottom - pan);
      });
    ok("its line is above the keys", near(await line(), 26, 6) && (await look(page)).scroll > from, [await line(), from]);
    const { scroll } = await look(page);
    await tap(page, "enter", "enter", "enter");
    await pause(page);
    ok("and typing on pushes again", (await look(page)).scroll > scroll + 40 && near(await line(), 26, 6), [scroll, (await look(page)).scroll, await line()]);
    await done(page);
  },

  async "the page goes while the keys are up"() {
    const page = await open("view=talk");
    const run = async (name, act) => {
      await focus(page, "line");
      const { open: was, pan } = await look(page);
      await act();
      await page.waitForFunction(() => !window.lab.keyboard.state.open, null, { timeout: 1500 }).catch(() => {});
      await pause(page, 700);
      const at = await page.evaluate(() => [window.lab.keyboard.state.open, window.lab.phone.style.getPropertyValue("--phone-sim-pan"), getComputedStyle(window.lab.keyboard.root).visibility]);
      ok(`${name}: the keys go, and the shift`, was && pan > 100 && at.join() === "false,,hidden", [was, pan, at]);
    };
    await run("reloaded", async () => (await inner(page)).evaluate(() => location.reload()));
    await run("another address", () => page.evaluate(() => (window.lab.iframe.src = "./framed.html?view=talk&two")));
    await run("removed", () => page.evaluate(() => window.lab.iframe.remove()));
    const over = await page.evaluate(() => {
      const { keyboard, bridge, phone } = window.lab;
      const state = [bridge.page, bridge.state];
      keyboard.destroy();
      keyboard.destroy();
      bridge.destroy();
      bridge.destroy();
      return [...state, phone.querySelector("[data-phone-sim-keyboard]"), phone.getAttribute("data-phone-sim-wait"), keyboard.state.open];
    });
    ok("destroy() twice, after the iframe has gone", over.join() === ",loading,,,false", over);
    await done(page);
    // Without a bridge, which would end the watch itself.
    const alone = await open("bare&view=talk");
    await alone.waitForFunction(() => window.lab.iframe.contentDocument?.getElementById("line"));
    await alone.evaluate(() => {
      window.lab.keyboard = window.lab.attachKeyboard(window.lab.phone);
      window.lab.keyboard.watch(window.lab.iframe.contentWindow);
    });
    await focus(alone, "line");
    const { open: was } = await look(alone);
    await alone.evaluate(() => window.lab.iframe.contentWindow.location.reload());
    await pause(alone, 700);
    const left = await alone.evaluate(() => [window.lab.keyboard.state.open, window.lab.phone.style.getPropertyValue("--phone-sim-pan")]);
    ok("a keyboard without a bridge lets go of a page that is left", was && left.join() === "false,", [was, left]);
    await done(alone);
  },

  async "the field goes while the keys are up"() {
    const page = await open();
    const frame = await inner(page);
    const run = async (name, id, act) => {
      await frame.evaluate((id) => {
        document.activeElement.blur();
        document.scrollingElement.scrollTop = 0;
        document.getElementById(id).focus();
      }, id);
      await pause(page);
      const was = await look(page);
      await frame.evaluate(act);
      await pause(page, 120);
      const now = await look(page);
      await pause(page);
      ok(`${name}: they go at once and push nothing back`, was.open && !now.open && near((await look(page)).scroll, was.scroll, 1), [was, now, (await look(page)).scroll]);
    };
    await run("taken out", "tel", () => document.getElementById("tel").remove());
    await run("read only", "pin", () => (document.getElementById("pin").readOnly = true));
    await run("disabled with its group", "site", () => {
      const set = document.createElement("fieldset");
      set.id = "set";
      document.getElementById("site").disabled = true;
    });
    await run("hidden", "find", () => (document.getElementById("find").style.display = "none"));
    await frame.evaluate(() => document.getElementById("still").focus());
    await pause(page, 100);
    ok("a read-only field opens nothing", !(await look(page)).open);
    await frame.evaluate(() => document.getElementById("own").focus());
    await pause(page, 100);
    ok('nor one with inputmode="none"', !(await look(page)).open);
    await done(page);
  },

  async "a page as the frame's children"() {
    const page = await open("view=own");
    await page.locator("#third").click();
    await pause(page);
    const at = await look(page, "third");
    /** Between the page's end and the keys, in the phone's px. */
    const gap = (page) => page.evaluate(() => (window.lab.keyboard.root.getBoundingClientRect().top - document.querySelector(".page").getBoundingClientRect().bottom) / (window.lab.phone.getBoundingClientRect().height / window.lab.phone.offsetHeight));
    // The page ends 24 px below this field, and scrolls only a part of the way.
    ok("opens, pushes and tells the frame", at.open && at.says === "272px" && at.scroll > 100, at);
    ok("its end lies on the keys, with no strip between them", near(at.above, 24, 1) && near(await gap(page), 0, 1), [at.above, await gap(page)]);
    await tap(page, "h", "i");
    ok("and types", (await look(page, "third")).value === "Hi", await look(page, "third"));
    const site = await page.evaluate(() => document.scrollingElement.scrollTop);
    ok("the site around it doesn't scroll", site === 0, site);
    await page.keyboard.press("Escape");
    await pause(page);
    const down = await look(page, "third");
    ok("Escape puts it down here too, and all is given back", !down.open && down.focus === "third" && down.pan === 0 && down.says === "", down);
    await done(page);
    const small = await open("view=own", { width: 420, height: 560 });
    await small.locator("#third").click();
    await pause(small);
    const less = await look(small, "third");
    ok("in a phone drawn smaller as well", near(less.above, 24, 1) && near(await gap(small), 0, 1), less);
    // One whose page goes on below it has its 26 px, by the scale of the frame.
    await small.locator("#third").evaluate((el) => (el.parentElement.style.paddingBottom = "400px"));
    await small.evaluate(() => window.lab.keyboard.hide());
    await pause(small);
    await small.evaluate(() => {
      document.querySelector(".page").scrollTop = 350;
      document.getElementById("second").focus({ preventScroll: true });
      document.getElementById("third").focus({ preventScroll: true });
    });
    await pause(small);
    const more = await look(small, "third");
    ok("and 26 px where the page goes on", fits(more) && more.pan === 0, more);
    await done(small);
  },

  async "a real touch opens nothing"() {
    // A laptop with a touch screen: it has a mouse too, which this browser would not say.
    const page = await open("", { touch: true, both: true });
    const box = await (await inner(page)).locator("#name").boundingBox();
    await page.touchscreen.tap(box.x + 40, box.y + 20);
    await pause(page, 300);
    const at = await look(page);
    ok("the field has the focus and no keys come", at.focus === "name" && !at.open, at);
    await (await inner(page)).evaluate(() => document.activeElement.blur());
    await focus(page, "name");
    ok("the mouse still brings them", (await look(page)).open);
    await done(page);
    const only = await open("", { touch: true });
    const fine = await only.evaluate(() => matchMedia("(any-pointer: fine)").matches);
    await focus(only, "name");
    ok("without any mouse nothing does", fine || !(await look(only)).open, fine);
    await done(only);
  },

  async "without motion"() {
    const page = await open("view=talk", { reducedMotion: "reduce" });
    await (await inner(page)).locator("#line").click();
    await pause(page, 60);
    const at = await look(page, "line");
    ok("the keys and the push are there at once", at.shown && fits(at), at);
    await page.keyboard.press("Escape");
    await pause(page, 60);
    const gone = await look(page, "line");
    ok("and gone at once", !gone.shown && gone.pan === 0, gone);
    await done(page);
  },

  async "on a slow machine"() {
    const page = await open("view=talk");
    const [up, down] = await page.evaluate(async () => {
      const { phone, iframe, keyboard } = window.lab;
      const doc = iframe.contentDocument;
      const frame = () => new Promise((next) => requestAnimationFrame(next));
      // Every picture takes 70 ms.
      const slow = () => {
        const until = performance.now() + 70;
        while (performance.now() < until);
        requestAnimationFrame(slow);
      };
      requestAnimationFrame(slow);
      for (let i = 0; i < 5; i += 1) await frame();
      /** Does something, and follows the shift picture by picture until it has stood still for a second. */
      const follow = async (act) => {
        const seen = [];
        const start = performance.now();
        act();
        let last = -1;
        let moved = start;
        while (performance.now() < moved + 1000) {
          await frame();
          const pan = Number.parseFloat(phone.style.getPropertyValue("--phone-sim-pan")) || 0;
          if (pan !== last) {
            moved = performance.now();
            seen.push(Math.round(pan));
          }
          last = pan;
        }
        const { top } = keyboard.root.getBoundingClientRect();
        const { bottom } = doc.getElementById("line").getBoundingClientRect();
        return {
          seen,
          took: Math.round(moved - start),
          above: top - iframe.getBoundingClientRect().top - bottom,
          says: doc.documentElement.style.getPropertyValue("--phone-sim-keyboard-height"),
          pan: phone.style.getPropertyValue("--phone-sim-pan"),
          shown: getComputedStyle(keyboard.root).visibility,
        };
      };
      return [await follow(() => doc.getElementById("line").focus()), await follow(() => doc.activeElement.blur())];
    });
    ok("a few pictures are all there is", up.seen.length < 15 && down.seen.length < 15, [up, down]);
    ok("the push comes to its end all the same", near(up.above, 26, 1.5) && up.says === "272px" && up.shown === "visible", up);
    ok("and so does the way back, down to the last px", down.pan === "" && down.says === "" && down.shown === "hidden", down);
    ok("in the time it has, and a picture or two", up.took < 900 && down.took < 900, [up, down]);
    await done(page);
  },

  async "the slide"() {
    const page = await open("view=talk");
    const frames = await page.evaluate(async () => {
      const { phone, iframe, keyboard } = window.lab;
      const seen = [];
      iframe.contentDocument.getElementById("line").focus();
      const start = performance.now();
      while (performance.now() - start < 600) {
        await new Promise((next) => requestAnimationFrame(next));
        const root = keyboard.root;
        if (!keyboard.state.open) continue;
        const slide = 1 - Math.max(0, Number.parseFloat(getComputedStyle(root).translate.split(" ")[1] ?? 0)) / (1.02 * (getComputedStyle(root).translate.includes("%") ? 100 / 1.02 / 1 : root.offsetHeight));
        seen.push([slide, Number.parseFloat(phone.style.getPropertyValue("--phone-sim-pan")) || 0]);
      }
      return seen;
    });
    const goal = frames.at(-1)[1];
    const parts = frames.map(([slide, pan]) => [slide, pan / goal]);
    // The browser may begin one of the two movements a picture before the other.
    const apart = parts.filter(([, pan], i) => pan > 0.05 && pan < 0.95 && (pan < (parts[i - 1] ?? [0])[0] - 0.05 || pan > (parts[i + 1] ?? [1])[0] + 0.05));
    ok("the page moves with the keys, picture by picture", parts.filter(([, pan]) => pan > 0.05 && pan < 0.95).length >= 3 && apart.length === 0,parts.slice(0, 14).map((p) => p.map((v) => v.toFixed(2)).join("/")));
    await done(page);
  },

  async "typing"() {
    const page = await open();
    const type = async (id, keys) => {
      await focus(page, id);
      await heard(page);
      await tap(page, ...keys);
      const at = await look(page, id);
      return { ...at, heard: await heard(page) };
    };
    const name = await type("name", ["h", "i", " ", "u"]);
    ok("letters, the first one a capital", name.value === "Hi u", name.value);
    ok("each as a page hears it from a browser, with one beforeinput", name.heard.slice(0, 4).join("|") === "keydown H KeyH 72|beforeinput insertText H|input insertText H|keyup H KeyH 72" && name.heard.length === 16, name.heard);
    ok("the focus stays in the field", name.focus === "name", name.focus);
    await tap(page, "back");
    ok("delete", (await look(page, "name")).value === "Hi " && (await heard(page)).join("|") === "keydown Backspace Backspace 8|beforeinput deleteContentBackward |input deleteContentBackward |keyup Backspace Backspace 8", await look(page, "name"));
    await (await inner(page)).evaluate(() => document.execCommand("undo"));
    ok("undo works", (await look(page, "name")).value !== "Hi ", (await look(page, "name")).value);
    await (await inner(page)).evaluate(() => {
      window.stop = (event) => event.preventDefault();
      document.addEventListener("beforeinput", window.stop);
    });
    const before = (await look(page, "name")).value;
    await tap(page, "x");
    ok("a page that cancels beforeinput keeps its text", (await look(page, "name")).value === before);
    await (await inner(page)).evaluate(() => {
      document.removeEventListener("beforeinput", window.stop);
      document.addEventListener("keydown", window.stop);
    });
    await tap(page, "x");
    ok("and one that cancels keydown", (await look(page, "name")).value === before);
    await (await inner(page)).evaluate(() => document.removeEventListener("keydown", window.stop));

    const code = await type("code", ["a", "b", "c", "d"]);
    ok("maxlength holds, and capitals by autocapitalize", code.value === "ABC", code);
    const count = await type("count", ["-", "1", ".", "5", "0", "back"]);
    ok('type="number": a pad with a point and a minus', count.page === "pad" && count.value === "-1.5", count);
    const email = await type("email", ["m", "@", "n", ".", "o"]);
    ok("an address, with its own keys and no capital", email.value === "m@n.o", email);
    const pin = await type("pin", ["1", "0"]);
    ok("inputmode before type", pin.page === "pad" && pin.value === "10", pin);
    const pass = await type("pass", ["a", "b"]);
    ok("a password", pass.value === "ab", pass.value);
    const note = await type("note", ["a", "enter", "b", "enter", "c"]);
    ok("a new line in a textarea", note.value === "A\nB\nC" && note.heard.includes("beforeinput insertLineBreak "), note);
    const rich = await type("rich", ["a", "enter", "b"]);
    const text = await (await inner(page)).evaluate(() => document.getElementById("rich").innerText.trim().replace(/\n+/g, "/"));
    ok("a new paragraph in editable content", text === "A/B" && rich.heard.filter((line) => line.startsWith("beforeinput")).join("|") === "beforeinput insertText A|beforeinput insertParagraph |beforeinput insertText B", rich);
    // Refused.
    await (await inner(page)).evaluate(() => (document.execCommand = () => false));
    const hand = await type("site", ["a", "/", "back"]);
    ok("where the browser refuses the command it types by hand", hand.value === "a" && hand.heard.filter((line) => line.startsWith("input")).length === 3, hand);
    const byHand = await type("tel", ["1", "2"]);
    ok("in every kind of field", byHand.value === "12", byHand.value);
    await done(page);
  },

  async "Enter"() {
    const page = await open();
    await focus(page, "name");
    await tap(page, "a");
    await heard(page);
    await tap(page, "enter");
    const sent = await heard(page);
    ok("sends the form by its button, after change, and stays", sent.join("|") === "keydown Enter Enter 13|change|submit send|keyup Enter Enter 13" && (await look(page)).focus === "name" && (await look(page)).enter === "go", [sent, await look(page)]);
    // Not every browser has the property: here none has.
    const has = await (await inner(page)).evaluate(() => {
      const before = "enterKeyHint" in document.body;
      delete HTMLElement.prototype.enterKeyHint;
      return [before, "enterKeyHint" in document.body];
    });
    await focus(page, "last");
    ok("the word of enterkeyhint", (await look(page)).enter === "done" && has[1] === false, [has, (await look(page)).enter]);
    await tap(page, "enter");
    await pause(page);
    ok('"done" sends and leaves', (await heard(page)).includes("submit send") && !(await look(page)).open, await look(page));
    await (await inner(page)).locator("#ask").click();
    await pause(page);
    await tap(page, "enter");
    await pause(page);
    ok("with nothing to send it leaves", !(await look(page)).open);
    await done(page);
    const talk = await open("view=talk");
    await focus(talk, "line");
    await (await inner(talk)).evaluate(() => document.addEventListener("keydown", (event) => event.key === "Enter" && event.preventDefault()));
    await tap(talk, "o", "k", "enter");
    ok("a page that takes Enter itself keeps the field", (await look(talk)).open && (await look(talk)).enter === "send", await look(talk));
    await done(talk);
  },

  async "the keys under a hand"() {
    const page = await open();
    await focus(page, "email");
    const boxes = () => page.evaluate(() => [...window.lab.keyboard.root.querySelectorAll("[data-k]")].map((el) => el.getBoundingClientRect()).map(({ x, y, width, height }) => [x, y, width, height]));
    const rest = await boxes();
    const moved = (now) => Math.max(...now.flatMap((box, i) => box.map((v, k) => Math.abs(v - rest[i][k]))));
    const [x, y] = await keyAt(page, "g");
    const [hx] = await keyAt(page, "h");
    await page.mouse.move(x, y);
    await page.mouse.down();
    ok("no key moves under a press", moved(await boxes()) < 0.5, moved(await boxes()));
    ok("the pressed one is lit", (await page.evaluate(() => window.lab.keyboard.root.querySelector("[data-down]")?.dataset.k)) === "g");
    await page.mouse.move(hx, y, { steps: 4 });
    ok("nothing is typed before the finger lifts", (await look(page, "email")).value === "");
    await page.mouse.up();
    ok("and it may slide to the next key", (await look(page, "email")).value === "h", (await look(page, "email")).value);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 400, { steps: 4 });
    await page.mouse.up();
    ok("let go off the keys it types nothing", (await look(page, "email")).value === "h", (await look(page, "email")).value);
    await tap(page, "shift");
    ok("shift: one capital, and no key moves", (await look(page)).caps === "once" && moved(await boxes()) < 0.5);
    await tap(page, "a", "b");
    ok("then small again", (await look(page, "email")).value === "hAb", (await look(page, "email")).value);
    await tap(page, "shift", "shift", "c", "d", "shift", "e");
    ok("twice: capitals until the next tap", (await look(page, "email")).value === "hAbCDe", (await look(page, "email")).value);
    await tap(page, "numbers");
    await tap(page, "4");
    await tap(page, "symbols");
    await tap(page, "€");
    await tap(page, "numbers", "letters");
    ok("numbers and symbols, and back to the letters", (await look(page, "email")).page === "letters" && (await look(page, "email")).value === "hAbCDe4€", await look(page, "email"));
    const at = await keyAt(page, "back");
    await page.mouse.move(...at);
    await page.mouse.down();
    await pause(page, 1300);
    await page.mouse.up();
    ok("delete held down goes on", (await look(page, "email")).value === "", (await look(page, "email")).value);
    ok("the focus never left", (await look(page)).focus === "email");
    await done(page);
  },

  async "the real keyboard, and a password"() {
    const page = await open();
    const lit = () => page.evaluate(() => [...window.lab.keyboard.root.querySelectorAll("[data-down]")].map((el) => el.dataset.k).join());
    await focus(page, "email");
    // Written down by the page itself: a question from outside may come before the light, or after it.
    await page.evaluate(() => {
      window.lights = [];
      new MutationObserver((changes) => {
        for (const { target } of changes) window.lights.push([target.dataset.k, target.hasAttribute("data-down"), performance.now()]);
      }).observe(window.lab.keyboard.root, { subtree: true, attributeFilter: ["data-down"] });
    });
    await page.keyboard.down("k");
    await page.keyboard.up("k");
    await page.waitForFunction(() => window.lights.length >= 2, null, { timeout: 5000 }).catch(() => {});
    const [on, off, ...more] = await page.evaluate(() => window.lights);
    ok("a key of the real keyboard lights the one on the glass", on?.[0] === "k" && on[1] === true, on);
    ok("for a moment", off?.[0] === "k" && off[1] === false && off[2] - on[2] > 100 && off[2] - on[2] < 1500 && more.length === 0, [on, off, more]);
    const { value } = await look(page, "email");
    ok("and types once", value === "k", value);
    await focus(page, "pass");
    await page.keyboard.down("k");
    ok("not in a password", (await lit()) === "", await lit());
    await page.keyboard.up("k");
    const [x, y] = await keyAt(page, "g");
    await page.mouse.move(x, y);
    await page.mouse.down();
    ok("nor a pressed one", (await lit()) === "", await lit());
    await page.mouse.up();
    ok("and it is typed all the same", (await look(page, "pass")).value === "kg", (await look(page, "pass")).value);
    await (await inner(page)).evaluate(() => document.getElementById("pass").dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })));
    await tap(page, "a");
    ok("while a word is composed the keys rest", (await look(page, "pass")).value === "kg", (await look(page, "pass")).value);
    await done(page);
  },

  async "on its side"() {
    const page = await open("hold=side");
    await focus(page, "name");
    const at = await look(page, "name");
    ok("rows get lower and the page keeps its 120 px", at.open && at.glass - at.height >= 120 && at.height < 272 && at.above > 25, at);
    const clear = await page.evaluate(() => {
      const { phone, keyboard } = window.lab;
      const cutout = phone.querySelector("[data-phone-sim-cutout]").getBoundingClientRect();
      const keys = [...keyboard.root.querySelectorAll("[data-phone-sim-key=cap]")].map((el) => el.getBoundingClientRect());
      return [Math.min(...keys.map((key) => key.left)) - cutout.right, phone.getBoundingClientRect().right - Math.max(...keys.map((key) => key.right)), Math.min(...keys.map((key) => key.height))];
    });
    ok("the keys keep clear of the cutout, and are high enough to hit", clear[0] > 0 && clear[1] > 40 && clear[2] > 24, clear);
    await done(page);
    // A glass so low that 120 px are more than its half.
    const low = await open("hold=side&preset=iphone-se");
    await low.evaluate(() => {
      window.lab.phone.setAttribute("fit", "contain");
      window.lab.phone.parentElement.style.cssText = "display:block;width:700px;height:215px;flex:none";
    });
    await pause(low, 700);
    await focus(low, "name");
    const left = await look(low, "name");
    ok("a very low one too", left.glass < 220 && left.glass - left.height >= 119, left);
    await done(low);
  },

  async "a turn while the keys are up"() {
    const page = await open();
    await focus(page, "pin");
    const before = await look(page, "pin");
    await page.evaluate(() => {
      window.told = [];
      window.lab.phone.addEventListener("phone-sim-keyboard", (event) => window.told.push(event.detail.height));
      window.lab.phone.setAttribute("orientation", "landscape");
      window.at = window.lab.keyboard.state.height;
    });
    const first = await page.evaluate(() => [window.at, window.told.length]);
    await pause(page, 1300);
    const side = await look(page, "pin");
    ok("the new height is known with the event", first[0] === side.height && first[1] === 1 && side.height < before.height, [first, side.height]);
    ok("the field is in sight again", side.open && side.above > 24 && side.below > -1, side);
    const talk = await open("view=talk");
    await focus(talk, "line");
    for (const orientation of ["landscape", "portrait"]) {
      await talk.evaluate((orientation) => window.lab.phone.setAttribute("orientation", orientation), orientation);
      await pause(talk, 1300);
      const at = await look(talk, "line");
      ok(`${orientation}: as far as the new shape needs, whatever the last one needed`, fits(at) && at.pan > 50, at);
    }
    await done(talk);
    await page.evaluate(() => window.lab.phone.setAttribute("orientation", "portrait"));
    await pause(page, 1300);
    const again = await look(page, "pin");
    ok("and back", again.above > 24 && again.below > -1 && again.height === 272, again);
    await page.evaluate(() => window.lab.phone.setAttribute("active", "false"));
    await pause(page, 80);
    const off = await page.evaluate(() => [window.lab.keyboard.state.open, window.lab.keyboard.root.isConnected]);
    ok("a frame that is turned off has no keys", off[0] === false, off);
    await page.evaluate(() => window.lab.phone.setAttribute("active", "true"));
    await pause(page, 700);
    ok("turned on again it has", (await look(page)).open && (await look(page)).shown, await look(page));
    await done(page);
  },

  async "a folded phone"() {
    const page = await open("preset=iphone-duo", { width: 1100 });
    await page.evaluate(() => window.lab.phone.setAttribute("fold", "110"));
    await pause(page, 800);
    await focus(page, "name");
    const halves = await page.evaluate(() => {
      const { phone, keyboard, iframe } = window.lab;
      const [k, i, p] = [keyboard.root, iframe, phone].map((el) => el.getBoundingClientRect());
      return [k.left - i.left, k.right - i.right, k.width / p.width];
    });
    ok("the keys lie over the page's own half", near(halves[0], 0, 1) && near(halves[1], 0, 1) && halves[2] < 0.55, halves);
    await done(page);
  },

  async "a shadow root"() {
    const page = await open();
    const at = (id) => (page) => page.evaluate((id) => window.lab.iframe.contentDocument.getElementById("pair").shadowRoot.getElementById(id).focus(), id);
    await at("one")(page);
    await pause(page);
    const one = await look(page, "one");
    ok("a field in one opens the keys", one.open && one.page === "letters" && fits(one), one);
    await tap(page, "a");
    await at("two")(page);
    await pause(page);
    const two = await look(page, "two");
    ok("and the next one there gets its own", two.page === "pad" && (await look(page, "one")).value === "A", two);
    await page.evaluate(() => window.lab.iframe.contentDocument.getElementById("pair").shadowRoot.activeElement.blur());
    await pause(page);
    ok("none of them, none", !(await look(page)).open);
    await done(page);
  },

  async "the mouse as a finger"() {
    const page = await open("finger");
    // Beside the field, where the finger takes the press; one in the field itself stays the mouse's.
    await (await inner(page)).locator("h1").click();
    await (await inner(page)).evaluate(() => document.getElementById("email").focus());
    await pause(page);
    ok("a made finger is no real one: the keys come", (await look(page)).open && (await look(page)).focus === "email", await look(page));
    await tap(page, "a", "b", "back");
    ok("and types on the keys", (await look(page, "email")).value === "a", (await look(page, "email")).value);
    const [x, y] = await keyAt(page, "g");
    const [hx] = await keyAt(page, "h");
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(hx, y, { steps: 6 });
    await page.mouse.up();
    ok("sliding too", (await look(page, "email")).value === "ah" && (await look(page)).focus === "email", await look(page, "email"));
    // These draw other keys as they are let go of, so the pressed one is gone before the tap has ended.
    for (const [k, comes] of [["numbers", "numbers"], [" ", "letters"], ["numbers", "numbers"], ["letters", "letters"]]) {
      await tap(page, k);
      await pause(page);
      const at = await look(page);
      ok(`a key that draws other keys (${k.trim() || "space"}): the keys stay, and the field keeps the focus`, at.open && at.focus === "email" && at.page === comes, at);
    }
    await done(page);
  },

  async "attached late, and taken away"() {
    const page = await open("bare");
    await page.waitForFunction(() => window.lab.iframe.contentDocument?.getElementById("name"));
    await (await inner(page)).locator("#name").click();
    const at = await page.evaluate(() => {
      Object.assign(window.lab, window.lab.attach());
      return [window.lab.keyboard.state.open, window.lab.bridge.state];
    });
    ok("it looks at once at the field that has the focus", at.join() === "true,ready", at);
    await pause(page);
    const left = await page.evaluate(() => {
      const { phone, iframe, keyboard, bridge } = window.lab;
      keyboard.destroy();
      bridge.destroy();
      keyboard.destroy();
      bridge.destroy();
      const html = iframe.contentDocument.documentElement;
      return [phone.querySelector("[data-phone-sim-keyboard]"), [...phone.style].filter((name) => /pan|keyboard/.test(name)).join(), html.style.cssText, [...html.attributes].map(({ name }) => name).filter((name) => name.startsWith("data-phone-sim")).join()];
    });
    ok("destroy() leaves nothing behind", left.join("") === "", left);
    await page.keyboard.press("Escape");
    await (await inner(page)).locator("#email").click();
    await pause(page, 100);
    ok("and hears nothing more", (await log(page)).filter((line) => line === "escape").length === 0 && !(await look(page)).open, await log(page));
    await done(page);
  },

  async "in 3D"() {
    const page = await open("view=own&weight=3d", { width: 1100 });
    if (await page.evaluate(() => window.lab.body.state.weight !== "3d")) {
      ok(NO_3D, true);
      return done(page);
    }
    await page.evaluate(() => window.lab.body.set({ pose: { yaw: -28, pitch: 24 } }));
    await pause(page, 1800);
    await page.evaluate(() => {
      const third = document.getElementById("third");
      third.parentElement.style.paddingBottom = "400px"; // the page goes on below it
      const own = document.querySelector(".page");
      own.style.position = "relative"; // so that the point put into it below scrolls with it
      own.scrollTop = 350;
      third.focus({ preventScroll: true });
    });
    await pause(page, 700);
    await tap(page, "o", "k");
    ok("the keys on a turned glass", (await look(page, "third")).value === "Ok", (await look(page, "third")).value);
    const room = await page.evaluate(() => {
      const { keyboard, body } = window.lab;
      // A point at the middle of the field's lower edge: the box around a tilted field says less.
      const field = document.getElementById("third");
      const point = document.createElement("i");
      point.style.cssText = `position:absolute;width:1px;height:1px;left:${field.offsetLeft + field.offsetWidth / 2}px;top:${field.offsetTop + field.offsetHeight}px`;
      field.after(point);
      const box = point.getBoundingClientRect();
      point.remove();
      const at = body.toLocal(box.left, box.top);
      return at === null ? null : keyboard.root.offsetTop - at.y;
    });
    ok("the push is right on it", room !== null && near(room, 26, 2.5), room);
    await done(page);
  },
};

const GPU = process.platform === "darwin" ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-angle=swiftshader-webgl", "--enable-unsafe-swiftshader"];
const launch = (name) => playwright[name].launch(startOptions(name, { args: GPU, executablePath: findChromium() }));
const run = async (name) => {
  results = [];
  await Promise.race([CHECKS[name](), new Promise((_, no) => setTimeout(() => no(new Error("90 s have passed")), 90_000))]).catch((error) => ok("runs to its end", false, String(error.stack).slice(0, 600)));
  for (const context of browser.contexts()) await context.close();
  return results;
};

let failed = 0;
const engines = flag("--engine", "chromium") === "all" ? ["chromium", "firefox", "webkit"] : [flag("--engine", "chromium")];
const stills = flag("--stills", null);
for (engine of engines) {
  browser = await launch(engine);
  if (stills !== null) {
    const { keep } = await import("./keyboard-stills.mjs");
    mkdirSync(stills, { recursive: true });
    await keep({ open, focus, inner, pause, keyAt, done, engine, folder: stills });
  } else if (process.argv.includes("--faults")) {
    let caught = 0;
    for (const [what, check, file, from, to, of = engine] of FAULTS) {
      if (of !== engine || !`${what} ${check}`.includes(only)) continue;
      fault = [file, from, to];
      const all = await run(check);
      if (all.some(([name]) => name === NO_3D)) {
        console.log(`left out  ${engine}  ${what}: ${NO_3D}`);
        continue;
      }
      const seen = all.filter(([, pass]) => !pass);
      const missed = seen.length === 0 || seen.some(([name]) => name === "the fault fits the file");
      if (missed) failed += 1;
      else caught += 1;
      console.log(`${missed ? "MISSED" : "caught"}  ${engine}  ${what}: ${seen.map(([name]) => name).join("; ") || "every check passed"}`);
    }
    fault = null;
    console.log(`${engine}: ${caught} faults caught`);
  } else {
    let passed = 0;
    for (const name of Object.keys(CHECKS).filter((name) => name.includes(only))) {
      for (const [what, pass, got] of await run(name)) {
        if (pass) passed += 1;
        else failed += 1;
        if (!pass || process.env.VERBOSE) console.log(`${pass ? "ok  " : "FAIL"}  ${engine}  ${name}: ${what}  ${pass ? "" : got}`);
      }
    }
    console.log(`${engine} ${browser.version()}: ${passed} passed`);
  }
  await browser.close();
}
await server.stop();
console.log(failed === 0 ? "all good" : `${failed} failed`);
process.exit(failed === 0 ? 0 : 1);

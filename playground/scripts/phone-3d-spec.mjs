#!/usr/bin/env node
// Browser spec of @n-uf/phone-sim/3d, with a real mouse on playground/3d.html.
//
//   node scripts/phone-3d-spec.mjs [--url http://localhost:5173] [--engine chromium|firefox|webkit] [--edges] [--life] [--lines] [--hands] [--torch] [--body]
//
// Only the parts it names, or all: `--edges`, `--life`, `--lines` and `--hands` are in phone-3d-edges.mjs, `--torch` in
// phone-3d-torch.mjs, `--body` is here.
//
// `--slow 480` starts Chromium without the graphics card, as on a machine that has none, and lets no picture take less
// than 480 ms (1: as fast as it goes). It says first how long a picture takes there.
//
// Without --url it starts the playground's Vite dev server on a free port and stops it at the end. PW names another
// Playwright package folder. What it checks: the page lies where the light frame had it, stays clickable at every angle,
// and keeps its focus, scrolling and nodes through folds and turns; the frame's box and the page around it never change;
// a page that gets a new shape does so unseen, and no display goes black; the ring and the fixed front; scrollers and
// transformed ancestors; drags, flicks, keys and a control's own hand; what the frame says is followed, and what it
// hears; the finger of ./touch on a turned glass; nothing runs at rest or out of view, and nothing listens on the
// window; one shared context, lost and back; no WebGL2; reduced motion; destroy.
import { createRequire } from "node:module";
import { edges, hands, life, lines } from "./phone-3d-edges.mjs";
import { torch } from "./phone-3d-torch.mjs";
import { findChromium, startOptions, startPlayground } from "./playground-server.mjs";

const flag = (name, other) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : other);
const engine = flag("--engine", "chromium");
const playwright = createRequire(import.meta.url)(process.env.PW ?? "playwright-core");
const slow = engine === "chromium" ? Number(flag("--slow", 0)) : 0;
const gpu = process.platform === "darwin" && !slow ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
const server = await startPlayground(flag("--url", null));
const browser = await playwright[engine].launch(startOptions(engine, { args: gpu, executablePath: findChromium() }));

let failed = 0;
let passed = 0;
const ok = (name, pass, got = "") => {
  if (pass) passed += 1;
  else failed += 1;
  if (!pass || process.env.VERBOSE) console.log(`${pass ? "ok  " : "FAIL"}  ${name}  ${typeof got === "string" ? got : JSON.stringify(got)}`);
};

/** Counts what a page schedules and listens to, and hands out its WebGL contexts. */
const spy = () => {
  window.spy = { frames: 0, timers: 0, onWindow: [], contexts: [] };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (run) => ((window.spy.frames += 1), raf(run));
  for (const name of ["setTimeout", "setInterval"]) {
    const own = window[name].bind(window);
    window[name] = (...args) => ((window.spy.timers += 1), own(...args));
  }
  for (const [name, on] of [["window", window], ["document", document]]) {
    const add = on.addEventListener.bind(on);
    on.addEventListener = (type, ...rest) => {
      // Whoever adds it: the test tools and the dev server listen too.
      if (/\/dist\/3d/.test(new Error().stack)) window.spy.onWindow.push(`${name} ${type}`);
      add(type, ...rest);
    };
  }
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    const context = get.call(this, kind, ...rest);
    if (kind === "webgl2") window.spy.contexts.push(context);
    return context;
  };
};
/** Keeps the page busy in each picture for so many ms, as one does that is drawn without a graphics card. */
const hold = (ms) => {
  const raf = window.requestAnimationFrame.bind(window);
  let last = 0;
  window.requestAnimationFrame = (run) =>
    raf((now) => {
      if (now !== last) for (const end = performance.now() + ms; performance.now() < end; );
      last = now;
      run(now);
    });
};
const open = async (query = "", { width = 1200, height = 860, init = spy, ...context } = {}) => {
  const page = await (await browser.newContext({ viewport: { width, height }, ...context })).newPage();
  if (slow > 1) await page.addInitScript(hold, slow);
  page.on("pageerror", (error) => ok(`no page error (${query})`, false, String(error.stack)));
  page.on("console", (message) => message.type() === "error" && ok(`no console error (${query})`, false, message.text()));
  await page.addInitScript(init);
  await page.addInitScript(() => {
    // First of all, and on the window: the finger keeps what it has used to itself.
    for (const type of ["pointermove", "pointerup"]) window.addEventListener(type, ({ clientX, clientY }) => (window.pointer = [type, clientX, clientY]), true);
    window.log = [];
    for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "lostpointercapture", "mousemove", "mouseup", "selectstart", "dragstart", "blur"])
      window.addEventListener(type, ({ clientX, target }) => window.log.push(`${type} ${Math.round(clientX)} ${target?.dataset?.phoneSim3d ?? target?.nodeName ?? ""} ${Math.round(performance.now())}`), true);
  });
  await page.goto(`${server.url}/3d.html?${query}`);
  // A new window in Firefox may take its size only now.
  await page.waitForFunction((tall) => window.phone3d !== undefined && window.innerHeight === tall, height);
  return page;
};
const state = (page) => page.evaluate(() => window.phone3d.phone.state);
const settle = async (page) => {
  // It starts to move in the next picture, however long a busy browser takes for that one.
  await page.evaluate(async () => {
    for (let i = 0; i < 3; i += 1) await new Promise(requestAnimationFrame);
  });
  for (let i = 0; i < 100; i += 1) {
    await page.waitForTimeout(60);
    if (!(await state(page)).moving) return;
  }
  ok("comes to rest", false);
};
/** Until the page has heard of the mouse's last move or release: a slow one hears of it several pictures later. */
const heard = (page, type, [x, y]) =>
  page.waitForFunction(([name, a, b]) => window.pointer?.[0] === name && Math.hypot(window.pointer[1] - a, window.pointer[2] - b) < 1.5, [`pointer${type}`, x, y], { timeout: 10_000 }).catch(async () => ok(`the page hears of the mouse's ${type}`, false, [[x, y], await page.evaluate(() => window.log.slice(-14))]));
const middle = (page, selector) =>
  page.evaluate((s) => {
    const box = document.querySelector(s).getBoundingClientRect();
    return [box.x + box.width / 2, box.y + box.height / 2];
  }, selector);
/** An angle from 0 to 360. */
const turn = (yaw) => ((yaw % 360) + 360) % 360;
const near = (a, b, by) => Math.abs(a - b) <= by;
const done = (page) => page.context().close();
const finish = async () => {
  await browser.close();
  await server.stop();
  console.log(`${engine}: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
};

{ // a browser that is refused WebGL2: every check would look at the light frame
  const page = await open("clean");
  const { webgl } = await state(page);
  await done(page);
  if (webgl !== "ready") {
    ok("this browser draws in 3D; it was refused WebGL2, so nothing is checked: run it again", false, webgl);
    await finish();
  }
}

if (slow) {
  const page = await open("clean&hold=front");
  const took = await page.evaluate(async () => {
    const { phone } = window.phone3d;
    const picture = () => new Promise(requestAnimationFrame);
    while (phone.state.moving || phone.state.weight !== "3d") await picture();
    phone.set({ pose: "back" });
    for (let i = 0; i < 3; i += 1) await picture();
    const from = performance.now();
    for (let i = 0; i < 10; i += 1) await picture();
    return Math.round((performance.now() - from) / 10);
  });
  console.log(`a picture of a turn takes ${took} ms`);
  await done(page);
}

const parts = { "--edges": edges, "--life": life, "--lines": lines, "--hands": hands, "--torch": torch };
const only = [...Object.keys(parts), "--body"].filter((part) => process.argv.includes(part));
for (const [part, run] of Object.entries(parts)) if (only.length === 0 || only.includes(part)) await run({ open, ok, near, turn, done, heard });
if (only.length > 0 && !only.includes("--body")) await finish();

{ // the page is where the light frame had it
  const light = await open("light&clean&hold=front");
  const rects = (page) => page.evaluate(() => [...document.querySelectorAll("#phone, #phone button, #phone h3, #phone [data-phone-sim-cutout]")].map((el) => el.getBoundingClientRect()).map(({ x, y, width, height }) => [x, y, width, height]));
  /** Where they are once they stay there: the page scales the frame first. */
  const resting = async (page) => {
    await page.waitForTimeout(900);
    // Nothing may be on its way: a machine that stands still for a moment looks as if it had arrived.
    const quiet = () => page.evaluate(async () => {
      for (let i = 0; i < 3; i += 1) await new Promise(requestAnimationFrame);
      return document.getAnimations().length === 0;
    });
    let [now, was, still] = [await rects(page), null, false];
    for (let i = 0; i < 40 && !(still && now.join() === was?.join()); i += 1) {
      still = await quiet();
      await page.waitForTimeout(200);
      [was, now] = [now, await rects(page)];
    }
    return now;
  };
  const before = await resting(light);
  const heavy = await open("clean&hold=front&ring=no");
  await settle(heavy);
  const after = await resting(heavy);
  const off = before.map((box, i) => Math.max(...box.map((v, k) => Math.abs(v - after[i][k]))));
  ok("seen from the front the page is where it was, to the pixel", Math.max(...off) < 0.1, off.map((v) => Math.round(v * 1000) / 1000));
  await done(light);
  await done(heavy);
}

const HOLDS = ["angle", "landscape", "secondary", "exploded", ...["open", "upright", "half", "laptop", "standing", "closed"].map((hold) => `${hold}&preset=iphone-duo`)];
for (const hold of HOLDS) {
  const page = await open(`clean&hold=${hold}`);
  await settle(page);
  await page.waitForTimeout(700);
  // A tap: what the eye sees at the button is the button.
  const [x, y] = await middle(page, "#count");
  await page.mouse.click(x, y);
  ok(`${hold}: a tap in the page clicks`, (await page.textContent("#count")) === "1");
  const map = await page.evaluate(() => {
    const { phone } = window.phone3d;
    const out = [];
    for (const [px, py] of [[60, 80], [200, 300], [330, 200]]) {
      const at = phone.toScreen(px, py);
      const back = phone.toLocal(at.x, at.y);
      out.push([Math.hypot(back.x - px, back.y - py), back.pane, document.getElementById("phone").contains(document.elementFromPoint(at.x, at.y))]);
    }
    return { out, off: phone.toLocal(2, 2) };
  });
  ok(`${hold}: window and page map onto each other`, map.off === null && map.out.every(([error, pane, hit]) => error < 0.01 && pane === "main" && hit), map);
  // The mark at the button's middle in the page's own px appears where the browser draws the button.
  const drawn = await page.evaluate(() => {
    const el = document.getElementById("count");
    let [left, top] = [el.offsetWidth / 2, el.offsetHeight / 2];
    const root = document.getElementById("phone");
    for (let at = el; at !== root; at = at.offsetParent) {
      left += at.offsetLeft;
      top += at.offsetTop;
    }
    const half = (name) => Number.parseFloat(getComputedStyle(root).getPropertyValue(name)) || 0;
    const p = window.phone3d.phone.toScreen(left, top - half("--phone-sim-beside-top"));
    const box = el.getBoundingClientRect();
    return [p.x - box.x - box.width / 2, p.y - box.y - box.height / 2];
  });
  ok(`${hold}: the page is drawn where the body has its glass`, drawn.every((v) => Math.abs(v) < 1.5), drawn);
  const layout = await page.evaluate(() => {
    const el = document.getElementById("phone");
    const css = getComputedStyle(el);
    const same = (side) => Math.abs(Number.parseFloat(css[side]) - Number.parseFloat(css.getPropertyValue(`--phone-sim-${side}`))) < 0.05;
    return [same("width"), same("height"), Number.parseFloat(el.style.getPropertyValue("--phone-sim-bleed")) >= 0, el.style.transform === ""];
  });
  ok(`${hold}: the frame's own box stays, and says how far the body paints`, layout.every(Boolean), layout);
  await done(page);
}

{ // turning
  const page = await open("clean&hold=front");
  await settle(page);
  await page.waitForTimeout(700);
  const from = await page.evaluate(() => {
    const box = document.getElementById("phone").getBoundingClientRect();
    return [box.x + 3, box.y + box.height / 2];
  });
  await page.mouse.move(...from);
  ok("the body shows a hand", (await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, from)) === "grab");
  const drag = (i) => page.mouse.move(from[0] - i * 14, from[1] + i * 4);
  let [held, spun] = [null, null];
  // A flick is let go within 80 ms of its last move: nothing is asked in between, the page notes it by itself. Where a
  // picture alone takes longer than that, not every one arrives as a flick.
  for (let go = 0; go < 4 && (spun === null || spun.yaw > held.yaw - 5); go += 1) {
    if (go > 0) {
      await page.evaluate(() => window.phone3d.phone.set({ pose: "front" }));
      await settle(page);
      await page.mouse.move(...from);
    }
    await page.mouse.down();
    for (let i = 1; i < 10; i += 1) {
      await drag(i);
      await page.waitForTimeout(12);
    }
    await page.evaluate(() => addEventListener("pointerup", () => (window.held = window.phone3d.phone.state), { capture: true, once: true }));
    await Promise.all([drag(10), page.mouse.up()]);
    await settle(page);
    held = await page.evaluate(() => ({ yaw: window.held.yaw, pitch: window.held.pitch }));
    spun = await state(page);
  }
  // 136 px are 49°; in Chromium the release may overtake the last move, which is 5° of them.
  ok("a drag beside the page turns the phone", held.yaw < -42 && held.yaw > -52 && held.pitch < -5, held);
  ok("a flick runs on", spun.yaw < held.yaw - 5, [held.yaw, spun.yaw]);
  ok("and it comes to rest, level", near((await state(page)).pitch, 4, 0.05), await state(page));
  await page.focus("[data-phone-sim-3d=grip]");
  const { yaw } = await state(page);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowUp");
  await settle(page);
  ok("the arrow keys turn and tip it", near((await state(page)).yaw, yaw + 15, 0.1) && near((await state(page)).pitch, 14, 0.1), await state(page));
  const hand = await page.evaluate(async () => {
    const { phone } = window.phone3d;
    const wait = async () => {
      do await new Promise((next) => setTimeout(next, 50));
      while (phone.state.moving);
    };
    phone.set({ pose: "front" });
    await wait();
    phone.hold("yaw");
    phone.turn("yaw", 30);
    await new Promise((next) => setTimeout(next, 60));
    const held = [phone.state.yaw, phone.state.moving];
    phone.letGo("yaw", 130);
    await wait();
    const notch = phone.state.yaw;
    phone.letGo("yaw", 40);
    await wait();
    phone.letGo("pitch", 0, 20);
    await wait();
    return { held, notch, free: phone.state.yaw, pitch: phone.state.pitch };
  });
  ok("a control can hold, turn and let go; a spin that ends near a side clicks into it", turn(hand.held[0]) === 30 && !hand.held[1] && turn(hand.notch) === 90 && turn(hand.free) > 100 && turn(hand.free) < 110 && hand.pitch === 20, hand);
  await page.evaluate(() => window.phone3d.phone.set({ turnable: false, pose: "front" }));
  await settle(page);
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0] - 80, from[1], { steps: 4 });
  await page.mouse.up();
  ok("not turnable: a drag does nothing", (await state(page)).yaw % 360 === 0, await state(page));
  await done(page);
}

{ // folding
  const page = await open("preset=iphone-duo&hold=open&clean");
  await settle(page);
  await page.evaluate(() => {
    const app = document.querySelector(".app");
    app.scrollTop = 120;
    window.kept = [app, document.getElementById("mark")];
    window.kept[1].focus({ preventScroll: true });
    window.kept[1].setSelectionRange(2, 4);
    window.lost = 0;
    window.kept[1].addEventListener("blur", () => (window.lost += 1));
  });
  const width = () => page.evaluate(() => document.querySelector(".app").clientWidth);
  const seen = [];
  for (const [fold, expected] of [[122, 475], [90, 475], [89, 466], [0, 466], [180, 951]]) {
    await page.evaluate((v) => window.phone3d.frame.set({ fold: v }), fold);
    await settle(page);
    const folded = fold >= 90 && fold < 180;
    seen.push((await width()) === expected);
    const other = await page.evaluate(() => (({ visibility, width }) => [visibility, width])(getComputedStyle(document.getElementById("second"))));
    seen.push(other[0] === (folded ? "visible" : "hidden") && (!folded || other[1] === "475px"));
  }
  ok("the page's size follows the fold alone, and the other half shows only while folded", seen.every(Boolean), seen);
  const kept = await page.evaluate(() => {
    const [app, mark] = window.kept;
    return { same: document.querySelector(".app") === app, top: app.scrollTop, focus: document.activeElement === mark, selection: [mark.selectionStart, mark.selectionEnd], lost: window.lost };
  });
  ok("scrolling, focus and nodes survive folding shut and open", kept.same && kept.top > 0 && kept.focus && kept.selection.join() === "2,4" && kept.lost === 0, kept);
  await page.keyboard.type("x");
  ok("typing goes on", (await page.inputValue("#mark")) === "phxe-sim", await page.inputValue("#mark"));
  await page.evaluate(() => window.phone3d.phone.set({ pose: "back" }));
  await settle(page);
  ok("focus survives turning the phone over, and nobody can click the page through its back", await page.evaluate(() => {
    const box = document.querySelector("[data-phone-sim-3d=body]").getBoundingClientRect();
    const hits = [0.3, 0.5, 0.7].flatMap((x) => [0.3, 0.5, 0.7].map((y) => document.elementFromPoint(box.x + box.width * x, box.y + box.height * y)));
    return document.activeElement === window.kept[1] && hits.every((el) => !document.getElementById("phone").contains(el));
  }));
  await page.evaluate(() => (window.phone3d.frame.set({ fold: 122 }), window.phone3d.phone.set({ pose: "angle" })));
  await settle(page);
  const other = await middle(page, "#second .field");
  ok("the other half is live too", (await page.evaluate(([x, y]) => window.phone3d.phone.toLocal(x, y)?.pane, other)) === "second");
  await page.mouse.click(...other);
  await page.keyboard.type("hi");
  ok("and takes text", (await page.inputValue("#second .field")) === "hi");
  const time = [];
  for (const [fold, orientation] of [[122, "portrait"], [122, "landscape"], [122, "landscape-secondary"], [180, "portrait"]]) {
    await page.evaluate((v) => window.phone3d.frame.set(v), { fold, orientation });
    await settle(page);
    time.push(await page.evaluate(() => {
      const css = getComputedStyle(document.getElementById("second"));
      return [document.querySelectorAll("[data-phone-sim-3d=chrome] [data-phone-sim-time]").length, ...["top", "right"].map((side) => css.getPropertyValue(`--phone-sim-safe-${side}`))].join();
    }));
  }
  ok("the time lies on the other half unless that is the lower one, which is told what to keep clear of", time.slice(0, 3).join(" ") === "1,0px,88px 1,72px,0px 0,0px,0px" && time[3].startsWith("0,"), time);
  // In a container that makes the frame smaller, folded and taken apart.
  await page.evaluate(() => {
    const phone = document.getElementById("phone");
    document.getElementById("place").style.cssText = "width: 700px; height: 500px; grid-template: 500px / 700px";
    phone.setAttribute("fit", "contain");
    phone.setAttribute("time", "13:37");
    window.phone3d.frame.set({ fold: 122, orientation: "portrait" });
  });
  await settle(page);
  const copied = () => page.evaluate(() => {
    const [phone, copy] = [document.getElementById("phone"), document.querySelector("[data-phone-sim-3d=chrome]")];
    return [copy?.offsetWidth === phone.offsetWidth && copy.offsetHeight === phone.offsetHeight && phone.offsetWidth <= 700, copy?.querySelector("[data-phone-sim-time]").textContent].join();
  });
  const copies = [await copied()];
  await page.evaluate(() => {
    window.phone3d.frame.set({ fold: 180 });
    window.phone3d.phone.set({ exploded: true });
  });
  await settle(page);
  copies.push(await copied());
  await page.evaluate(() => document.getElementById("phone").setAttribute("time", "7:07"));
  await settle(page);
  copies.push(await copied());
  ok("the copies of the frame's chrome are as large as the frame, and say its time", copies.join(" ") === "true,13:37 true,13:37 true,7:07", copies);
  await done(page);
}

{ // what it costs
  const page = await open();
  await settle(page);
  await page.waitForTimeout(800);
  const idle = await page.evaluate(async () => {
    const { frames, timers } = window.spy;
    await new Promise((next) => setTimeout(next, 600));
    return { frames: window.spy.frames - frames, timers: window.spy.timers - timers - 1, onWindow: window.spy.onWindow, contexts: window.spy.contexts.length };
  });
  ok("at rest nothing is scheduled", idle.frames === 0 && idle.timers === 0, idle);
  ok("nothing listens on the window", idle.onWindow.length === 0, idle.onWindow);
  ok("five phones share one WebGL context", idle.contexts === 1, idle.contexts);
  const away = await page.evaluate(async () => {
    const [far] = window.phone3d.shelf.slice(-1);
    window.scrollTo(0, 0);
    await new Promise((next) => setTimeout(next, 200));
    const { frames } = window.spy;
    far.set({ pose: "back" });
    await new Promise((next) => setTimeout(next, 300));
    const out = [window.spy.frames - frames, far.state.yaw];
    document.querySelector(".several").scrollIntoView();
    // Until it rests, however slow the machine is; it has to start by itself within a second.
    await new Promise((next) => setTimeout(next, 1000));
    for (let i = 0; i < 100 && far.state.moving; i += 1) await new Promise((next) => setTimeout(next, 60));
    return [...out, far.state.yaw];
  });
  ok("out of view it waits, and goes on when it is back", away[0] === 0 && away[1] !== away[2] && near(turn(away[2]), 207, 0.1), away);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  const cost = await page.evaluate(async () => {
    const { phone } = window.phone3d;
    const time = async (start) => {
      const gaps = [];
      start();
      let last = performance.now();
      for (let i = 0; i < 80; i += 1) {
        await new Promise(requestAnimationFrame);
        const now = performance.now();
        gaps.push(now - last);
        last = now;
      }
      gaps.sort((a, b) => a - b);
      return [gaps[40], gaps[76]].map((v) => Math.round(v * 10) / 10);
    };
    return { turning: await time(() => phone.letGo("yaw", 700)), morphing: await time(() => document.querySelector("[data-preset=iphone-air]").click()) };
  });
  console.log(`      frames (ms, middle and 95th of 100): turning ${cost.turning.join(" / ")}, morphing ${cost.morphing.join(" / ")}`);
  ok("frames stay under 34 ms", engine !== "chromium" || process.platform !== "darwin" || Math.max(cost.turning[1], cost.morphing[1]) < 34, cost);
  await done(page);
}

{ // the context goes and comes back
  const page = await open("clean&hold=angle");
  await settle(page);
  const picture = () => page.evaluate(() => document.querySelector("[data-phone-sim-3d=body]").toDataURL());
  const before = await picture();
  const out = await page.evaluate(async () => {
    const { phone } = window.phone3d;
    const root = document.getElementById("phone");
    const said = [];
    root.addEventListener("phone-sim-change", (event) => said.push(event.detail.weight));
    const ext = window.spy.contexts[0].getExtension("WEBGL_lose_context");
    // The light frame glides back to its place, for as long as this browser takes.
    const wait = async () => {
      await new Promise((next) => setTimeout(next, 700));
      for (let i = 0; i < 40 && root.getAnimations().length > 0; i += 1) await new Promise((next) => setTimeout(next, 50));
    };
    ext.loseContext();
    await wait();
    const lost = [phone.state.webgl, phone.state.weight, root.dataset.phoneSimWeight, getComputedStyle(root).transform, phone.toLocal(600, 300)];
    phone.set({ pose: "back" });
    phone.set({ pose: "angle" });
    ext.restoreContext();
    await wait();
    return { lost, said, back: [phone.state.webgl, phone.state.weight, root.dataset.phoneSimWeight] };
  });
  ok("a lost context shows the light frame", out.lost.join() === "lost,light,light,none,", out);
  ok("a restored one brings the body back, and each is said", out.back.join() === "ready,3d,3d" && out.said[0] === "light" && out.said.at(-1) === "3d", out);
  await settle(page);
  await page.waitForTimeout(100);
  ok("the picture is the same again", before === (await picture()));
  await done(page);
}

{ // no WebGL2, and destroy
  const none = await open("clean", {
    init: () => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
        return kind === "webgl2" ? null : get.call(this, kind, ...rest);
      };
    },
  });
  const same = (page) =>
    page.evaluate(() => {
      const root = document.getElementById("phone");
      return { html: root.outerHTML, siblings: root.parentElement.children.length, scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight] };
    });
  const light = await open("light&clean");
  const plain = await same(light);
  const bare = await same(none);
  ok("without WebGL2 the light frame is untouched, and the state says so", JSON.stringify(bare) === JSON.stringify(plain) && (await state(none)).webgl === "none" && (await state(none)).weight === "light", await state(none));
  await done(none);
  const page = await open("preset=iphone-duo&hold=half&clean");
  await settle(page);
  await page.evaluate(() => window.phone3d.phone.set({ exploded: true }));
  await settle(page);
  const about = await same(page);
  await page.evaluate(() => (window.phone3d.phone.destroy(), window.phone3d.phone.destroy()));
  const was = await open("preset=iphone-duo&hold=half&light&clean");
  const [after, before] = [await same(page), await same(was)];
  // Which of its chrome moved last is the light frame's own note.
  for (const one of [after, before]) one.html = one.html.replace(/ data-phone-sim-moved="."/, "");
  const from = [...after.html].findIndex((char, i) => char !== before.html[i]);
  ok("destroy gives the light frame back as it was, twice if asked", JSON.stringify(after) === JSON.stringify(before), [after, before].map(({ html, ...rest }) => ({ ...rest, html: from < 0 ? "same" : html.slice(Math.max(0, from - 80), from + 160) })));
  ok("nothing of ours makes the page scroll further", about.scroll.join() === before.scroll.join(), [about.scroll, before.scroll]);
  const again = await page.evaluate(async () => {
    const phone = window.phone3d.attachPhone3D(document.getElementById("phone"), { pose: "front" });
    await new Promise((next) => setTimeout(next, 200));
    const { weight } = phone.state;
    phone.destroy();
    return [weight, window.spy.contexts.length, window.spy.contexts[0].isContextLost()];
  });
  ok("the last phone frees the context, and a new one can be attached", again.join() === "3d,2,true", again);
  await done(page);
  await done(was);
  await done(light);
}

{ // living with what is around it
  const page = await open("clean&hold=angle");
  await settle(page);
  const off = () =>
    page.evaluate(() => {
      const count = document.getElementById("count").getBoundingClientRect();
      const canvas = document.querySelector("[data-phone-sim-3d=body]").getBoundingClientRect();
      return [canvas.x + canvas.width / 2 - count.x, canvas.y + canvas.height / 2 - count.y];
    });
  const [before, style] = [await off(), await page.getAttribute("#phone", "style")];
  const restyled = await page.evaluate(async () => {
    const root = document.getElementById("phone");
    root.setAttribute("style", root.getAttribute("style").replace(/--phone-sim-(3d-\w+|bleed): [^;]*;/g, ""));
    await Promise.resolve();
    return root.getAttribute("style").includes("--phone-sim-3d-transform: matrix3d");
  });
  ok("a framework that writes the root's style anew takes nothing away", restyled, style);
  const moved = await page.evaluate(async () => {
    const place = document.getElementById("place");
    Object.assign(place.style, { display: "flex", alignItems: "flex-start", width: "900px", height: "900px", translate: "-300px -330px" });
    const el = Object.assign(document.createElement("div"), { textContent: "pushes" });
    el.style.cssText = "flex:none;width:140px;height:20px";
    place.prepend(el);
    await new Promise((next) => setTimeout(next, 300));
    return true;
  });
  const after = await off();
  ok("pushed aside in its container, body and page stay together", moved && after.every((v, i) => near(v, before[i], 1)), [before, after]);
  const finish = await page.evaluate(() => (window.phone3d.frame.set({ finish: "sage" }), document.getElementById("phone").dataset.phoneSimWeight));
  ok("the frame may change its finish", finish === "3d");
  await done(page);
  const wide = await open("clean&hold=landscape");
  await settle(wide);
  await wide.evaluate(() => window.phone3d.frame.set({ orientation: "landscape-secondary" }));
  await settle(wide);
  ok("turned to the other side the page is upright", await wide.evaluate(() => {
    const { phone } = window.phone3d;
    const [a, b] = [phone.toScreen(0, 0), phone.toScreen(100, 0)];
    return b.x - a.x > 50 && Math.abs(b.y - a.y) < 20;
  }));
  await done(wide);
}

{ // nothing pops: the page takes a new shape while its wallpaper hides it, or while nobody sees it
  const watch = (page, change) =>
    page.evaluate(async (run) => {
      const root = document.getElementById("phone");
      const body = document.querySelector("[data-phone-sim-3d=body]");
      const { phone, frame } = window.phone3d;
      const px = (name) => Number.parseFloat(getComputedStyle(root).getPropertyValue(name));
      const look = () => {
        const inner = getComputedStyle(document.querySelector(".app-in"));
        const [a, b] = [phone.toScreen(0, 0), phone.toScreen(200, 0)];
        const papers = [...document.querySelectorAll("[data-phone-sim-3d=paper]")].map((el) => Number(getComputedStyle(el).opacity));
        // How far the body covers the middle of the page: near 1 is a black display.
        const at = phone.toScreen(200, 200);
        const box = body.getBoundingClientRect();
        const dark = body.getContext("2d").getImageData(((at.x - box.x) / box.width) * body.width, ((at.y - box.y) / box.height) * body.height, 1, 1).data[3] / 255;
        const cutout = root.querySelector("[data-phone-sim-cutout]").getBoundingClientRect();
        return {
          shape: [root.offsetWidth, root.offsetHeight, px("--phone-sim-safe-left"), px("--phone-sim-safe-top"), inner.paddingLeft, inner.gridTemplateColumns.split(" ").length, root.querySelector("[data-phone-sim-cutout]").offsetLeft].join(),
          hidden: Math.max(0, ...papers),
          seen: getComputedStyle(root).clipPath.startsWith("inset(50%") ? 0 : Math.hypot(b.x - a.x, b.y - a.y),
          dark,
          cutout: cutout.width > 1,
          fold: phone.state.fold,
          home: [root.hasAttribute("data-phone-sim-across"), getComputedStyle(root.querySelector("[data-phone-sim-home-indicator]")).filter],
          // What the light frame would move by itself, on top of us. Its plain glass isn't there now, which WebKit's list doesn't know.
          // The one filter is ours: it takes the home bar away while the hinge under it bends.
          doubled: root.getAnimations({ subtree: true }).filter(({ effect, transitionProperty }) => transitionProperty !== "filter" && effect.getTiming().duration > 0 && !(effect.pseudoElement === "::after" && getComputedStyle(root, "::after").content === "none") && (effect.target === root || effect.target.closest("[data-phone-sim-status-bar], [data-phone-sim-cutout], [data-phone-sim-home-indicator]"))).map((one) => `${one.transitionProperty ?? one.animationName} of ${one.effect.target.getAttributeNames().join(" ")} ${one.effect.getTiming().duration}`),
        };
      };
      const frames = [look()];
      // As a page does it: from an event, between two pictures.
      await new Promise((next) => setTimeout(next, 5));
      new Function("frame", "phone", run)(frame, phone);
      for (let still = 0; still < 3; ) {
        await new Promise(requestAnimationFrame);
        frames.push(look());
        still = phone.state.moving ? 0 : still + 1;
      }
      return frames;
    }, change);
  for (const [name, query, change, duo] of [
    ["on its side", "hold=angle", 'frame.set({ orientation: "landscape" }); phone.set({ pose: "angle" })'],
    ["from one side to the other", "hold=landscape", 'frame.set({ orientation: "landscape-secondary" })'],
    ["another phone", "hold=angle", 'frame.set({ preset: "android" })'],
    ["folded a little", "preset=iphone-duo&hold=open", "frame.set({ fold: 122 })"],
    ["opened again", "preset=iphone-duo&hold=half", "frame.set({ fold: 180 })"],
    ["shut", "preset=iphone-duo&hold=open", 'frame.set({ fold: 0 }); phone.set({ pose: "angle" })', true],
    ["opened", "preset=iphone-duo&hold=closed", 'frame.set({ fold: 180 }); phone.set({ pose: "angle" })', true],
    ["a laptop", "preset=iphone-duo&hold=half", 'frame.set({ fold: 104, orientation: "landscape" }); phone.set({ pose: "angle" })'],
  ]) {
    const page = await open(`clean&${query}`);
    await settle(page);
    await page.waitForTimeout(700);
    const frames = await watch(page, change);
    // The first picture of the new shape is the one that has to be covered; the one before it is still fading.
    const steps = frames.flatMap((now, i) => (i > 0 && now.shape !== frames[i - 1].shape ? [[frames[i - 1], now]] : []));
    ok(`${name}: the page changes shape in one go, and not while it can be seen`, steps.length === 1 && (steps[0][1].hidden > 0.9 || Math.min(...steps[0].map(({ seen }) => seen)) < 45), { steps, frames: frames.length });
    ok(`${name}: the light frame's own transitions keep still`, frames.every(({ doubled }) => doubled.length === 0), [...new Set(frames.flatMap(({ doubled }) => doubled))]);
    ok(`${name}: its display never goes black`, Math.max(...frames.map(({ dark, seen }) => (seen < 45 ? 0 : dark))) < 0.75, Math.max(...frames.map(({ dark }) => dark)));
    if (duo) ok(`${name}: the cover's camera is only on the cover`, frames.every(({ cutout }, i) => !cutout || i === 0 || frames[i].shape === (name === "shut" ? frames.at(-1) : frames[0]).shape));
    if (duo) ok(`${name}: the home bar goes while the hinge under it bends`, frames.some(({ home }) => home[0] && home[1] === "opacity(0)") && !frames.at(-1).home[0],[...new Set(frames.map(({ home }) => home.join()))]);
    const left = await page.evaluate(async () => {
      const phone = document.getElementById("phone");
      const now = () => phone.getAnimations({ subtree: true }).length;
      for (let i = 0; i < 40 && now() > 0; i += 1) await new Promise((next) => setTimeout(next, 50)); // the home bar's way back
      return [document.querySelectorAll("[data-phone-sim-3d=paper]").length, now()];
    });
    ok(`${name}: nothing is left of it`, left.join() === "0,0", left);
    await done(page);
  }
  const page = await open("clean&hold=angle");
  await settle(page);
  const back = await page.evaluate(async () => {
    const { frame, phone } = window.phone3d;
    const root = document.getElementById("phone");
    const wait = (ms) => new Promise((next) => setTimeout(next, ms));
    frame.set({ orientation: "landscape" });
    await wait(60);
    frame.set({ orientation: "portrait" });
    await wait(60);
    const early = root.offsetWidth;
    frame.set({ orientation: "landscape" });
    frame.set({ orientation: "landscape-secondary" });
    do await wait(50);
    while (phone.state.moving);
    return [early, root.offsetWidth, document.querySelectorAll("[data-phone-sim-3d=paper]").length];
  });
  ok("changes of mind end where they should", back.join() === "434,906,0", back);
  await done(page);
}

{ // a finger on the glass, and a hand on the body
  const page = await open("clean&finger&hold=front");
  for (const [name, frame, look] of [
    ["seen from the front", { orientation: "portrait" }, { yaw: 0, pitch: 0 }],
    ["turned by 30°", { orientation: "portrait" }, { yaw: 30, pitch: 0 }],
    ["on its side", { orientation: "landscape" }, { yaw: 16, pitch: 9 }],
  ]) {
    await page.evaluate(([box, pose]) => (window.phone3d.frame.set(box), window.phone3d.phone.set({ pose })), [frame, look]);
    await settle(page);
    await page.waitForTimeout(700); // the page scales the frame
    const [x, y, far] = name === "on its side" ? [500, 330, 200] : [200, 700, 400];
    const at = (px, py) => page.evaluate(([a, b]) => { const p = window.phone3d.phone.toScreen(a, b); return [p.x, p.y]; }, [px, py]);
    const top = () => page.evaluate(() => document.querySelector(".app").scrollTop);
    await page.evaluate(() => (document.querySelector(".app").scrollTop = 0));
    await page.mouse.move(...(await at(x, y)));
    await page.mouse.down();
    for (let i = 1; i <= 16; i += 1) {
      await page.mouse.move(...(await at(x, y - (far * i) / 16)));
      await page.waitForTimeout(16);
    }
    // Held still, so it is no flick. The first px tell a drag from a tap and scroll nothing.
    const last = await at(x, y - far);
    await heard(page, "move", last);
    await page.waitForTimeout(150);
    const [scrolled, { yaw }] = [await top(), await state(page)];
    await page.mouse.up();
    await heard(page, "up", last);
    ok(`${name}: the list follows the finger over the glass, px for px`, scrolled < far && near(scrolled, far, 20) && near(yaw, look.yaw, 0.01), [scrolled, far, yaw]);
    await page.waitForTimeout(400);
    const [before, grip] = [await top(), await page.evaluate(() => {
      const box = document.querySelector("[data-phone-sim-3d=grip]").getBoundingClientRect();
      for (let gx = box.x + 1; gx < box.right; gx += 2) if (document.elementFromPoint(gx, box.y + box.height / 2)?.getAttribute("data-phone-sim-3d") === "grip") return [gx, box.y + box.height / 2];
      return null;
    })];
    await page.mouse.move(...grip);
    await page.mouse.down();
    for (let i = 1; i <= 8; i += 1) {
      await page.mouse.move(grip[0] + i * 10, grip[1]);
      await page.waitForTimeout(16);
    }
    const end = [grip[0] + 80, grip[1]];
    await heard(page, "move", end);
    const turned = (await state(page)).yaw - look.yaw;
    await page.mouse.up();
    await heard(page, "up", end);
    ok(`${name}: a drag on the body turns the phone and scrolls nothing`, near(turned, 80 * 0.36, 2) && (await top()) === before, [turned, before, await top()]);
    await settle(page);
  }
  await done(page);
}

{ // what the light frame hears of it
  const page = await open("clean&hold=angle&ring=no");
  await settle(page);
  const heard = await page.evaluate(async () => {
    const { phone, frame } = window.phone3d;
    const root = document.getElementById("phone");
    const rest = async () => {
      do await new Promise((next) => setTimeout(next, 50));
      while (phone.state.moving);
    };
    const said = [];
    root.addEventListener("phone-sim-change", ({ detail }) => said.push(detail));
    frame.set({ finish: "navy" });
    await rest();
    phone.hold("yaw");
    phone.turn("yaw", 12);
    await new Promise((next) => setTimeout(next, 80));
    const held = said.length;
    phone.letGo("yaw", 0, 30);
    await rest();
    phone.set({ pose: "front" });
    await rest();
    // The frame's own mouse swipe, on a glass that is turned.
    phone.set({ pose: { yaw: 30, pitch: 0 } });
    await rest();
    const swipe = [];
    root.sink = { onStart: ({ x, y }) => swipe.push(["start", x, y]), onEnd: () => swipe.push(["end"]) };
    // Without its finish the frame's border is another, and its page is the same.
    const box = () => [root.clientWidth, root.clientHeight, phone.state.weight];
    const before = [root.offsetWidth, ...box()];
    root.removeAttribute("finish");
    await rest();
    const bare = [root.offsetWidth, ...box(), phone.state.yaw, document.querySelectorAll("[data-phone-sim-3d=paper]").length];
    const from = phone.toScreen(300, 640);
    const to = phone.toScreen(120, 640);
    return { said, held, before, bare, swipe: (window.swipe = swipe, [from, to]) };
  });
  ok("each change is said once, with its pose at rest", heard.held === 1 && heard.said.length === 5 && heard.said.every(({ weight }) => weight === "3d") && near(heard.said[1].pose.yaw, 30, 0.1) && heard.said[2].pose === "front", heard.said);
  ok("without a finish the page is as large, but for its outline", heard.before.join() === "434,402,874,3d" && heard.bare.join() === "402,400,872,3d,30,0", [heard.before, heard.bare]);
  await page.mouse.move(heard.swipe[0].x, heard.swipe[0].y);
  await page.mouse.down();
  await page.mouse.move(heard.swipe[1].x, heard.swipe[1].y, { steps: 8 });
  await page.mouse.up();
  const swiped = await page.evaluate(() => window.swipe);
  ok("the frame's own swipe goes by the glass", swiped.length === 2 && near(swiped[0][1], 300, 1) && near(swiped[0][2], 640, 1), swiped);
  await done(page);
}

{ // the ring, and the fixed front
  const page = await open("clean&hold=angle");
  await settle(page);
  const ring = await page.evaluate(async () => {
    const { phone, attachPhone3D } = window.phone3d;
    const canvas = document.querySelector("[data-phone-sim-3d=body]");
    const root = document.getElementById("phone").getBoundingClientRect();
    const k = canvas.getBoundingClientRect().width / Number.parseFloat(getComputedStyle(canvas).width);
    const lit = () => {
      // A row of pixels across the ring's top line, in front.
      const point = phone.state.ring(0, 0.02);
      const place = document.getElementById("place").getBoundingClientRect();
      const frame = document.getElementById("phone");
      const [x, y] = [place.x + (frame.offsetLeft + point.x) * k, place.y + (frame.offsetTop + point.y) * k];
      const box = canvas.getBoundingClientRect();
      const { data } = canvas.getContext("2d").getImageData(((x - box.x) / box.width) * canvas.width, ((y - box.y) / box.height) * canvas.height - 6, 1, 12);
      return { light: Math.max(...data.filter((_, i) => i % 4 === 0)), under: y > root.bottom, point };
    };
    const wait = async () => {
      do await new Promise((next) => setTimeout(next, 50));
      while (phone.state.moving);
    };
    const on = lit();
    phone.set({ pose: "front", turnable: false });
    await wait();
    const { yaw, ring: gone } = phone.state;
    phone.hold("yaw");
    phone.turn("yaw", 40);
    phone.letGo("yaw", 500);
    await wait();
    const fixed = phone.state.yaw === yaw;
    phone.set({ turnable: true });
    await wait();
    return { on, gone, fixed, back: phone.state.ring !== null, attach: typeof attachPhone3D };
  });
  ok("the ring shines where onFrame says, under the phone", ring.on.light > 120 && ring.on.under, ring.on);
  ok("fixed, nothing turns the phone and the ring is gone; then it is back", ring.gone === null && ring.fixed && ring.back, ring);
  await done(page);
}

{ // what the frame stands in
  const page = await open("clean&hold=angle");
  await settle(page);
  const kinds = await page.evaluate(async () => {
    const { attachPhone3D } = window.phone3d;
    const out = {};
    const wait = (ms) => new Promise((next) => setTimeout(next, ms));
    for (const [name, outer, inner] of [
      ["a scroller that isn't positioned", "overflow:auto;width:360px;height:420px", ""],
      ["one further up", "overflow:auto;width:360px;height:420px", "padding:30px"],
      ["a transformed ancestor", "transform:translate(40px,30px) scale(0.6);width:600px;height:900px", ""],
      ["a scroller in a transformed ancestor", "transform:scale(0.7);width:400px;height:500px", "overflow:auto;height:400px"],
    ]) {
      const box = document.createElement("div");
      box.style.cssText = outer;
      box.innerHTML = `<div style="${inner}"><p style="height:90px;margin:0">Above</p><div class="page"><h3>Page</h3></div><p style="height:1400px;margin:0">Below</p></div>`;
      const stage = document.getElementById("stage");
      stage.before(box);
      const root = box.querySelector(".page");
      root.style.cssText = "--phone-sim-width:302px;--phone-sim-height:602px;--phone-sim-bezel:1px;--phone-sim-radius:40px";
      for (const [key, value] of [["", "active"], ["-preset", "mine"], ["-orientation", "portrait"], ["-fit", "none"]]) root.setAttribute(`data-phone-sim${key}`, value);
      window.scrollTo(0, 0);
      const phone = attachPhone3D(root, { pose: "front" });
      do await wait(50);
      while (phone.state.moving);
      const off = () => {
        const [a, b] = [root, box.querySelector("[data-phone-sim-3d=body]")].map((el) => el.getBoundingClientRect());
        return [a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2].map((v) => Math.round(v * 100) / 100);
      };
      const before = off();
      const scroller = [box, box.firstElementChild].find((el) => el.scrollHeight > el.clientHeight + 5 && getComputedStyle(el).overflowY === "auto");
      const tall = scroller?.scrollHeight;
      if (scroller) scroller.scrollTop = 170;
      window.scrollBy(0, 40);
      await wait(80);
      const after = off();
      const clipped = scroller === undefined || scroller.contains(document.querySelector("[data-phone-sim-3d=body]"));
      phone.destroy();
      out[name] = { before, after, clipped, grew: scroller === undefined ? 0 : tall - scroller.scrollHeight, left: box.querySelectorAll("[data-phone-sim-ground], [data-phone-sim-3d]").length + (box.hasAttribute("data-phone-sim-ground") ? 1 : 0) };
      box.remove();
    }
    return out;
  });
  for (const [name, { before, after, grew, left }] of Object.entries(kinds)) {
    ok(`in ${name} the body stays on the page while it scrolls`, [...before, ...after].every((v) => Math.abs(v) < 0.6) && grew === 0 && left === 0, kinds[name]);
  }
  await done(page);
}

{ // reduced motion
  const page = await open("clean&hold=back", { reducedMotion: "reduce" });
  const at = await state(page);
  ok("reduced motion starts there", near(turn(at.yaw), 207, 0.01) && !at.moving, at);
  await page.evaluate(() => (window.phone3d.phone.set({ pose: "front" }), window.phone3d.frame.set({ orientation: "landscape" })));
  await page.evaluate(async () => {
    for (let i = 0; i < 3; i += 1) await new Promise(requestAnimationFrame);
  });
  ok("and goes straight there", (await state(page)).yaw % 360 === 0 && !(await state(page)).moving, await state(page));
  await done(page);
}

for (const [width, height] of [[390, 780], [768, 1000], [1040, 640], [1920, 1080]]) {
  const page = await open("", { width, height });
  await settle(page);
  const [scroll, client] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  ok(`no sideways scrolling at ${width}`, scroll <= client, [scroll, client]);
  if (width >= 1040) {
    const boxes = () => page.evaluate(() => [...document.querySelectorAll("#presets button, #finishes button, #holds, #fold-row")].map((el) => el.getBoundingClientRect()).flatMap(({ x, y, width: w, height: h }) => [x, y, h, w]));
    const first = await boxes();
    let drift = 0;
    for (const click of ["[data-finish=sage]", "[data-hold=back]", "[data-preset=iphone-air]", "[data-hold=landscape]"]) {
      await page.locator(`.controls ${click}, .finishes ${click}`).first().click();
      await page.waitForTimeout(120);
      (await boxes()).forEach((v, i) => (drift = Math.max(drift, Math.abs(v - first[i]))));
    }
    ok(`controls stay where they are at ${width}`, drift <= 0.5, `${drift} px`);
  }
  await done(page);
}

await finish();

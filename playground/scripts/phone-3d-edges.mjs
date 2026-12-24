// The edges of the 3D phone's life, for phone-3d-spec.mjs: frames that aren't there or have no size, a hand that is
// still on the phone when it is fixed, what outlives `destroy()`, and changes the frame tells in no attribute.
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const LIBRARY = resolve(dirname(fileURLToPath(import.meta.url)), "../../packages/phone-sim");

/** What every page here gets: waits, and what one can see of a phone. */
const tools = () => {
  const wait = (ms) => new Promise((next) => setTimeout(next, ms));
  /** Until that is so, for 40 s at most: some machines take half a second for a picture. Says whether it came to it. */
  const until = async (there) => {
    for (const end = performance.now() + 40_000; !there(); ) {
      if (performance.now() > end) return false;
      await wait(30);
    }
    return true;
  };
  window.edge = {
    wait,
    until,
    /** So many pictures long: for what must not happen, and would in one of the next. */
    pictures: async (count) => {
      for (let i = 0; i < count; i += 1) await new Promise(requestAnimationFrame);
    },
    /** Until it rests at this angle, and not only before it sets out. */
    stands: (phone, yaw) => until(() => phone.state.weight === "3d" && !phone.state.moving && (Math.round(phone.state.yaw) - yaw) % 360 === 0),
    /** Until it has come to rest. It starts to move in the next picture, and a busy browser takes its time for that one. */
    rest: async (phone) => {
      for (let i = 0; i < 3; i += 1) await new Promise(requestAnimationFrame);
      do await wait(60);
      while (phone.state.moving);
    },
    /** Until the light frame has done with what it is at. */
    calm: async (el) => {
      do for (let i = 0; i < 3; i += 1) await new Promise(requestAnimationFrame);
      while (el.getAnimations({ subtree: true }).length > 0);
    },
    /** Until it has gone over to this weight and rests there, however long a picture takes. */
    over: async (phone, weight) => {
      const points = [...document.querySelectorAll("#place > [data-phone-sim-3d=over]")].at(-1);
      const there = () => phone.state.weight === weight && !phone.state.moving && (weight === "light" ? points.hidden : getComputedStyle(points).opacity === "1");
      for (let i = 0; i < 600 && !there(); i += 1) await wait(50);
      await window.edge.rest(phone);
    },
    canvas: (root) => [...root.parentElement.querySelectorAll("[data-phone-sim-3d=body]")].at(-1),
    pixels: (canvas) => canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height),
    /** The share of two pictures' pixels that clearly differ. */
    differ: (a, b) => {
      if (a.width !== b.width || a.height !== b.height) return 1;
      let count = 0;
      for (let i = 0; i < a.data.length; i += 4) if ([0, 1, 2, 3].some((k) => Math.abs(a.data[i + k] - b.data[i + k]) > 24)) count += 1;
      return count / (a.data.length / 4);
    },
    /** The names of our elements that take up room, and our properties on the frame. */
    traces: (root) => [
      ...[...root.parentElement.querySelectorAll("[data-phone-sim-3d]")].filter((el) => el.getClientRects().length > 0).map((el) => el.getAttribute("data-phone-sim-3d")),
      ...[...root.style].filter((name) => name.startsWith("--phone-sim-3d")),
    ],
  };
};

/** React, the React frame and the 3D entry in one script, sharing their modules as in an app. */
async function reactPage() {
  const { build } = await import(pathToFileURL(createRequire(join(LIBRARY, "package.json")).resolve("vite")).href);
  const code = `
    import * as React from "react";
    import { createRoot } from "react-dom/client";
    import { PhoneSim } from ${JSON.stringify(join(LIBRARY, "dist/react.js"))};
    import { defineDevicePreset } from ${JSON.stringify(join(LIBRARY, "dist/index.js"))};
    import { attachPhone3D } from ${JSON.stringify(join(LIBRARY, "dist/3d.js"))};
    window.app = { React, createRoot, PhoneSim, defineDevicePreset, attachPhone3D };`;
  const { output } = await build({
    root: LIBRARY,
    configFile: false,
    logLevel: "error",
    mode: "production",
    plugins: [{ name: "page", resolveId: (id) => (id === "page" ? join(LIBRARY, "page.js") : null), load: (id) => (id === join(LIBRARY, "page.js") ? code : null) }],
    build: { write: false, rolldownOptions: { input: "page" } },
  });
  return output[0].code;
}

const visiting = (open) => async (query, options) => {
  const page = await open(query, options);
  await page.evaluate(tools);
  return page;
};

/** Frames that aren't there, listeners, the page's shape, and the way to the light frame and back. */
export async function edges({ open, ok, near, turn, done }) {
  const visit = visiting(open);

  { // a frame that is turned off, and one whose context is lost
    const page = await visit("clean&light");
    const off = await page.evaluate(async () => {
      const { attachPhone3D } = window.phone3d;
      const { traces, wait, rest } = window.edge;
      const root = document.getElementById("phone");
      root.active = false;
      const phone = attachPhone3D(root, { ring: true });
      const [first, weight] = [traces(root), phone.state.weight];
      await wait(200);
      const later = traces(root);
      phone.set({ pose: "back" });
      await wait(100);
      const asked = traces(root);
      root.active = true;
      await rest(phone);
      const on = [phone.state.weight, root.getAttribute("data-phone-sim-weight"), traces(root).includes("body"), Math.round(phone.state.yaw)];
      root.active = false;
      await wait(100);
      return { first, weight, later, asked, on, again: traces(root) };
    });
    ok("on a frame that is turned off nothing is drawn, until it is on", [off.first, off.later, off.asked, off.again].every((list) => list.length === 0) && off.weight === "light" && off.on[0] === "3d" && off.on[1] === "3d" && off.on[2] && turn(off.on[3]) === 207, off);
    await done(page);

    const lost = await visit("clean&hold=angle");
    const out = await lost.evaluate(async () => {
      const { attachPhone3D, phone } = window.phone3d;
      const { traces, wait, rest } = window.edge;
      const box = document.createElement("div");
      box.innerHTML = `<phone-sim preset="android" finish="sage" fit="none"><p>Page</p></phone-sim>`;
      document.getElementById("stage").after(box);
      await rest(phone);
      const ext = window.spy.contexts[0].getExtension("WEBGL_lose_context");
      ext.loseContext();
      await wait(700);
      const root = box.firstElementChild;
      const late = attachPhone3D(root);
      const [first, says] = [traces(root), [late.state.weight, late.state.webgl]];
      await wait(150);
      const later = traces(root);
      ext.restoreContext();
      await wait(200);
      root.scrollIntoView();
      await rest(late);
      return { first, says, later, back: [late.state.weight, phone.state.weight, traces(root).includes("body")] };
    });
    ok("attached while the context is lost it waits, and is there when the context is", out.first.length === 0 && out.later.length === 0 && out.says.join() === "light,lost" && out.back.join() === "3d,3d,true", out);
    await done(lost);
  }

  { // more than one listener
    const page = await visit("clean&hold=angle&ring=no");
    const out = await page.evaluate(async () => {
      const { phone } = window.phone3d;
      const { rest, wait } = window.edge;
      await rest(phone);
      const heard = [[], []];
      const ends = heard.map((list) => phone.subscribe(({ yaw, weight, turnable }) => list.push([Math.round(yaw), weight, turnable].join(" "))));
      const quiet = heard[0].length;
      phone.set({ pose: "front" });
      await rest(phone);
      const both = heard.map((list) => [list.length > 3, list.at(-1)]);
      ends[0]();
      ends[0]();
      heard[0].length = heard[1].length = 0;
      // Out of view nothing is drawn, and it is said all the same.
      document.querySelector(".several").style.minHeight = "3000px";
      window.scrollTo(0, 2000);
      await wait(200);
      phone.set({ turnable: false });
      const told = [heard[0].length, heard[1].join()];
      await wait(100);
      const still = heard[1].length;
      window.scrollTo(0, 0);
      await rest(phone);
      heard[1].length = 0;
      window.spy.contexts[0].getExtension("WEBGL_lose_context").loseContext();
      await wait(200);
      const lost = heard[1].join();
      phone.destroy();
      const silent = heard[1].length;
      phone.subscribe(() => heard[0].push("late"))();
      return { quiet, both, told, still, lost, after: heard[1].length - silent + heard[0].length };
    });
    ok("as many listeners as one likes hear every picture, until they end it", out.quiet === 0 && out.both.every(([often, last]) => often && turn(Number(last.split(" ")[0])) === 0) && out.told[0] === 0, out);
    ok("they hear that it isn't turnable and that the body is gone, once and without a picture", /^-?\d+ 3d false$/.test(out.told[1]) && out.still === 1 && /^-?\d+ light false$/.test(out.lost) && out.after === 0, out);
    await done(page);
  }

  { // a state one still holds when its ring has gone
    const page = await visit("clean&hold=angle");
    const out = await page.evaluate(async () => {
      const { phone } = window.phone3d;
      const { rest, wait } = window.edge;
      const asked = {};
      for (const [name, change] of [["fixed", { pose: "front", turnable: false }], ["light", { weight: "light" }], ["destroyed", null]]) {
        phone.set({ pose: "angle", turnable: true, weight: "3d" });
        for (let i = 0; i < 600 && (phone.state.moving || phone.state.weight !== "3d" || phone.state.ring === null); i += 1) await wait(50);
        await rest(phone);
        const held = phone.state;
        if (change === null) phone.destroy();
        else phone.set(change);
        for (let i = 0; i < 600 && phone.state.ring !== null; i += 1) await wait(50);
        try {
          asked[name] = [held.ring !== null, phone.state.ring === null, Object.values(held.ring(20, 0.5)).every(Number.isFinite)].join();
        } catch (error) {
          asked[name] = String(error);
        }
      }
      return asked;
    });
    ok("a state one still holds answers for its ring after that has gone", Object.values(out).join(" ") === "true,true,true true,true,true true,true,true", out);
    await done(page);
  }

  { // the page's shape, told once it is there
    const page = await visit("clean&light");
    const out = await page.evaluate(async () => {
      const { attachPhone3D } = window.phone3d;
      const { wait, rest } = window.edge;
      const root = document.getElementById("phone");
      const heard = [];
      document.addEventListener("phone-sim-shape", ({ target, detail: { width, height, safe } }) => {
        const css = getComputedStyle(root);
        const there = ["top", "right", "bottom", "left"].map((side) => Number.parseFloat(css.getPropertyValue(`--phone-sim-safe-${side}`)));
        const { top, right, bottom, left } = safe;
        heard.push({ width, height, safe: [top, right, bottom, left], there: target === root && width === root.offsetWidth && height === root.offsetHeight && there.join() === [top, right, bottom, left].join() });
      });
      let phone = null;
      const seen = {};
      for (const [name, change] of Object.entries({
        attached: () => (phone = attachPhone3D(root, {})),
        turned: () => window.phone3d.frame.set({ orientation: "landscape" }),
        "back again": () => window.phone3d.frame.set({ orientation: "portrait" }),
        "without a bar": () => window.phone3d.frame.set({ statusBar: false }),
        "another phone": () => window.phone3d.frame.set({ preset: "iphone-duo" }),
        shut: () => window.phone3d.frame.set({ fold: 0 }),
        light: () => phone.set({ weight: "light" }),
        "3d": () => phone.set({ weight: "3d" }),
        "only looked at": () => (phone.set({ pose: "back", torch: true }), window.phone3d.frame.set({ finish: "sage" })),
      })) {
        heard.length = 0;
        change();
        await rest(phone);
        await wait(500);
        await window.edge.over(phone, name === "light" ? "light" : "3d");
        seen[name] = heard.map(({ width, height, there }) => `${width}x${height} ${there}`);
      }
      phone.destroy();
      return seen;
    });
    const once = { attached: "434x906", turned: "906x434", "back again": "434x906", "without a bar": "434x906", "another phone": "993x711", shut: "508x720", light: "508x720", "3d": "508x720" };
    // Nothing of the insets changes with the bar of a phone whose island is as low.
    const quiet = ["without a bar", "only looked at"];
    ok("phone-sim-shape comes once for every change of the box, the insets or the weight, when it is in the layout", Object.entries(once).every(([name, size]) => (quiet.includes(name) && out[name].length === 0) || out[name].join() === `${size} true`) && out["only looked at"].length === 0, out);
    await done(page);
  }

  { // the body and the light frame, around the same page
    const page = await visit("clean&torch&hold=angle");
    const out = await page.evaluate(async () => {
      const { phone } = window.phone3d;
      const { wait, rest, canvas } = window.edge;
      const root = document.getElementById("phone");
      const app = document.querySelector(".app");
      const mark = document.getElementById("mark");
      await rest(phone);
      app.scrollTop = 120;
      mark.focus({ preventScroll: true });
      let moved = 0;
      const nodes = new MutationObserver((list) => (moved += list.length));
      nodes.observe(root, { childList: true });
      let lost = 0;
      mark.addEventListener("blur", () => (lost += 1));
      const over = canvas(root).parentElement;
      /** What one sees in every picture until it rests in this weight. */
      const watch = async (weight, change) => {
        const seen = [];
        let on = true;
        const note = () => {
          const { weight, yaw, pitch, torch } = phone.state;
          seen.push({ at: Math.round(performance.now()), weight, yaw, pitch, torch, there: !over.hidden, opacity: Number(getComputedStyle(over).opacity), moves: root.getAnimations().length });
        };
        const look = () => {
          note();
          if (on) requestAnimationFrame(look);
        };
        look();
        await change();
        await window.edge.over(phone, weight);
        on = false;
        note();
        return seen;
      };
      /** The pictures around a change of weight: when, and how much of the body is there. */
      const story = (seen) => seen.filter(({ there, opacity }) => there && opacity < 1).map(({ at, opacity }) => [at - seen[0].at, Math.round(opacity * 100) / 100]);
      /** One way only, and never by more than a quarter from one picture to the next, however long that one took. */
      const smooth = (seen, way) => seen.filter(({ opacity }) => opacity > 0 && opacity < 1).length > 2 && seen.every(({ opacity }, i) => i === 0 || (way * (opacity - seen[i - 1].opacity) >= 0 && Math.abs(opacity - seen[i - 1].opacity) < 0.25));
      const facing = ({ yaw, pitch }) => yaw % 360 === 0 && pitch === 0;
      const told = [];
      const end = phone.subscribe(({ weight }) => told.push(weight));

      const away = await watch("light", () => phone.set({ weight: "light" }));
      const light = away.findIndex(({ weight }) => weight === "light");
      const fading = away.slice(light).filter(({ there }) => there);
      const heard = [told.filter((weight) => weight === "light").length, told.at(-1)];
      told.length = 0;
      await wait(300);
      const to = {
        faced: light > 0 && facing(away[light]) && away.slice(0, light).every(({ opacity }) => opacity === 1),
        story: story(away),
        fades: smooth(fading, -1),
        nothing: over.hidden && canvas(root).width === 0 && told.length === 0 && phone.state.torch === 0 && phone.toLocal(600, 400) === null,
        // Its corners don't come from none, nor its rim.
        whole: Math.max(...away.slice(light).map(({ moves }) => moves)),
        frame: [root.dataset.phoneSimWeight, getComputedStyle(root).transform, getComputedStyle(root).clipPath].join(),
      };

      const again = await watch("3d", () => phone.set({ weight: "3d" }));
      heard.push(told.includes("3d"), told.at(-1));
      const body = again.findIndex(({ weight }) => weight === "3d");
      const rising = again.slice(0, body).filter(({ there }) => there);
      const from = {
        story: story(again),
        fades: smooth(rising, 1) && rising.every(facing) && again[body].opacity === 1,
        last: again.at(-1),
      };

      // Another wish on the way, in both directions.
      const turns = await watch("3d", async () => {
        phone.set({ weight: "light" });
        await wait(150);
        phone.set({ weight: "3d" });
      });
      // In the middle of a fade, which is when a part of the body is seen: no fixed time says that on every machine.
      const fades = async () => {
        for (let i = 0; i < 600 && !(over.hidden === false && over.style.opacity > 0 && over.style.opacity < 1); i += 1) await new Promise(requestAnimationFrame);
      };
      // Called back while it fades away it comes from there, and never was gone.
      const back = await watch("3d", async () => {
        phone.set({ weight: "light" });
        await fades();
        phone.set({ weight: "3d" });
      });
      await watch("light", () => phone.set({ weight: "light" }));
      // Sent away while it fades in it goes from there, and never had the page.
      const half = await watch("light", async () => {
        phone.set({ weight: "3d" });
        await fades();
        phone.set({ weight: "light" });
      });
      const wishes = {
        stories: [story(back), story(half)],
        never: turns.every(({ weight, opacity }) => weight === "3d" && opacity === 1), yaw: turns.at(-1).yaw,
        back: back.every(({ there, opacity }) => there && opacity > 0) && back.at(-1).yaw,
        light: half.every(({ weight, opacity, there }) => weight === "light" && (!there || opacity < 1)) && !half.at(-1).there,
      };

      // Turned by hand it comes back to where it was.
      phone.set({ weight: "3d" });
      await window.edge.over(phone, "3d");
      phone.turn("yaw", 50);
      phone.letGo("yaw", 0, phone.state.yaw);
      phone.letGo("pitch", 0, 4);
      await rest(phone);
      const before = phone.state.yaw;
      await watch("light", () => phone.set({ weight: "light" }));
      phone.turn("yaw", 90); // there is nothing to turn
      const hand = [before, (await watch("3d", () => phone.set({ weight: "3d" }))).at(-1).yaw];
      end();
      return { to, from, heard, wishes, hand, page: { moved, lost, top: app.scrollTop, focus: document.activeElement === mark } };
    });
    ok("on the way to the light frame the phone faces the viewer first, and then the body fades", out.to.faced && out.to.fades, out.to);
    ok("in the light frame nothing runs, no picture is kept and the frame is itself", out.to.nothing && out.to.frame === "light,none,none", out.to);
    ok("under the fading body the light frame is whole at once", out.to.whole === 0, out.to.whole);
    ok("on the way back the body fades in, and only then turns to its pose, with its torch", out.from.fades && turn(out.from.last.yaw) === 328 && out.from.last.torch === 1, out.from);
    ok("a listener hears once that the body is gone, and that it is back", out.heard.join() === "1,light,true,3d", out.heard);
    ok("another wish on the way is followed at once", out.wishes.never && turn(out.wishes.yaw) === 328 && turn(out.wishes.back) === 328 && out.wishes.light, out.wishes);
    ok("turned by hand, it comes back to where the hand had it", near(turn(out.hand[1]), turn(out.hand[0]), 0.1), out.hand);
    ok("the page is never moved, scrolled or left", out.page.moved === 0 && out.page.lost === 0 && out.page.top > 100 && out.page.focus, out.page);
    await done(page);

    const folded = await visit("clean&preset=iphone-duo&hold=half");
    const duo = await folded.evaluate(async () => {
      const { phone } = window.phone3d;
      const seen = [];
      for (const weight of ["3d", "light", "3d"]) {
        phone.set({ weight });
        await window.edge.over(phone, weight);
        seen.push([phone.state.weight, Math.round(phone.state.fold), getComputedStyle(document.getElementById("second")).visibility, document.querySelector(".app").clientWidth].join(" "));
      }
      return seen;
    });
    ok("a folded phone lies flat for the light frame, with its other half dark, and folds again", duo.join() === "3d 122 visible 475,light 180 hidden 475,3d 122 visible 475", duo);
    await done(folded);

    const still = await visit("clean&light", { reducedMotion: "reduce" });
    const steady = await still.evaluate(async () => {
      const root = document.getElementById("phone");
      const { wait, traces, rest } = window.edge;
      const phone = window.phone3d.attachPhone3D(root, { weight: "light" });
      await wait(200);
      const seen = [phone.state.weight, traces(root).length];
      phone.set({ weight: "3d" });
      seen.push(phone.state.weight, Math.round(phone.state.yaw));
      await rest(phone);
      phone.set({ weight: "light" });
      seen.push(phone.state.weight, traces(root).length); // without waiting for a picture
      phone.destroy();
      phone.set({ weight: "3d" });
      return [...seen, traces(root).length];
    });
    ok("attached light it is light until it is asked for, and with reduced motion it changes at once", steady.join() === "light,0,3d,-32,light,0,0", steady);
    await done(still);
  }

}

/** What a page does to it that it shouldn't, and what comes in the middle of a change of weight. */
export async function life({ open, ok, turn, done, heard }) {
  const visit = visiting(open);

  { // numbers that are none
    const page = await visit("clean&hold=angle&ring=no");
    const out = await page.evaluate(async () => {
      const { phone } = window.phone3d;
      const { until, pictures, stands } = window.edge;
      await stands(phone, -32);
      /** Whether it comes to rest, which it once never did, and how many pictures it still asks for then. */
      const calm = async () => {
        await pictures(3); // by then it has set out, if it does
        if (!(await until(() => !phone.state.moving))) return "never";
        const { frames } = window.spy;
        await pictures(5);
        return window.spy.frames - frames - 5; // ours
      };
      const seen = {};
      for (const [name, give] of Object.entries({
        torch: () => phone.set({ torch: Number.NaN }),
        pose: () => phone.set({ pose: { yaw: Number.NaN, pitch: 0 } }),
        endless: () => phone.set({ pose: { yaw: Infinity, pitch: -Infinity } }),
        turn: () => phone.turn("yaw", Number.NaN),
        "let go": () => phone.letGo("yaw", 0, Number.NaN),
        thrown: () => phone.letGo("pitch", Number.NaN, 6),
        huge: () => phone.set({ pose: { yaw: 1e300, pitch: 5 } }),
        back: () => phone.set({ pose: "back" }),
      })) {
        give();
        const more = await calm();
        const { yaw, pitch, torch, moving } = phone.state;
        seen[name] = [more, moving, [yaw, pitch, torch].every(Number.isFinite), Math.round(yaw)].join();
        if (more === "never") break; // nor will it with the next
      }
      return seen;
    });
    const rests = Object.keys(out).length === 8 && Object.values(out).every((line) => line.startsWith("0,false,true,"));
    ok("a number that is none stops nothing and moves nothing, and a huge one comes to rest", rests && ["torch", "pose", "endless", "turn", "let go", "thrown"].every((name) => out[name].endsWith(",-32")) && !out.huge.endsWith(",-32") && turn(Number(out.back.split(",")[3])) === 207, out);
    await done(page);
  }

  { // a listener that throws
    const page = await visit("clean&hold=angle");
    const out = await page.evaluate(async () => {
      const { phone } = window.phone3d;
      const { until, stands, traces } = window.edge;
      const root = document.getElementById("phone");
      const errors = [];
      window.reportError = (error) => errors.push(error.message);
      await stands(phone, -32);
      let heard = 0;
      phone.subscribe(() => {
        throw new Error("the page's own");
      });
      phone.subscribe(() => (heard += 1));
      phone.set({ pose: "back" });
      await stands(phone, -153);
      const turned = [Math.round(phone.state.yaw), phone.state.moving, heard > 5];
      phone.set({ weight: "light" });
      await until(() => phone.state.weight === "light" && document.querySelector("#place > [data-phone-sim-3d=over]").hidden);
      const light = [phone.state.weight, ...traces(root).filter((one) => one !== "second"), getComputedStyle(root).transform]; // the second pane is the page's own
      phone.set({ weight: "3d" });
      await stands(phone, -153);
      const grip = document.querySelector("[data-phone-sim-3d=grip]");
      return { turned, light, again: [phone.state.weight, Math.round(phone.state.yaw), grip.tabIndex], errors: [...new Set(errors)] };
    });
    ok("a listener that throws keeps neither the phone nor the other listeners from going on, and its error is told", turn(out.turned[0]) === 207 && out.turned[1] === false && out.turned[2] && out.light.join() === "light,none" && out.again[0] === "3d" && turn(out.again[1]) === 207 && out.again[2] === 0 && out.errors.join() === "the page's own", out);
    await done(page);
  }

  { // another wish, or the end, from a listener to the first picture of the body that fades in
    const page = await visit("clean&light");
    const out = await page.evaluate(async () => {
      const { attachPhone3D } = window.phone3d;
      const { until, pictures, traces } = window.edge;
      const root = document.getElementById("phone");
      const seen = {};
      for (const [name, act] of Object.entries({ destroyed: (phone) => phone.destroy(), "light again": (phone) => phone.set({ weight: "light" }) })) {
        const phone = attachPhone3D(root, { weight: "light" });
        await pictures(3);
        let once = false;
        phone.subscribe(() => {
          if (once) return;
          once = true;
          act(phone);
        });
        phone.set({ weight: "3d" });
        await until(() => once);
        await pictures(30); // a fade that went on all the same would be through by then, and the body there
        seen[name] = [once, root.getAttribute("data-phone-sim-weight"), phone.state.weight, traces(root).length].join();
        phone.destroy();
      }
      // A frame that loses its size while it is waited for: nothing fades.
      const phone = attachPhone3D(root, { weight: "light" });
      await pictures(3);
      root.style.setProperty("display", "none", "important");
      phone.set({ weight: "3d" });
      const { frames } = window.spy;
      await until(() => phone.state.weight === "3d");
      const gone = [phone.state.weight, window.spy.frames - frames < 4]; // a fade is five pictures at least
      root.style.removeProperty("display");
      await until(() => traces(root).includes("body"));
      return { ...seen, "without a size": [...gone, phone.state.weight, traces(root).includes("body")].join() };
    });
    ok("what a listener wishes in the first picture counts, and a frame without a size waits for no fade", Object.values(out).join(" ") === "true,light,light,0 true,light,light,0 3d,true,3d,true", out);
    await done(page);
  }

  { // a page that answers each change of weight with another, in the middle of it
    const page = await visit("clean&hold=back&ring=no", { reducedMotion: "reduce" });
    const at = await page.evaluate(async () => {
      await window.edge.stands(window.phone3d.phone, -153);
      await window.edge.calm(document.body); // the page scales the frame
      document.addEventListener("phone-sim-hover", ({ detail }) => (window.part = detail.part));
      const box = document.querySelector("[data-phone-sim-3d=grip]").getBoundingClientRect();
      return [box.x + box.width / 2, box.y + box.height * 0.7];
    });
    await page.mouse.move(...at);
    const out = await page.evaluate(async () => {
      const { phone } = window.phone3d;
      const { until, pictures, traces } = window.edge;
      await until(() => window.part === "back");
      const root = document.getElementById("phone");
      const grip = document.querySelector("[data-phone-sim-3d=grip]");
      const seen = {};
      // The mouse is on the back: that it is there no longer is told while the body goes.
      const heard = [];
      phone.subscribe(({ weight }) => heard.push(weight));
      document.addEventListener("phone-sim-hover", ({ detail }) => {
        heard.push(detail.part);
        if (detail.part === null) phone.set({ weight: "3d" });
      }, { once: true });
      phone.set({ weight: "light" });
      // At once: with the next picture it would be right again, and out of view there is none.
      const now = () => [phone.state.weight, root.dataset.phoneSimWeight, getComputedStyle(root).transform.startsWith("matrix3d"), getComputedStyle(root).clipPath !== "none"].join();
      const first = now();
      await pictures(5);
      seen.back = [first, now(), heard.includes(null), heard.at(-1)].join();
      // And the end, from the shape of the body that has just come.
      phone.set({ weight: "light" });
      await pictures(5);
      let shaped = false;
      root.addEventListener("phone-sim-shape", () => {
        shaped = true;
        phone.destroy();
      }, { once: true });
      phone.set({ weight: "3d" });
      await until(() => shaped);
      await pictures(5);
      seen.ended = [phone.state.weight, root.dataset.phoneSimWeight, traces(root).filter((one) => one !== "second").length, getComputedStyle(root).transform, grip.isConnected].join();
      return seen;
    });
    ok("a change of weight that a page answers with another, or with the end, leaves neither half done", out.back === "3d,3d,true,true,3d,3d,true,true,true,3d" && out.ended === "light,light,0,none,false", out);
    await done(page);
  }

  { // the end, from a listener to a picture in the middle of a turn
    const page = await visit("clean&hold=front");
    const out = await page.evaluate(async () => {
      const { phone } = window.phone3d;
      const { until, pictures, stands } = window.edge;
      await stands(phone, 0);
      let ended = null;
      phone.subscribe(({ yaw, moving }) => {
        if (!moving || Math.abs(yaw) < 20) return;
        ended = Math.abs(yaw) < 150; // well before the back
        phone.destroy();
      });
      phone.set({ pose: "back" });
      await until(() => ended !== null);
      const { frames } = window.spy;
      await pictures(5);
      return [ended, phone.state.weight, phone.state.moving, window.spy.frames - frames - 5].join();
    });
    ok("ended in the middle of a turn, it doesn't say that it moves", out === "true,light,false,0", out);
    await done(page);
  }

  { // a mark that can't be drawn: a picture of another origin, without its leave
    const page = await visit("clean&hold=back&ring=no", { reducedMotion: "reduce" });
    await page.route("https://elsewhere.example/**", (route) => route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20"/></svg>` }));
    const out = await page.evaluate(async () => {
      const { phone } = window.phone3d;
      const { until, pictures, stands, pixels, canvas, differ } = window.edge;
      const root = document.getElementById("phone");
      const errors = [];
      window.reportError = (error) => errors.push(error.name);
      const mark = new Image();
      mark.src = "https://elsewhere.example/mark.svg";
      await new Promise((next) => (mark.onload = mark.onerror = next));
      const picture = async (one) => {
        phone.set({ mark: one });
        await pictures(3); // it is in the next one
        await stands(phone, -153);
        return pixels(canvas(root));
      };
      await stands(phone, -153);
      const [none, words] = [await picture(null), await picture("words")];
      phone.set({ weight: "light" });
      let heard = 0;
      phone.subscribe(() => (heard += 1));
      // It is given while there is no body, and is met in the middle of the change that brings one.
      let threw = "";
      try {
        phone.set({ mark, weight: "3d" });
      } catch (error) {
        threw = error.name;
      }
      await pictures(3);
      await stands(phone, -153);
      const [after, first] = [pixels(canvas(root)), heard];
      phone.set({ pose: "front" });
      const more = await until(() => heard > first);
      phone.set({ pose: "back" });
      const again = await picture("words");
      return { threw, weight: [phone.state.weight, root.dataset.phoneSimWeight].join(), none: differ(none, after) < 0.001, first: first > 0, more, again: differ(words, again) < 0.001 && differ(none, words) > 0.001, errors: errors.join() };
    });
    ok("a mark that can't be drawn is left out and told, and the phone goes on, also with another mark", JSON.stringify(out) === JSON.stringify({ threw: "", weight: "3d,3d", none: true, first: true, more: true, again: true, errors: "SecurityError" }), out);
    await done(page);
  }

  { // the fade in: where, over what, and whether the body is a handle by then
    const page = await visit("clean&light");
    const out = await page.evaluate(async () => {
      const { attachPhone3D } = window.phone3d;
      const { until, pictures, calm } = window.edge;
      const seen = {};
      for (const [name, fit, room] of [["none", "none", 500], ["scale", "scale", 217]]) {
        const box = document.createElement("div");
        box.style.cssText = `width:${room}px;height:920px;margin-left:120px`;
        box.innerHTML = `<phone-sim preset="iphone-18-pro" finish="black" fit="${fit}"><p>Page</p></phone-sim>`;
        document.getElementById("stage").before(box);
        window.scrollTo(0, 0);
        const root = box.firstElementChild;
        await calm(box);
        const phone = attachPhone3D(root, { weight: "light" });
        root.after(document.createElement("span")); // as a framework puts something beside it later
        const grip = box.querySelector("[data-phone-sim-3d=grip]");
        const over = box.querySelector("[data-phone-sim-3d=over]");
        const off = [];
        const [above, handles] = [new Set(), new Set()];
        let on = true;
        const look = () => {
          if (phone.state.weight === "light" && !over.hidden) {
            const [a, b] = [root, window.edge.canvas(root)].map((el) => el.getBoundingClientRect()).map((r) => [r.x + r.width / 2, r.y + r.height / 2]);
            off.push(Math.hypot(a[0] - b[0], a[1] - b[1]));
            above.add(getComputedStyle(root).zIndex);
            handles.add(grip.tabIndex);
          }
          if (on) requestAnimationFrame(look);
        };
        look();
        phone.set({ weight: "3d" });
        const early = grip.tabIndex;
        await until(() => phone.state.weight === "3d");
        await pictures(3);
        on = false;
        seen[name] = { scale: Math.round((root.style.getPropertyValue("--phone-sim-scale") || 1) * 100) / 100, pictures: off.length, off: Math.round(Math.max(...off) * 10) / 10, above: [...above].join(), handles: [early, ...handles, grip.tabIndex].join() };
        phone.destroy();
        box.remove();
      }
      return seen;
    });
    ok("the body fades in where the phone is, with and without a scale of its own", out.scale.scale < 0.6 && Object.values(out).every(({ pictures, off }) => pictures > 2 && off < 1), out);
    ok("the light frame lies over the shadow for as long, with something put beside it", Object.values(out).every(({ above }) => above === "1"), out);
    ok("and the body is no handle before it is there", Object.values(out).every(({ handles }) => handles === "-1,-1,0"), out);
    await done(page);
  }

  { // the mouse goes away while the body is gone
    const page = await visit("clean&hold=back&ring=no");
    const at = await page.evaluate(async () => {
      await window.edge.stands(window.phone3d.phone, -153);
      await window.edge.calm(document.body); // the page scales the frame
      window.hovers = [];
      document.addEventListener("phone-sim-hover", ({ detail }) => window.hovers.push(detail.part));
      const box = document.querySelector("[data-phone-sim-3d=grip]").getBoundingClientRect();
      return [box.x + box.width / 2, box.y + box.height * 0.7];
    });
    const seen = {};
    for (const way of ["weight", "active", "display"]) {
      const there = (on) => page.evaluate(async ([how, back]) => {
        const { phone } = window.phone3d;
        const { until, pictures, stands, traces } = window.edge;
        const root = document.getElementById("phone");
        if (!back) await until(() => window.hovers.includes("back")); // the mouse has come
        if (how === "weight") phone.set({ weight: back ? "3d" : "light" });
        else if (how === "active") root.active = back;
        else document.getElementById("place").style.display = back ? "" : "none";
        await until(() => traces(root).includes("body") === back);
        if (back) await stands(phone, -153);
        await pictures(3);
        return window.hovers.splice(0);
      }, [way, on]);
      await page.mouse.move(...at);
      const gone = await there(false);
      await page.mouse.move(3, 3);
      await heard(page, "move", [3, 3]);
      const back = await there(true);
      seen[way] = [gone[0], gone.at(-1), back.length, turn(Math.round((await page.evaluate(() => window.phone3d.phone.state.yaw))))].join();
    }
    ok("a mouse that has gone while there was no body isn't found where it was", Object.values(seen).every((line) => line === "back,,0,207"), seen);
    await done(page);
  }

  { // a preset that keeps its name, and the fold in the light frame
    const page = await visit("clean&light");
    const out = await page.evaluate(async () => {
      const { attachPhone3D } = window.phone3d;
      const { rest, until, pictures, stands, calm } = window.edge;
      const root = document.getElementById("phone");
      const shape = { id: "mine", label: "Mine", width: 300, height: 600, cornerRadius: 33, bezelWidth: 1, insetPadding: 0, statusBarHeight: 40, trackWidth: 100, cutout: { kind: "none" }, homeIndicator: null, body: { width: 334, height: 634, cornerRadius: 50 } };
      root.preset = shape;
      await calm(root);
      const phone = attachPhone3D(root, { pose: "front" });
      const told = [];
      root.addEventListener("phone-sim-shape", ({ detail: { width, height, safe } }) => told.push([width, height, safe.top, safe.right].join("x")));
      await pictures(3);
      await stands(phone, 0);
      const cutout = { kind: "island", width: 90, height: 30, offset: 12, radius: 15 };
      const seen = {};
      for (const [name, change] of [["insets", { statusBarHeight: 80 }], ["size", { width: 340, body: { ...shape.body, width: 374 } }], ["a deeper body", { body3d: { depth: 90 } }], ["rounder corners", { cornerRadius: 150 }], ["on its side", { cutout }], ["other sides", { cutout, landscape: { statusBar: true, insets: "both" } }]]) {
        if (name === "on its side") root.orientation = "landscape";
        told.length = 0;
        const papers = [];
        const watch = new MutationObserver((list) => list.forEach(({ addedNodes }) => addedNodes.forEach((el) => papers.push(el.getAttribute("data-phone-sim-3d")))));
        watch.observe(document.querySelector("#place > [data-phone-sim-3d=over]"), { childList: true });
        root.preset = { ...shape, ...change };
        await until(() => told.length > 0);
        await calm(root); // told once, and not once more when the light frame is through with it
        await rest(phone);
        watch.disconnect();
        seen[name] = `${told.join()} ${papers.includes("paper")}`;
      }
      phone.destroy();
      root.orientation = "portrait";
      const folds = [];
      for (const fold of [0, 122, 180]) {
        root.preset = "iphone-duo";
        root.fold = fold;
        await calm(root);
        const light = attachPhone3D(root, { weight: "light" });
        folds.push(light.state.fold);
        light.destroy();
      }
      return { ...seen, folds: folds.join() };
    });
    ok("a preset that keeps its name and has other insets or another size is told, once and under its wallpaper", [out.insets, out.size, out["a deeper body"], out["rounder corners"], out["on its side"], out["other sides"]].join() === ["334x634x80x0", "374x634x40x0", "334x634x40x0", "334x634x44x0", "634x334x32x10", "634x334x32x54"].map((shape) => `${shape} true`).join(), out);
    ok("in the light frame the fold is the light frame's from the start", out.folds === "0,180,180", out.folds);
    await done(page);
  }
}

/** What lies along an edge, in pixels. */
export async function lines({ open, ok, done }) {
  const visit = visiting(open);

  { // nothing of the light frame's own body is left along the sheets: all is white here, so what isn't would be that
    const white = `
      html, body, .stage, .several, .app, .other { background: #fff !important; }
      .app-in, .pane, .several, [data-phone-sim-status-bar], [data-phone-sim-home-indicator], [data-phone-sim-cutout] { visibility: hidden !important; }
      [data-phone-sim-3d="body"], [data-phone-sim-3d="shadow"] { visibility: hidden !important; }
      phone-sim { --phone-sim-bg: #fff; }
      #place { transition: none !important; }`;
    const left = [];
    for (const dpr of [1, 1.5]) {
      for (const query of ["hold=exploded", "hold=front", "preset=iphone-duo&hold=open", "preset=iphone-duo&hold=half"]) {
        const page = await visit(`clean&ring=no&finish=black&${query}`, { deviceScaleFactor: dpr, reducedMotion: "reduce" });
        await page.addStyleTag({ content: white });
        await page.waitForTimeout(700); // the playground's own colours take their time
        for (const scale of [0.66, 0.83, 0.5]) {
          await page.addStyleTag({ content: `#place { scale: ${scale} !important; }` });
          for (const apart of [false, true]) {
            // Flat, as WebKit's screenshots know no perspective.
            await page.evaluate(async (exploded) => (window.phone3d.phone.set({ pose: "front", exploded }), await window.edge.rest(window.phone3d.phone)), apart);
            const shot = (await page.screenshot()).toString("base64");
            const dark = await page.evaluate(async (png) => {
              const image = Object.assign(new Image(), { src: `data:image/png;base64,${png}` });
              await image.decode();
              const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
              const c = canvas.getContext("2d");
              c.drawImage(image, 0, 0);
              const { data } = c.getImageData(0, 0, image.width, image.height);
              /** The longest straight line that isn't white, and the darkest of it all. */
              const out = [0, 255];
              const along = (long, wide, at) => {
                for (let j = 0; j < wide; j += 1) for (let i = 0, run = 0; i < long; i += 1) {
                  const v = data[at(i, j) * 4];
                  run = v < 247 ? run + 1 : 0;
                  [out[0], out[1]] = [Math.max(out[0], run), Math.min(out[1], v)];
                }
              };
              along(image.width, image.height, (x, y) => y * image.width + x);
              along(image.height, image.width, (y, x) => y * image.width + x);
              return out;
            }, shot);
            // Firefox lets a trace of the frame's own colour through round the corners, where a run is some px long.
            if (dark[0] > 20 || dark[1] < 200) left.push(`${query} ${dpr}x ${scale} ${apart ? "apart" : "together"}: ${dark[0]} px long, down to ${dark[1]}`);
          }
        }
        await done(page);
      }
    }
    ok("no line of the light frame's body lies along the page or the sheets, at any scale", left.length === 0, left);
  }

  { // the edge of the flash
    const rough = [];
    for (const dpr of [1, 2]) {
    const page = await visit("clean&ring=no&finish=burgundy&hold=back", { reducedMotion: "reduce", deviceScaleFactor: dpr });
    rough.push(...(await page.evaluate(async (ratio) => {
      const { phone } = window.phone3d;
      const out = [];
      for (const wide of [260, 330, 434]) {
        document.getElementById("phone").style.setProperty("--phone-sim-scale", String(wide / 434));
        for (const yaw of [180, 196, 207, 225]) {
          phone.set({ pose: { yaw, pitch: 3 }, torch: false });
          await window.edge.rest(phone);
          const canvas = window.edge.canvas(document.getElementById("phone"));
          const picture = () => canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
          const { data, width, height } = picture();
          // The flash is the light spot in the upper half that isn't in the body's colour: its middle and its size.
          const spot = [];
          for (let y = 0; y < height / 2; y += 1) for (let x = 0; x < width; x += 1) {
            const [r, g, b] = [0, 1, 2].map((k) => data[(y * width + x) * 4 + k]);
            if (g > 105 && b > 95 && r - b < 45) spot.push([x, y]);
          }
          // A glint elsewhere doesn't move the middle one of them.
          const mid = [0, 1].map((k) => spot.map((p) => p[k]).sort((a, b) => a - b)[spot.length >> 1]);
          const near = spot.filter(([x, y]) => Math.hypot(x - mid[0], y - mid[1]) < 30 * ratio);
          const [cx, cy] = [0, 1].map((k) => near.reduce((sum, p) => sum + p[k], 0) / near.length);
          const [rx, ry] = [0, 1].map((k) => (Math.max(...near.map((p) => p[k])) - Math.min(...near.map((p) => p[k])) + 1) / 2);
          const at = (x, y) => {
            const [i, j] = [Math.floor(x), Math.floor(y)];
            const [u, v] = [x - i, y - j];
            const p = (a, b) => data[(b * width + a) * 4];
            return (p(i, j) * (1 - u) + p(i + 1, j) * u) * (1 - v) + (p(i, j + 1) * (1 - u) + p(i + 1, j + 1) * u) * v;
          };
          // On the way out it gets dark, everywhere round the edge: how much darker than the body behind it.
          const steps = 64;
          const darker = Array.from({ length: steps }, (_, i) => {
            const a = (i / steps) * 2 * Math.PI;
            const on = (far) => at(cx + Math.cos(a) * rx * far, cy + Math.sin(a) * ry * far);
            return 1 - Math.min(...Array.from({ length: 16 }, (__, k) => on(0.8 + k * 0.03))) / on(1.45);
          });
          out.push([ratio, wide, yaw, near.length, ...[Math.min(...darker), darker.reduce((sum, v) => sum + v, 0) / steps].map((v) => Math.round(v * 100) / 100)]);
        }
      }
      return out;
    }, dpr)));
    await done(page);
    }
    // With gaps in it, as it once was, the least is 0 and the mean under 0.25.
    ok("the edge of the flash is dark all round, at every size and angle", rough.every(([, , , count, least, mean]) => count > 40 && least > 0.02 && mean > 0.28), rough);
  }

}

/** A hand that is still on the phone, what outlives `destroy()`, and what the frame tells in no attribute. */
export async function hands({ open, ok, near, turn, done, heard }) {
  const visit = visiting(open);

  { // fixed while a hand is on it
    const page = await visit("clean&hold=front");
    const held = await page.evaluate(async () => {
      const { phone } = window.phone3d;
      const { rest } = window.edge;
      await rest(phone);
      phone.hold("yaw", "pitch");
      phone.turn("yaw", 40);
      phone.set({ pose: "front", turnable: false });
      await rest(phone);
      const fixed = phone.state.yaw;
      phone.letGo("yaw", 0);
      phone.letGo("pitch", 0);
      phone.set({ turnable: true, pose: "back" });
      await rest(phone);
      return [fixed, phone.state.yaw];
    });
    ok("fixed while it is held, it goes to the front, and can be turned again later", turn(held[0]) === 0 && turn(held[1]) === 207, held);
    await page.evaluate(() => window.phone3d.phone.set({ pose: "front" }));
    await page.evaluate(() => window.edge.rest(window.phone3d.phone));
    const from = await page.evaluate(() => {
      const box = document.getElementById("phone").getBoundingClientRect();
      return [box.x + 3, box.y + box.height / 2];
    });
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(from[0] - 70, from[1], { steps: 5 });
    await heard(page, "move", [from[0] - 70, from[1]]);
    const dragged = await page.evaluate(async () => {
      const { phone } = window.phone3d;
      const { yaw } = phone.state;
      phone.set({ pose: "front", turnable: false });
      await window.edge.wait(60);
      return yaw;
    });
    await page.mouse.move(from[0] - 90, from[1], { steps: 3 });
    await page.mouse.up();
    await heard(page, "up", [from[0] - 90, from[1]]);
    const after = await page.evaluate(async () => (await window.edge.rest(window.phone3d.phone), window.phone3d.phone.state.yaw));
    ok("fixed in the middle of a drag, it goes to the front", dragged < -10 && Math.abs(after) % 360 === 0, [dragged, after]);
    await done(page);
  }

  { // not turnable, in a view of its own
    const page = await visit("clean&hold=angle");
    await page.evaluate(() => window.edge.rest(window.phone3d.phone));
    await page.focus("[data-phone-sim-3d=grip]");
    const before = await page.evaluate(async () => {
      window.phone3d.phone.set({ turnable: false });
      await window.edge.rest(window.phone3d.phone);
      return window.phone3d.phone.state.yaw;
    });
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowUp");
    const after = await page.evaluate(async () => (await window.edge.rest(window.phone3d.phone), [window.phone3d.phone.state.yaw, window.phone3d.phone.state.pitch]));
    ok("not turnable, it doesn't hear the arrow keys either, though it had the focus", before === after[0] && after[1] === 6, [before, after]);
    const keyboard = await page.evaluate(() => {
      const { phone } = window.phone3d;
      const grip = document.querySelector("[data-phone-sim-3d=grip]");
      const says = () => {
        const event = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
        grip.dispatchEvent(event);
        return [event.defaultPrevented, grip.tabIndex, grip.ariaLabel, document.activeElement === grip];
      };
      const off = says();
      phone.set({ turnable: true });
      const on = says();
      phone.set({ turnable: false });
      return { off, on, again: says() };
    });
    ok("the keys are the page's or the phone's at once, and the focus stays where it is", keyboard.off.join() === "false,-1,3D phone,true" && keyboard.on.join() === "true,0,3D phone, turned by the arrow keys,true" && keyboard.again.join() === keyboard.off.join(), keyboard);
    await done(page);
  }

  { // not turnable, while it is out of view
    const page = await visit("clean&hold=angle");
    await page.evaluate(async () => {
      const { phone } = window.phone3d;
      await window.edge.rest(phone);
      document.querySelector(".several").style.minHeight = "3000px";
      document.querySelector("[data-phone-sim-3d=grip]").focus({ preventScroll: true });
      window.scrollTo(0, 1500);
      await window.edge.wait(200);
      phone.set({ turnable: false });
      // Not how far it scrolls: in Playwright's WebKit an arrow key scrolls no page at all.
      window.kept = [];
      document.querySelector("main").addEventListener("keydown", (event) => window.kept.push(event.defaultPrevented));
      await window.edge.wait(100);
    });
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    const out = await page.evaluate(async () => {
      const { phone } = window.phone3d;
      window.scrollTo(0, 0);
      await window.edge.wait(300);
      await window.edge.rest(phone);
      return [window.kept.join(), phone.state.yaw, phone.state.pitch];
    });
    ok("not turnable and out of view, the arrow keys are left to the page and turn nothing", out[0] === "false,false" && out[1] === -32 && out[2] === 6, out);
    await done(page);
  }

  { // a drag that is no longer allowed
    const page = await visit("clean&hold=angle&ring=no");
    const start = async () => {
      const from = await page.evaluate(async () => {
        const { phone } = window.phone3d;
        phone.set({ pose: "angle", turnable: true });
        await window.edge.rest(phone);
        await window.edge.wait(700); // the page scales the frame
        const box = document.querySelector("[data-phone-sim-3d=grip]").getBoundingClientRect();
        return [box.x + 6, box.y + box.height / 2];
      });
      await page.mouse.move(...from);
      await page.mouse.down();
      return from;
    };
    /** Changes the options in the middle of a drag, goes on dragging, and lets go in full swing. */
    const cut = async (options, by = 60) => {
      const [x, y] = await start();
      if (by > 0) {
        await page.mouse.move(x + by, y + 20, { steps: 5 });
        await heard(page, "move", [x + by, y + 20]);
      }
      const held = await page.evaluate((next) => {
        const { phone } = window.phone3d;
        const { yaw } = phone.state;
        window.said = [];
        document.getElementById("phone").addEventListener("phone-sim-change", ({ detail }) => window.said.push(detail.pose));
        phone.set(next);
        return yaw;
      }, options);
      await page.mouse.move(x + by + 80, y + 20, { steps: 4 });
      await page.mouse.up();
      await heard(page, "up", [x + by + 80, y + 20]);
      return page.evaluate(async (yaw) => {
        const { phone } = window.phone3d;
        await window.edge.rest(phone);
        return { held: yaw, yaw: phone.state.yaw, pitch: phone.state.pitch, said: window.said };
      }, held);
    };
    const back = await cut({ pose: "back", turnable: false });
    ok("given another pose and no longer turnable in mid-drag, it goes to that pose", near(turn(back.yaw), 207, 0.1) && near(back.pitch, 7, 0.1) && back.said.every((pose) => pose === "back"), back);
    const stays = await cut({ turnable: false });
    ok("no longer turnable in mid-drag, it stays there, level and without a flick", near(turn(stays.held), 348.2, 1) && near(stays.yaw, stays.held, 0.1) && near(stays.pitch, 4, 0.1), stays);
    const pressed = await cut({ turnable: false }, 0);
    ok("no longer turnable when it was only pressed, it keeps its pose", turn(pressed.yaw) === 328 && pressed.pitch === 6 && pressed.said.length === 0, pressed);
    const control = await page.evaluate(async () => {
      const { phone } = window.phone3d;
      const { rest, wait } = window.edge;
      phone.set({ pose: "angle", turnable: true });
      await rest(phone);
      phone.hold("yaw");
      phone.turn("yaw", 12);
      phone.set({ turnable: false });
      await wait(150);
      const held = phone.state.yaw;
      phone.turn("yaw", 10);
      phone.letGo("yaw", 0, 40);
      await rest(phone);
      return [held, phone.state.yaw];
    });
    ok("a control of the page's own goes on holding and turning it", near(turn(control[0]), 340, 0.1) && near(control[1], 40, 0.1), control);
    await done(page);
  }

  for (const lost of [false, true]) { // what outlives destroy
    const page = await visit("clean&hold=angle");
    let send;
    const asked = new Promise((next) => (send = next));
    await page.route("**/late.png", async (route) => {
      await asked;
      await route.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
    });
    const back = () => page.evaluate(async () => {
      const { phone } = window.phone3d;
      phone.set({ pose: "back" });
      await window.edge.rest(phone);
      return window.edge.canvas(document.getElementById("phone")).toDataURL();
    });
    await back();
    await page.waitForTimeout(700); // the page scales the frame
    const marked = await back();
    const listens = await page.evaluate(async (lost) => {
      const { phone, attachPhone3D } = window.phone3d;
      const gl = window.spy.contexts[0];
      window.alive = 0;
      for (const [name, by] of [["createBuffer", 1], ["createTexture", 1], ["deleteBuffer", -1], ["deleteTexture", -1]]) {
        const own = gl[name].bind(gl);
        gl[name] = (what) => (by > 0 || what ? (window.alive += by) : 0, own(what));
      }
      const root = document.createElement("div");
      const { frame } = window.phone3d;
      root.innerHTML = `<phone-sim preset="android" finish="${frame.options.finish}" fit="none"></phone-sim>`;
      document.getElementById("stage").after(root);
      const mark = new Image();
      let listeners = 0;
      const add = mark.addEventListener.bind(mark);
      mark.addEventListener = (type, ...rest) => (type === "load" && (listeners += 1), add(type, ...rest));
      mark.src = "/late.png";
      window.late = new Promise((next) => add("load", next));
      const body = attachPhone3D(root.firstElementChild, { mark });
      body.set({ mark: "words" });
      body.set({ mark });
      const heard = listeners;
      // A context that goes takes what a body had in it, so that body would make it anew.
      const ext = gl.getExtension("WEBGL_lose_context");
      if (lost) ext.loseContext();
      if (lost) await window.edge.wait(100);
      body.destroy();
      if (lost) ext.restoreContext();
      if (lost) await window.edge.wait(700);
      await window.edge.rest(phone);
      phone.set({});
      await window.edge.wait(100);
      return [heard, window.alive];
    }, lost);
    send();
    const alive = await page.evaluate(async () => (await window.late, await window.edge.wait(60), window.alive));
    const when = lost ? "after the context was lost and came back" : "with another phone there";
    ok(`${when}, a picture that comes after destroy() takes no memory`, alive === listens[1], [listens, alive]);
    ok(`${when}, it isn't painted on another phone`, (await back()) === marked);
    ok(`${when}, a picture that is waited for is waited for once`, listens[0] === 1, listens);
    await done(page);
  }

  { // two phones in one scroller that isn't positioned
    const page = await visit("clean&light");
    const out = await page.evaluate(async () => {
      const { attachPhone3D } = window.phone3d;
      const { wait, rest, canvas } = window.edge;
      const box = document.createElement("div");
      box.style.cssText = "overflow:auto;width:400px;height:420px";
      const one = `<div><phone-sim preset="android" finish="sage" fit="none"><p>Page</p></phone-sim></div>`;
      box.innerHTML = one + one;
      document.getElementById("stage").before(box);
      const [a, b] = box.querySelectorAll("phone-sim");
      const [first, other] = [a, b].map((root) => attachPhone3D(root, { pose: "front" }));
      await rest(first);
      await rest(other);
      const off = () => {
        const [p, q] = [b, canvas(b)].map((el) => el.getBoundingClientRect());
        return Math.abs(p.y + p.height / 2 - q.y - q.height / 2);
      };
      first.destroy();
      box.scrollTop = 300;
      await wait(100);
      const apart = off();
      const marked = box.hasAttribute("data-phone-sim-ground");
      other.destroy();
      return { apart, marked, left: box.hasAttribute("data-phone-sim-ground") };
    });
    ok("the first of two phones to go leaves the other its place in the scroller", out.apart < 0.6 && out.marked && !out.left, out);
    await done(page);
  }

  { // a finish changed while the light frame is there
    /** The middle colour of what the body covers. */
    const colour = (page) =>
      page.evaluate(() => {
        const canvas = window.edge.canvas(document.getElementById("phone"));
        const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
        const sum = [0, 0, 0, 0];
        for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 250) [0, 1, 2, 3].forEach((k) => (sum[k] += k === 3 ? 1 : data[i + k]));
        return sum.slice(0, 3).map((v) => v / sum[3]);
      });
    const apart = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
    const fresh = await visit("clean&hold=angle&ring=no&finish=sage");
    await fresh.evaluate(() => window.edge.rest(window.phone3d.phone));
    await fresh.waitForTimeout(700);
    await fresh.evaluate(() => (window.phone3d.phone.set({}), window.edge.rest(window.phone3d.phone)));
    const wanted = await colour(fresh);
    await done(fresh);
    for (const how of ["the context was lost", "the frame was off"]) {
      const page = await visit("clean&hold=angle&ring=no&finish=orange");
      await page.evaluate(() => window.edge.rest(window.phone3d.phone));
      const before = await colour(page);
      await page.evaluate(async (lost) => {
        const root = document.getElementById("phone");
        const ext = window.spy.contexts[0].getExtension("WEBGL_lose_context");
        const { wait, rest } = window.edge;
        if (lost) ext.loseContext();
        else root.active = false;
        await wait(700);
        window.phone3d.frame.set({ finish: "sage" });
        await wait(100);
        if (lost) ext.restoreContext();
        else root.active = true;
        await wait(700);
        window.phone3d.phone.set({});
        await rest(window.phone3d.phone);
      }, how === "the context was lost");
      const now = await colour(page);
      ok(`a finish given while ${how} is there when the body is back`, apart(now, wanted) < 0.5 && apart(now, before) > 5, [now, wanted, before]);
      await done(page);
    }
  }

  { // no size
    const page = await visit("clean&hold=angle&ring=no");
    const out = await page.evaluate(async () => {
      const { phone, attachPhone3D } = window.phone3d;
      const { rest, wait, traces, canvas } = window.edge;
      const root = document.getElementById("phone");
      const place = document.getElementById("place");
      await rest(phone);
      await wait(700);
      phone.set({});
      await rest(phone);
      const picture = canvas(root).toDataURL();
      const at = phone.toScreen(50, 50);
      const events = [];
      root.addEventListener("phone-sim-change", ({ detail }) => events.push(detail.weight));
      place.style.display = "none";
      await wait(100);
      phone.set({ pose: "angle" });
      await wait(100);
      const none = { style: root.style.cssText.includes("NaN"), at: phone.toScreen(50, 50), local: phone.toLocal(600, 300) };
      place.style.display = "";
      await rest(phone);
      await wait(800); // the page scales the frame
      const back = phone.toScreen(50, 50);
      const same = [picture === canvas(root).toDataURL(), back === null ? null : Math.hypot(back.x - at.x, back.y - at.y)];
      // One that has no size from the start: hidden by itself, so our elements beside it would show.
      const box = document.createElement("div");
      box.innerHTML = `<phone-sim preset="android" finish="sage" fit="none" style="display:none"><p>Page</p></phone-sim>`;
      document.getElementById("stage").before(box);
      const own = box.firstElementChild;
      const other = attachPhone3D(own, { pose: "angle", ring: true });
      await wait(150);
      const hidden = [traces(own).filter((name) => !name.startsWith("--")), own.style.cssText.includes("NaN"), other.toScreen(9, 9)];
      own.style.display = "";
      await rest(other);
      const [p, q] = [own, canvas(own)].map((el) => el.getBoundingClientRect());
      const shown = [traces(own).includes("body"), own.style.cssText.includes("NaN"), other.toScreen(200, 400) !== null, q.height > 800, Math.abs(p.x + p.width / 2 - q.x - q.width / 2) < 40];
      return { none, same, events, hidden, shown };
    });
    ok("without a size it says of no point where it is, and writes no nonsense", !out.none.style && out.none.at === null && out.none.local === null, out.none);
    ok("with its size back it is as it was", out.same[0] && out.same[1] < 0.1 && out.events.length === 0, [out.same, out.events]);
    ok("attached without a size, nothing is drawn", out.hidden[0].length === 0 && !out.hidden[1] && out.hidden[2] === null, out.hidden);
    ok("and it is there when it gets one", out.shown.join() === "true,false,true,true,true", out.shown);
    await done(page);

    const folded = await visit("clean&preset=iphone-duo&hold=half");
    const second = await folded.evaluate(async () => {
      const { phone } = window.phone3d;
      const { rest, wait } = window.edge;
      const root = document.getElementById("phone");
      const pane = document.getElementById("second");
      const look = () => [getComputedStyle(pane).visibility, phone.toScreen(50, 50, "second") !== null].join();
      await rest(phone);
      const out = [look()];
      root.style.display = "none"; // the frame alone: the pane beside it still has room
      await wait(150);
      out.push(look());
      root.style.display = "";
      await rest(phone);
      await wait(100);
      return [...out, look()];
    });
    ok("the second pane goes with the body, and comes back with it", second.join(" ") === "visible,true hidden,false visible,true", second);
    await done(folded);
  }

  { // the ring as light, and as ink on a light page
    const page = await visit("clean&hold=angle", { reducedMotion: "reduce" });
    await page.addStyleTag({ content: `
      html, body, .stage { background: var(--ground) !important; }
      .word, #pool, .several, [data-phone-sim-3d="shadow"] { visibility: hidden !important; }
      #place { transition: none !important; }` });
    await page.waitForTimeout(700); // the playground's own colours take their time
    /** What is under the phone, where only the ring is, pixel by pixel. */
    const shoot = async (ground, colour, cover) => {
      const top = await page.evaluate(async ([back, ring, much]) => {
        document.documentElement.style.setProperty("--ground", back);
        const { style } = document.getElementById("phone");
        style.setProperty("--phone-sim-ring", ring);
        if (much === null) style.removeProperty("--phone-sim-ring-cover");
        else style.setProperty("--phone-sim-ring-cover", much);
        await window.edge.rest(window.phone3d.phone);
        return Math.ceil(document.getElementById("phone").getBoundingClientRect().bottom + 12);
      }, [ground, colour, cover]);
      const shot = (await page.screenshot({ clip: { x: 200, y: top, width: 800, height: 850 - top } })).toString("base64");
      return page.evaluate(async (png) => {
        const image = Object.assign(new Image(), { src: `data:image/png;base64,${png}` });
        await image.decode();
        const c = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height }).getContext("2d");
        c.drawImage(image, 0, 0);
        return [...c.getImageData(0, 0, image.width, image.height).data];
      }, shot);
    };
    const bright = (data) => Array.from({ length: data.length / 4 }, (_, i) => {
      const [r, g, b] = [0, 1, 2].map((k) => data[i * 4 + k] / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    });
    const dark = await shoot("#000", "#fff", null);
    const onDark = bright(dark).map((v) => (v + 0.05) / 0.05);
    const seen = onDark.map((v, i) => [v, i]).filter(([v]) => v > 1.5).map(([, i]) => i);
    /** How a black ring stands out on white, against a white one on black: the share of its pixels that do as well, and the mean of both. */
    const compare = async (cover) => {
      const light = bright(await shoot("#fff", "#000", cover)).map((v) => 1.05 / (v + 0.05));
      const mean = (list) => seen.reduce((sum, i) => sum + list[i], 0) / seen.length;
      return [seen.filter((i) => light[i] >= onDark[i] * 0.97).length / seen.length, mean(light), mean(onDark)].map((v) => Math.round(v * 100) / 100);
    };
    const [ink, asLight] = [await compare("1"), await compare(null)];
    // Some 5 % of the pixels fall a little short; the mean is well above.
    ok("as ink the ring stands out on white at least as it does on black as light", seen.length > 500 && ink[0] > 0.9 && ink[1] >= ink[2] && asLight[1] < ink[1] / 1.5, { pixels: seen.length, ink, asLight });
    const [same, none] = [await shoot("#000", "#fff", "0.3"), await shoot("#fff", "#000", "0")].map((data, i) => data.filter((v, k) => v !== (i === 0 ? dark[k] : 255)).length);
    ok("a cover of 0.3 is what it is without one, and black light with none is nothing", same === 0 && none === 0, [same, none]);
    const green = await shoot("#fff", "#00a050", "1");
    let off = Infinity;
    for (let i = 0; i < green.length; i += 4) off = Math.min(off, Math.max(...[0, 160, 80].map((v, k) => Math.abs(green[i + k] - v))));
    ok("ink is in its own colour", off < 12, off);
    await done(page);
  }

  { // another display
    const page = await visit("clean&hold=angle&ring=no", {
      init: () => {
        // No engine here can move a window to another display, so the page is told that it was.
        const own = window.matchMedia.bind(window);
        window.dpr = { now: 1, asked: [] };
        Object.defineProperty(window, "devicePixelRatio", { get: () => window.dpr.now });
        window.matchMedia = (query) => {
          const list = own(query);
          if (!query.includes("resolution")) return list;
          const fake = new EventTarget();
          window.dpr.asked.push(fake);
          const add = fake.addEventListener.bind(fake);
          fake.heard = 0;
          fake.addEventListener = (type, run, options) => {
            fake.heard += 1;
            options?.signal?.addEventListener("abort", () => (fake.heard -= 1));
            add(type, run, options);
          };
          const drop = fake.removeEventListener.bind(fake);
          fake.removeEventListener = (...all) => ((fake.heard -= 1), drop(...all));
          return fake;
        };
        window.dpr.move = (to) => {
          window.dpr.now = to;
          for (const fake of window.dpr.asked.splice(0)) fake.dispatchEvent(new Event("change"));
        };
      },
    });
    const sizes = await page.evaluate(async () => {
      const { phone } = window.phone3d;
      const { rest, wait, canvas } = window.edge;
      const root = document.getElementById("phone");
      await rest(phone);
      await wait(700);
      const out = [];
      for (const to of [1, 2, 1]) {
        if (window.dpr.now !== to) window.dpr.move(to);
        const ratio = () => canvas(root).width / Number.parseFloat(getComputedStyle(canvas(root)).width);
        for (let i = 0; i < 100 && Math.abs(ratio() - to) > 0.01; i += 1) await wait(50);
        out.push(ratio());
      }
      phone.destroy();
      return [...out, window.dpr.asked.reduce((sum, { heard }) => sum + heard, 0)];
    });
    ok("at rest, a display with other pixels gets a picture of its own, each time, until destroy()", near(sizes[0], 1, 0.01) && near(sizes[1], 2, 0.01) && near(sizes[2], 1, 0.01) && sizes[3] === 0, sizes);
    await done(page);
  }

  { // told by the event alone, or before the frame has said it: React, then the element
    const page = await visit("clean&light");
    await page.addScriptTag({ content: await reactPage(), type: "module" });
    await page.waitForFunction(() => window.app !== undefined);
    const out = await page.evaluate(async () => {
      const { React, createRoot, PhoneSim, defineDevicePreset, attachPhone3D } = window.app;
      const { rest, calm, canvas, pixels, differ } = window.edge;
      const shape = { width: 300, height: 600, cornerRadius: 33, body: { width: 334, height: 634, cornerRadius: 50 } };
      const lens = [[167, 90, 48]];
      const plain = defineDevicePreset({ id: "mine", ...shape });
      const deep = defineDevicePreset({ id: "mine", ...shape, body3d: { depth: 90, plate: [167, 90, 60, 60, 60, 16], lens } });
      const other = defineDevicePreset({ id: "other", ...shape, body3d: { depth: 20, plate: [90, 90, 60, 60, 60, 16], lens: [[90, 90, 40]] } });
      const place = document.createElement("div");
      place.style.cssText = "padding:60px;width:600px";
      document.getElementById("stage").before(place);
      const look = { pose: "back", turnable: true };
      const events = [];
      place.addEventListener("phone-sim-change", ({ detail }) => events.push(detail.preset));
      /** The pictures of one frame through three presets, and of a new frame for each. */
      const run = async (make) => {
        const pictures = [];
        const [show, end] = make();
        await show(plain);
        let phone = attachPhone3D(place.querySelector("[data-phone-sim]"), look);
        for (const preset of [plain, deep, other, plain]) {
          await show(preset);
          await rest(phone);
          pictures.push(pixels(canvas(place.querySelector("[data-phone-sim]"))));
        }
        phone.destroy();
        const wanted = [];
        for (const preset of [plain, deep, other]) {
          await show(preset);
          await calm(place);
          phone = attachPhone3D(place.querySelector("[data-phone-sim]"), look);
          await rest(phone);
          wanted.push(pixels(canvas(place.querySelector("[data-phone-sim]"))));
          phone.destroy();
        }
        end();
        place.replaceChildren();
        const [a, b, c] = wanted;
        return { off: [a, b, c, a].map((picture, i) => differ(picture, pictures[i])), kinds: [differ(a, b), differ(b, c), differ(a, c)] };
      };
      const react = await run(() => {
        const box = document.createElement("div");
        place.append(box);
        const root = createRoot(box);
        /** Says when React has drawn it and run its effects: the frame's own run before those of what it stands in. */
        const Said = ({ said, children }) => (React.useEffect(said), children);
        const show = (preset) => new Promise((said) => root.render(React.createElement(Said, { said }, React.createElement(PhoneSim, { preset, finish: "sage", fit: "none" }, "Page"))));
        return [show, () => root.unmount()];
      });
      return { react, events: events.length };
    });
    ok("in React the body follows every preset, also one that differs in its body3d alone", Math.max(...out.react.off) < 0.001 && Math.min(...out.react.kinds) > 0.01, out);
    await done(page);

    const plainPage = await visit("clean&light");
    const element = await plainPage.evaluate(async () => {
      const { attachPhone3D } = window.phone3d;
      const { rest, wait, canvas, pixels, differ } = window.edge;
      const root = document.getElementById("phone");
      const shape = { width: 300, height: 600, cornerRadius: 33, bezelWidth: 1, insetPadding: 0, statusBarHeight: 40, trackWidth: 100, label: "Mine", cutout: { kind: "none" }, homeIndicator: null, body: { width: 334, height: 634, cornerRadius: 50 } };
      const [plain, deep] = [{ id: "mine", ...shape }, { id: "mine", ...shape, body3d: { depth: 90 } }];
      root.preset = plain;
      await wait(600);
      const phone = attachPhone3D(root, { pose: "back" });
      await rest(phone);
      const before = pixels(canvas(root));
      root.preset = deep;
      let between = false;
      for (let i = 0; i < 60 && !between; i += 1) {
        await new Promise(requestAnimationFrame);
        between = phone.state.moving;
      }
      await rest(phone);
      const after = pixels(canvas(root));
      phone.destroy();
      await wait(600);
      const again = attachPhone3D(root, { pose: "back" });
      await rest(again);
      return [differ(before, after), differ(after, pixels(canvas(root))), between];
    });
    ok("the element's body follows a preset that differs in its body3d alone, and glides to it", element[0] > 0.01 && element[1] < 0.001 && element[2], element);
    await done(plainPage);
  }
}

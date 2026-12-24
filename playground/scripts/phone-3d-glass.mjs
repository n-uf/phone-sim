#!/usr/bin/env node
// Does the live page lie on the drawn glass, in pixels, in every engine? Paints a magenta dot near each corner of each
// pane, finds it in what the browser shows, and compares it with where the body has that point (`toScreen`): in every
// way to hold the phone, and while it is being turned by hand.
//
//   PW=<playwright folder> ENGINES=chromium,firefox,webkit node scripts/phone-3d-glass.mjs [--url http://localhost:5173] [--shift]
//
// It needs a Playwright that has the engines and records videos (PW; PLAYWRIGHT_BROWSERS_PATH says where they are).
// WebKit is read from a video, because its screenshots leave perspective out, even of a plain square; so is every drag.
// The body's own picture is asked too: along the edge of each pane it is open just inside and shut just outside. DPR=2 looks at a dense screen, FRAMES=<folder> keeps the pictures, and `--shift` moves the
// dots to prove that the check can fail.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { startOptions, startPlayground } from "./playground-server.mjs";

const playwright = createRequire(import.meta.url)(process.env.PW ?? "playwright-core");
const shift = process.argv.includes("--shift");
const dpr = Number(process.env.DPR ?? 1);
const at = process.argv.indexOf("--url");
const server = await startPlayground(at < 0 ? null : process.argv[at + 1]);
const size = { width: 1440, height: 900 };
const dir = mkdtempSync(`${tmpdir()}/glass-`);
const duo = (hold) => `preset=iphone-duo&hold=${hold}`;
const HOLDS = ["hold=angle", "hold=front", "hold=landscape", "hold=secondary", "hold=exploded", "preset=android&hold=angle", ...["open", "upright", "half", "laptop", "standing", "closed"].map(duo), "drag", `${duo("half")}&drag`];
const reading = await playwright.chromium.launch();
const reader = await reading.newPage();
let bad = 0;

for (const engine of (process.env.ENGINES ?? "chromium").split(",")) {
  const mac = process.platform === "darwin" ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] : [];
  const browser = await playwright[engine].launch(startOptions(engine, { args: mac }));
  for (const hold of shift ? HOLDS.slice(0, 1) : HOLDS) {
    const drag = hold.endsWith("drag");
    const film = engine === "webkit" || drag;
    const k = film ? 1 : dpr;
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: dpr, ...(film ? { recordVideo: { dir, size } } : null) });
    const page = await context.newPage();
    page.on("pageerror", (error) => console.log("     ", engine, hold, error.message));
    await page.goto(`${server.url}/3d.html?clean&finish=black&${hold}`);
    await page.waitForFunction(() => window.phone3d !== undefined);
    await page.waitForTimeout(400);
    await page.waitForFunction(() => !window.phone3d.phone.state.moving, null, { polling: 100 });
    await page.waitForTimeout(700); // the page scales the frame
    let hand = [0, 0];
    if (drag) {
      // Take hold of the body beside the page, and pull.
      hand = await page.evaluate(() => {
        const box = document.querySelector("[data-phone-sim-3d=grip]").getBoundingClientRect();
        for (let x = box.x + 1; x < box.right; x += 2) {
          const y = box.y + box.height / 2;
          if (document.elementFromPoint(x, y)?.getAttribute("data-phone-sim-3d") === "grip") return [x, y];
        }
        return null;
      });
      await page.mouse.move(...hand);
      await page.mouse.down();
      for (let i = 1; i <= 10; i += 1) {
        await page.mouse.move(hand[0] + i * 5, hand[1] + i);
        await page.waitForTimeout(16);
      }
      await page.waitForTimeout(200);
    }
    const asked = await page.evaluate((shifted) => {
      const { phone } = window.phone3d;
      const root = document.getElementById("phone");
      const out = [];
      const canvas = document.querySelector("[data-phone-sim-3d=body]");
      const box = canvas.getBoundingClientRect();
      const picture = canvas.getContext("2d");
      /** How far the body covers a point of a pane, 0 to 1. */
      const covered = (x, y, pane) => {
        const p = phone.toScreen(x, y, pane);
        return picture.getImageData(((p.x - box.x) / box.width) * canvas.width, ((p.y - box.y) / box.height) * canvas.height, 1, 1).data[3] / 255;
      };
      let edges = 0;
      for (const pane of ["main", "second"]) {
        const el = pane === "main" ? root : document.getElementById("second");
        const corner = phone.toScreen(0, 0, pane);
        if (corner === null) continue;
        const css = getComputedStyle(root);
        const half = (name) => Number.parseFloat(css.getPropertyValue(name)) || 0;
        const [w, h] = pane === "main" ? [root.clientWidth - half("--phone-sim-beside-right"), root.clientHeight - half("--phone-sim-beside-top") - half("--phone-sim-beside-bottom")] : [el.clientWidth, el.clientHeight];
        const inset = 74;
        if (!root.hasAttribute("data-phone-sim-exploded")) {
          for (const [spot, length] of [[(v) => [v, h / 2], w], [(v) => [w / 2, v], h]]) {
            for (const [edge, inwards] of [[0, 1], [length, -1]]) {
              // Across the hinge the other display goes on, so there only the inside is asked.
              const outside = covered(...spot(edge - inwards * 4), pane);
              const hinge = root.dataset.phoneSimPosture === "folded" && root.dataset.phoneSimPreset === "iphone-duo";
              if (covered(...spot(edge + inwards * 4), pane) > 0.75 || (outside < 0.99 && !hinge)) edges += 1;
            }
          }
        }
        const by = shifted ? 6 : 0;
        for (const [x, y] of [[inset, inset], [w - inset, inset], [inset, h - inset], [w - inset, h - inset]]) {
          const dot = document.createElement("i");
          dot.style.cssText = `position:absolute;z-index:99;left:${x - 8 + by}px;top:${y - 8 + by + (pane === "main" ? half("--phone-sim-beside-top") : 0)}px;width:16px;height:16px;background:#f0f`;
          el.append(dot);
          out.push(phone.toScreen(x, y, pane));
        }
      }
      return { points: out, edges };
    }, shift);
    const want = asked.points;
    // A hand never keeps still, and a browser may draw a layer that changes in every frame in another way than one at rest.
    if (drag) {
      for (let i = 0; i < 90; i += 1) {
        await page.mouse.move(hand[0] + 50 + (i % 3) - 1, hand[1] + 10);
        await page.waitForTimeout(12);
      }
    } else await page.waitForTimeout(film ? 1500 : 300);
    let source;
    if (film) {
      const video = page.video();
      await context.close();
      source = `data:video/webm;base64,${readFileSync(await video.path()).toString("base64")}`;
    } else source = `data:image/png;base64,${(await page.screenshot()).toString("base64")}`;
    const { found, frame } = await reader.evaluate(
      async ([src, points, scale]) => {
        const c = document.createElement("canvas");
        const g = c.getContext("2d", { willReadFrequently: true });
        if (src.startsWith("data:video")) {
          const v = Object.assign(document.createElement("video"), { muted: true, src });
          await new Promise((next, stop) => Object.assign(v, { onloadeddata: next, onerror: () => stop(new Error("video")) }));
          v.currentTime = Math.max(0, v.duration - 0.3);
          await new Promise((next) => (v.onseeked = next));
          [c.width, c.height] = [v.videoWidth, v.videoHeight];
          g.drawImage(v, 0, 0);
        } else {
          const image = Object.assign(new Image(), { src });
          await image.decode();
          [c.width, c.height] = [image.width, image.height];
          g.drawImage(image, 0, 0);
        }
        const { data } = g.getImageData(0, 0, c.width, c.height);
        const sums = points.map(() => [0, 0, 0]);
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] < 170 || data[i + 2] < 170 || data[i + 1] > 110) continue;
          const x = (((i / 4) % c.width) + 0.5) / scale;
          const y = (Math.floor(i / 4 / c.width) + 0.5) / scale;
          const far = points.map((p) => Math.hypot(p.x - x, p.y - y));
          const own = sums[far.indexOf(Math.min(...far))];
          own[0] += x;
          own[1] += y;
          own[2] += 1;
        }
        return { found: sums.map(([x, y, n], i) => (n > 20 ? Math.hypot(x / n - points[i].x, y / n - points[i].y) : null)), frame: c.toDataURL("image/png") };
      },
      [source, want, k],
    );
    if (process.env.FRAMES) {
      mkdirSync(process.env.FRAMES, { recursive: true });
      writeFileSync(`${process.env.FRAMES}/${engine}-${hold.replace(/[=&]/g, "-")}.png`, Buffer.from(frame.split(",")[1], "base64"));
    }
    if (!film) await context.close();
    const seen = found.filter((v) => v !== null);
    const worst = Math.max(...seen);
    const pass = seen.length === found.length && worst < 1.8 && asked.edges === 0;
    if (!pass) bad += 1;
    console.log(pass ? "ok  " : "FAIL", engine, hold, `${worst.toFixed(1)} px, ${seen.length} of ${found.length} dots seen${asked.edges > 0 ? `, ${asked.edges} edges off the body's glass` : ""}`);
  }
  await browser.close();
}
await reading.close();
await server.stop();
console.log(bad === 0 ? "all on the glass" : `${bad} FAILED`);
process.exit(bad === 0 ? 0 : 1);

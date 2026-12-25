// The stage around the phone, as far as node can tell: where everything stands (src/stage/plan.mjs), the sums the stylesheet
// repeats for the first picture, the sizes the pages state, and how the site is hosted. The rest needs a browser:
// ./stage-spec.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DEVICE_PRESETS, resolvePhoneGeometry } from "@n-uf/phone-sim";
import { STAGE } from "../src/lib/home.mjs";
import { kilobytes, measureSizes } from "../src/lib/sizes.mjs";
import { POCKET, WIDE } from "../src/lib/marks.mjs";
import { ARCS, between, plan, planPocket, roomFor, smooth, wordsIn } from "../src/stage/plan.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const WINDOWS = [[1920, 1080], [1440, 900], [1280, 680], [1100, 760], [900, 800], [860, 640]];
const box = (preset, orientation = "portrait", fold = 180) => resolvePhoneGeometry(preset, { finish: "burgundy", orientation, fold });

test("every phone stands whole between the window's edges, in both views", () => {
  for (const [width, height] of WINDOWS) {
    for (const preset of Object.keys(DEVICE_PRESETS)) {
      for (const orientation of ["portrait", "landscape"]) {
        const phone = box(preset, orientation);
        for (const view of [0, 1]) {
          const { gx, gy, k } = plan(view, { width, height }, phone);
          const [x, y] = [width / 2 + gx, height / 2 + gy];
          const [w, h] = [(phone.width * k) / 2, (phone.height * k) / 2];
          assert.ok(x - w >= 0 && x + w <= width && y - h >= 0 && y + h <= height - 60, `${preset}, ${orientation}, view ${view}, ${width}×${height}`);
        }
      }
    }
  }
});

test("the controls have places of their own: none moves for another phone, and no phone reaches one", () => {
  for (let width = 860; width <= 2600; width += 20) {
    for (const view of [0, 1]) {
      const { reach, beside, words } = roomFor(view, width);
      const middle = width / 2 + (view === 0 ? 0.21 * width : 0);
      const at = `${width}, view ${view}`;
      assert.ok(reach > 100, `${at}: ${reach}`);
      assert.ok(middle + reach + beside <= width - 13.5 && middle - reach - beside >= (view === 0 ? words + 24 : 14), `${at}: edges`);
      const places = new Set();
      for (const preset of Object.keys(DEVICE_PRESETS)) {
        for (const orientation of ["portrait", "landscape"]) {
          for (const fold of preset === "iphone-duo" ? [0, 90, 180] : [180]) {
            const phone = box(preset, orientation, fold);
            const { k, shelf, fold: arc, tilt, dots } = plan(view, { width, height: 1300 }, phone);
            places.add([shelf, arc, tilt, dots].join());
            assert.ok((phone.width * k) / 2 <= reach, `${at}: ${preset}, ${orientation}, ${fold}`);
          }
        }
      }
      assert.equal(places.size, 1, at);
    }
  }
});

test("on a narrow page every phone stands whole between the header, the controls and the words", () => {
  for (const [width, height] of [[320, 568], [360, 640], [390, 664], [390, 844], [430, 860], [768, 1024], [859, 1180]]) {
    for (const preset of Object.keys(DEVICE_PRESETS)) {
      for (const orientation of ["portrait", "landscape"]) {
        for (const fold of preset === "iphone-duo" ? [0, 90, 180] : [180]) {
          const phone = box(preset, orientation, fold);
          const { gx, gy, k } = planPocket({ width, height }, phone);
          const [w, h, y] = [(phone.width * k) / 2, (phone.height * k) / 2, height / 2 + gy];
          const at = `${preset}, ${orientation}, ${fold}, ${width}×${height}: ${k.toFixed(3)}`;
          assert.equal(gx, 0);
          // The smallest there is, and 0.2 is the smallest a phone is drawn: only there may it reach under the controls.
          assert.ok(k === 0.2 || 2 * w <= width - 2 * 62 + 0.01, `${at}, wide`);
          assert.ok(y - h >= 53.9 && y + h + 207 * k + 46 <= height - wordsIn(height) + 0.1, `${at}, high`);
        }
      }
    }
  }
});

test("on a narrow page the phone keeps clear of the camera and the home bar of a real phone", () => {
  const phone = box("iphone-18-pro");
  const edges = { top: 59, bottom: 34 };
  const [plain, clear] = [planPocket({ width: 402, height: 874 }, phone), planPocket({ width: 402, height: 874 }, phone, "", edges)];
  const top = ({ gy, k }) => 874 / 2 + gy - (phone.height * k) / 2;
  assert.ok(top(plain) >= 53.9 && top(clear) >= 54 + edges.top - 0.1, `${top(plain)}, ${top(clear)}`);
  assert.ok(874 / 2 + clear.gy + (phone.height * clear.k) / 2 + 207 * clear.k + 46 <= 874 - wordsIn(874) - edges.bottom + 0.1);
});

test("the first picture of a narrow page is made of the same sums", () => {
  const css = read("../src/components/stage/stage.css");
  const { width, height } = box("iphone-18-pro");
  assert.ok(css.includes("--_foot: calc(clamp(186px, 28.5cqh, 290px) + var(--edge-bottom));"), "the words' part");
  assert.ok(css.includes(`atan2(100cqw - 124px, ${Math.round(width * 1.04)}px)`), "width");
  assert.ok(css.includes(`atan2(var(--_zone), ${height + 207}px)`), "height");
  for (const h of [500, 700, 900, 1200]) assert.equal(wordsIn(h), Math.max(186, Math.min(290, h * 0.285)));
  for (const sheet of ["../src/components/stage/stage.css", "../src/stage/stage-late.css", "../src/styles/home.css"]) assert.ok(read(sheet).includes(`@media ${POCKET} {`), sheet);
});

test("the stylesheets and the scripts agree on where the stage begins, and where the arcs do", () => {
  const [first, late] = ["../src/components/stage/stage.css", "../src/stage/stage-late.css"];
  for (const sheet of [first, late, "../src/styles/home.css", "../src/styles/site.css"]) assert.ok(read(sheet).includes(`@media ${WIDE} {`), sheet);
  for (const sheet of [first, late]) assert.ok(read(sheet).includes(`@container (max-width: ${ARCS - 0.1}px)`), sheet);
});

test("the way between the views starts and ends at them", () => {
  const room = { width: 1440, height: 900 };
  const [from, to] = [plan(0, room, box("iphone-18-pro")), plan(1, room, box("iphone-18-pro"))];
  assert.deepEqual(between(from, to, 0), from);
  assert.deepEqual(between(from, to, 1), to);
  assert.deepEqual([smooth(0.2, 0.4, 0.1), smooth(0.2, 0.4, 0.3), smooth(0.2, 0.4, 0.9)].map((v) => Number(v.toFixed(6))), [0, 0.5, 1]);
});

test("the stylesheet's sums for the first picture are made for the phone the page starts with", () => {
  const { width, height } = box("iphone-18-pro");
  const css = read("../src/components/stage/stage.css");
  assert.ok(css.includes(`atan2(var(--_free), ${Math.round((width + 40) * 1.04)}px)`), "width");
  assert.ok(css.includes(`atan2(100cqh - 96px - var(--_low), ${height + 40 + 236}px)`), "height");
  assert.ok(read("../src/styles/home.css").includes(`atan2(var(--side), ${height}px)`), "the light phone");
});

test("each part of the library has a size, and the frame's is the 17 KB the page speaks of", async () => {
  const sizes = await measureSizes();
  assert.deepEqual(Object.keys(sizes), ["frame", "3d", "touch"]);
  assert.equal(kilobytes(sizes.frame, 0), "17 KB");
  for (const [part, bytes] of Object.entries(sizes)) assert.ok(bytes > 4000 && bytes < 21000, `${part}: ${bytes}`);
});

test("no size is typed by hand in the words of the pages", () => {
  assert.doesNotMatch(read("../src/lib/home.mjs"), /\d\s?KB/);
  assert.doesNotMatch(read("../src/pages/index.astro"), /\d\s?KB/);
});

test("every posture of the library has a word", async () => {
  const { posturesFor } = await import("@n-uf/phone-sim/controls");
  const ids = new Set(["iphone-18-pro", "iphone-duo"].flatMap((preset) => posturesFor(preset, "3d").map(({ id }) => id)));
  assert.deepEqual(Object.keys(STAGE.postures.words).sort(), [...ids].sort());
});

test("the site is built from the repository's root, so the library is built first, and only hashed files are kept for good", () => {
  const config = JSON.parse(read("../vercel.json"));
  const scripts = JSON.parse(read("../../../package.json")).scripts;
  assert.equal(config.buildCommand, "cd ../.. && pnpm web:build");
  assert.match(scripts["web:build"], /^pnpm build && /);
  assert.deepEqual([config.framework, config.outputDirectory, config.trailingSlash], ["astro", "dist", true]);
  // The host allows a hundred deployments a day, and one that a rule says no to isn't made at all. One yes is enough there.
  assert.equal(config.git.deploymentEnabled.main, true);
  const forever = config.headers.filter(({ headers }) => headers.some(({ value }) => value.includes("immutable"))).map(({ source }) => source);
  assert.deepEqual(forever, ["/_astro/(.*)"]);
  const everywhere = Object.fromEntries(config.headers.find(({ source }) => source === "/(.*)").headers.map(({ key, value }) => [key, value]));
  assert.deepEqual(everywhere, {
    // No frame of ours leads on to an `http://` address, such as a server on the visitor's own computer. `data:` is a demo of the docs.
    "Content-Security-Policy": "frame-ancestors 'self'; frame-src 'self' https: data:; object-src 'none'; base-uri 'none'",
    "X-Frame-Options": "SAMEORIGIN",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
});

#!/usr/bin/env node
// The finger of @n-uf/phone-sim/touch against real touch. Real touch is the measure: each case runs once with touch
// input made by the browser itself (Chromium's `Input.dispatchTouchEvent`, in a context with `hasTouch`, no finger
// attached) and once with the mouse through `attachFinger`, on the same page (touch.html). It compares the order of
// the events the page hears, which of them were cancelable and prevented, how far everything scrolled, the focus and
// the clicks. What can't be compared (Escape, a release outside, the mouse swipe on the same press, the window at rest,
// a real finger beside the mouse, …) is checked on its own after that.
//
//   pnpm build && node playground/scripts/touch-compare.mjs [--browser chromium,firefox,webkit] [--only "<text>|<text>"] [--verbose]
//
// The mouse runs in every browser named; real touch only in Chromium, which is then the measure for the others too. The
// browsers come from playwright-core, or from the Playwright at PHONE_SIM_PLAYWRIGHT (a path to its package) with
// PLAYWRIGHT_BROWSERS_PATH.
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { startOptions } from "./playground-server.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const option = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
const browsers = (option("--browser") ?? "chromium").split(",");
/** Parts of the names of what to run, or `alone`, `motion` and `3d` for the checks of their own; all of it without. */
const only = option("--only")?.split("|") ?? null;
const verbose = process.argv.includes("--verbose");
const playwright = createRequire(import.meta.url)(process.env.PHONE_SIM_PLAYWRIGHT ?? "playwright-core");

/**
 * Where the finger differs from real touch on purpose, or because a browser leaves no other way. Each is taken out of
 * both sides before they are compared; anything else that differs is a failure.
 */
const EXPECTED = {
  trusted: "Events other than pointerdown, the capture events and click are made by script, so `isTrusted` is false: not compared.",
  moves: "How many moves a drag has depends on the input's rate: runs of one event count as one.",
  selectstart: "The finger never starts a selection, and Chromium asks for one on every tap on text: not compared.",
  twice: "A double tap on a label's text selects a word under real touch, which asks for a menu and leaves the field without the focus; the finger selects nothing, and the label works. Only the clicks and the checkbox are compared.",
  webkitLabels: "WebKit sends a label's field its click itself, uncounted and before the focus, and gives a checkbox no focus: its own way, also without the finger. What the field hears, and the focus of a checkbox, are not compared there.",
  boxes: "A label gives its checkbox the focus by the browser's own hand. Under the finger the browser draws a ring there, as after a script's `focus()`; after real touch it draws none. Who has the focus is compared, not that ring; a text field has one on both sides.",
  gone: "Chromium tells an element that has the focus of its loss when a page takes it out; Firefox and WebKit say nothing, also without the finger. That one `blur` is not asked of them.",
  wanders: "A finger that moves a few px onto the next element and lifts there: real touch taps the next one in Chromium on a Mac, and the pressed one on Linux. The finger taps what is at the point of the press on both, so it is held to that rule and not to the system's real touch, which is printed.",
  sinks: "A button that sinks or shrinks under the press (`:active`), pressed near the edge that moves away: in Chromium on a Mac real touch taps the button if it moves over some time, and what is behind it if it jumps. Under the finger the button keeps the tap, as it does under a mouse; what real touch did is printed.",
  between: "The finger asks once, after `touchend`, what is there to be tapped. Real touch asks again before each mouse event, so what a page changes at `mousemove`, `mousedown` or `mouseup` goes another way there: no case here.",
  frames: "A framed page that comes over the pressed element during the tap gets the tap and the focus under real touch. The finger can't tap in a page it isn't attached to, so nothing is tapped: neither side sends this page a click.",
  curves: "Real touch itself flicks differently from system to system: up to about 1 px/ms a flick runs equally far, but at 1.42 px/ms Chromium runs 291 px on a Mac and 391 on Linux. The finger runs as on the Mac (280). So no flick faster than 1.2 px/ms is compared; what a hard one does is checked on its own.",
  caught: "A press that stops a flick is no click, as the contract says and as phones do; headless Chromium's touch input still clicks there. The mouse events, focus and click are not compared.",
  fields: "A press on a text field is left to the browser as a mouse press (caret, selection), as the contract says: the page hears the mouse there. Only the focus and the click are compared.",
};

// Without watching: a build just before this would reload the page in the middle of a case.
const server = await createServer({ root, configFile: resolve(root, "vite.config.ts"), logLevel: "error", server: { port: 0, host: "127.0.0.1", hmr: false, watch: null } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

let passed = 0;
const failures = [];
const check = (name, good, detail) => {
  if (good) passed += 1;
  else failures.push(`${name}${detail === undefined ? "" : `  ${JSON.stringify(detail)}`}`);
  if (verbose || !good) console.log(`${good ? "ok  " : "FAIL"} ${name}${good || detail === undefined ? "" : `  ${JSON.stringify(detail)}`}`);
};

/** A page of touch.html with its input: real touch, or the mouse through the finger. */
async function open(browser, kind, scene, query = "", contextOptions = {}) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 }, ...(kind === "touch" ? { hasTouch: true } : {}), ...contextOptions });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${base}/touch.html?scene=${scene}${kind === "touch" ? "&finger=off" : ""}${query}`);
  await page.waitForFunction(() => window.touchLab?.ready === true);
  const cdp = browser.browserType().name() === "chromium" ? await context.newCDPSession(page) : null;
  // A flick says when each move of it happened: a busy machine that takes them in late, and then all at once, would see a
  // hand several times as fast. Chromium alone lets a test say so, of real touch and of the mouse.
  const touch = (type, points, at = Date.now()) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y]) => ({ x, y })), timestamp: at / 1000 });
  const timed = (type, [x, y], at, buttons) => cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons, clickCount: type === "mouseMoved" ? 0 : 1, timestamp: at / 1000 });
  let place = [0, 0];
  const input =
    kind === "touch"
      ? { down: (p) => touch("touchStart", [p]), move: (p, at) => touch("touchMove", [p], at), up: (_count, at) => touch("touchEnd", [], at) }
      : {
          // Playwright leaves counting the clicks of a double one to its caller. It must not press what it doesn't let go of,
          // so a timed press is timed from its beginning.
          async down(p, clickCount = 1, at) {
            await page.mouse.move(...p);
            place = p;
            await (cdp !== null && at !== undefined ? timed("mousePressed", p, at, 1) : page.mouse.down({ clickCount }));
          },
          move(p, at) {
            place = p;
            return cdp !== null && at !== undefined ? timed("mouseMoved", p, at, 1) : page.mouse.move(...p);
          },
          up: (clickCount = 1, at) => (cdp !== null && at !== undefined ? timed("mouseReleased", place, at, 0) : page.mouse.up({ clickCount })),
        };
  const d = {
    page,
    errors,
    touch,
    ...input,
    wait,
    /** A point in the window: a share of `selector`'s box. */
    at: (selector, x = 0.5, y = 0.5) =>
      page.evaluate(
        ([s, a, b]) => {
          const r = document.querySelector(s).getBoundingClientRect();
          return [Math.round(r.left + r.width * a), Math.round(r.top + r.height * b)];
        },
        [selector, x, y],
      ),
    async drag(from, [dx, dy], { steps = 12, ms = 16, hold = 150, up = true, flick = false } = {}) {
      await d.down(from, 1, flick ? Date.now() : undefined);
      const sent = [];
      const began = Date.now();
      for (let i = 1; i <= steps; i += 1) {
        // A flick is sent by the clock, not when the browser has taken the last move: both sides get one speed.
        await wait(flick ? Math.max(0, began + i * ms - Date.now()) : ms);
        const move = d.move([from[0] + (dx * i) / steps, from[1] + (dy * i) / steps], flick ? began + i * ms : undefined);
        if (flick) sent.push(move);
        else await move;
      }
      if (hold > 0) await wait(hold);
      if (up) sent.push(d.up(1, flick ? began + steps * ms + 1 : undefined));
      await Promise.all(sent);
    },
    async tap(from) {
      await d.down(from);
      await wait(40);
      await d.up();
      await wait(120);
    },
    clear: () => page.evaluate(() => window.touchLab.clear()),
    heard: () => page.evaluate(() => window.touchLab.heard()),
    /** Where every scroller of the page is. */
    scrolled: () =>
      page.evaluate(() =>
        Object.fromEntries(
          Array.from(document.querySelectorAll("#page, #page *"))
            .filter((el) => el.id !== "" && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1))
            .map((el) => [el.id, [Math.round(el.scrollLeft), Math.round(el.scrollTop)]]),
        ),
      ),
    /** Who has the focus, and whether the browser draws its ring there: around a field, but not around a button that was tapped. */
    focus: () => page.evaluate(() => { const el = document.activeElement; return el === document.body ? "" : `${el.id || el.textContent}${el.matches(":focus-visible") ? ", with a ring" : ""}`; }),
    close: () => context.close(),
  };
  return d;
}

/** The events as one line each, runs of the same one counting once. */
function lines(heard, skip = () => false) {
  const list = [];
  for (const e of heard) {
    if (e.type === "selectstart" || skip(e)) continue;
    const pointer = e.pointerType === null || e.pointerType === "" ? "" : `(${e.pointerType})`;
    const line = `${e.type}${pointer} ${e.target}${e.cancelable ? "" : " fixed"}${e.prevented ? " prevented" : ""}${/click/.test(e.type) ? ` detail ${e.detail}` : ""}`;
    if (list[list.length - 1] !== line) list.push(line);
  }
  return list;
}

/** A drag let go of while it moves. */
const FLICK = { steps: 6, ms: 20, hold: 0, flick: true };

/** The cases that run on both sides. `run` returns the scroll positions at its checkpoints. */
const CASES = [
  {
    name: "tap",
    scene: "list",
    async run(d) {
      await d.tap(await d.at("#list"));
    },
  },
  {
    name: "double tap",
    scene: "list",
    async run(d) {
      const p = await d.at("#list");
      for (let i = 0; i < 2; i += 1) {
        await d.down(p, i + 1);
        await wait(20);
        await d.up(i + 1);
        await wait(40);
      }
      await wait(200);
    },
  },
  {
    name: "tap, then another row",
    scene: "list",
    async run(d) {
      await d.tap(await d.at("#list"));
      await wait(500);
      await d.clear();
      await d.tap(await d.at("#list", 0.5, 0.7));
    },
  },
  {
    name: "tap that wanders less than the slop",
    scene: "list",
    async run(d) {
      const p = await d.at("#list");
      await d.down(p);
      await wait(30);
      await d.move([p[0] + 6, p[1] + 6]);
      await wait(30);
      await d.up();
      await wait(120);
    },
  },
  {
    name: "tap on a checkbox",
    scene: "fields",
    async run(d) {
      await d.tap(await d.at("#check"));
      return [await d.page.evaluate(() => ({ checked: [Number(document.querySelector("#check").checked), 0] }))];
    },
  },
  {
    name: "tap on a field",
    scene: "fields",
    field: true,
    async run(d) {
      await d.tap(await d.at("#name"));
    },
  },
  {
    name: "tap beside a focused field",
    scene: "fields",
    async run(d) {
      await d.page.focus("#name");
      await d.clear();
      await d.tap(await d.at("#outer", 0.97, 0.02));
    },
  },
  ...["off", "off-inside", "off-check", "off-field"].map((id) => ({
    name: `tap on #${id}, a disabled control, beside a focused field`,
    scene: "disabled",
    field: id === "off-field",
    async run(d) {
      await d.page.focus("#name");
      await d.clear();
      await d.tap(await d.at(`#${id}`));
    },
  })),
  {
    name: "drag from a disabled control, beside a focused field",
    scene: "disabled",
    async run(d) {
      await d.page.focus("#name");
      await d.clear();
      await d.drag(await d.at("#off"), [0, -60]);
      await wait(200);
      return [await d.scrolled()];
    },
  },
  ...[
    [3, false],
    [6, false],
    [3, true],
  ].map(([inside, changed]) => ({
    name: `tap that wanders onto the next row, from ${inside}px before it${changed ? ", its own replaced" : ""}`,
    scene: "list",
    // What the finger has to do, whatever the system's real touch does.
    rule: changed ? ["New mousedown", "New click"] : ["Row 4 mousedown", "Row 4 click"],
    async run(d) {
      const p = await d.page.evaluate(
        ([px, replace]) => {
          const list = document.querySelector("#list");
          const row = list.querySelector(".row:nth-child(4)");
          const r = row.getBoundingClientRect();
          window.got = [];
          window.places = [];
          for (const type of ["mousedown", "click"])
            list.addEventListener(type, (e) => {
              window.got.push(`${e.target.textContent} ${type}`);
              window.places.push(Math.round(e.clientY - r.bottom));
            });
          if (replace)
            list.addEventListener("touchend", () => {
              const next = row.cloneNode();
              next.textContent = "New";
              row.replaceWith(next);
            });
          return [Math.round(r.left + 100), Math.round(r.bottom - px)];
        },
        [inside, changed],
      );
      await d.down(p);
      await wait(30);
      await d.move([p[0], p[1] + 9]);
      await wait(30);
      await d.up();
      await wait(150);
      d.got = await d.page.evaluate(() => window.got);
      d.note = `${d.got.join(", ") || "nothing"}, at ${await d.page.evaluate(() => window.places.join(" and "))}px from the row's end (pressed at ${-inside}, lifted at ${9 - inside})`;
    },
  })),
  // The page changes what lies under the finger in the middle of the tap: who gets the mouse events, the focus and the click?
  ...[
    ["replaced", "pointerup"],
    ["replaced", "touchend"],
    ["removed", "pointerup"],
    ["removed", "touchend"],
    ["covered", "pointerup"],
    ["covered", "touchend"],
    ["replaced", "pointerdown"],
    ["replaced", "pointerup", "whose parent keeps the focus"],
    ["replaced", "pointerup", "whose parent prevents pointerdown"],
    ["replaced", "touchend", "each time of two"],
    ["replaced by a link", "pointerup"],
    ["replaced by a label with a checkbox", "pointerup"],
    ["replaced by a submit button", "pointerup"],
    ["covered by a frame", "pointerup"],
    ["enabled", "pointerup"],
    ["enabled", "touchend"],
    ["disabled", "pointerup"],
    ["hidden", "pointerup"],
    ["made invisible", "pointerup"],
    ["moved by :active", "pointerdown"],
    ["moved by :active", "pointerdown", "over some time"],
    ["still there", "touchend", "slotted into a closed shadow root"],
  ].map(([what, when, more]) => ({
    name: `tap on an element that is ${what} at ${when}${more ? `, ${more}` : ""}`,
    scene: "replaced",
    // Pressed 2 px from the edge that moves 4 px away: see "sinks".
    rule: what === "moved by :active" ? ["mouseover", "mousemove", "mousedown", "focus", "mouseup", "click"].map((type) => `old ${type}`) : undefined,
    // There the finger is on what is in the closed root alone, and the page hears the mouse around it.
    skip: what === "still there" ? () => true : undefined,
    expected: what === "covered by a frame" ? "frames" : undefined,
    label: what === "replaced by a label with a checkbox" ? "once" : undefined,
    async run(d) {
      await d.page.focus("#name");
      const p = await d.page.evaluate(
        ([how, type, kept, twice, slowly]) => {
          const tray = document.querySelector("#tray");
          const old = document.querySelector("#old");
          const moves = how === "moved by :active";
          if (moves) document.head.append(Object.assign(document.createElement("style"), { textContent: `#old { ${slowly ? "transition: transform 80ms" : ""} } #old:active { transform: translateY(4px) }` }));
          if (how === "still there") {
            const host = document.createElement("div");
            const inside = document.createElement("div");
            old.replaceWith(host);
            host.append(old);
            inside.append(document.createElement("slot"));
            host.attachShadow({ mode: "closed" }).append(inside);
            const { touchLab } = window;
            if (touchLab.finger() !== null) {
              touchLab.finger().destroy();
              touchLab.attachFinger(inside);
            }
          }
          old.disabled = how === "enabled";
          window.got = [];
          // Also what an element hears that has left the page.
          const hear = (el) => {
            for (const name of ["mouseover", "mousemove", "mousedown", "mouseup", "click", "dblclick", "focus", "blur"]) el.addEventListener(name, (e) => e.target === el && window.got.push(`${el.id} ${name}${e.detail > 1 ? ` ${e.detail}` : ""}`));
            return el;
          };
          hear(tray);
          hear(old);
          const made = (id) => {
            const button = Object.assign(document.createElement("button"), { id, type: "button", className: "row", textContent: id });
            button.style.cssText = old.style.cssText;
            return hear(button);
          };
          if (kept) tray.addEventListener(kept, (e) => e.preventDefault());
          let here = old;
          let count = 0;
          const kinds = {
            "replaced by a link"() {
              const link = Object.assign(document.createElement("a"), { id: "new", className: "row", href: "#there", textContent: "new" });
              window.addEventListener("hashchange", () => window.got.push(`the page is at ${location.hash}`));
              return hear(link);
            },
            "replaced by a label with a checkbox"() {
              const label = Object.assign(document.createElement("label"), { id: "new", className: "row", textContent: "new" });
              const box = Object.assign(document.createElement("input"), { id: "new-field", type: "checkbox" });
              // The tap is for the label, not for the box.
              label.style.cssText = "display:block;height:60px";
              box.style.cssText = "width:20px;height:20px";
              box.addEventListener("change", () => window.got.push(`the box is ${box.checked ? "on" : "off"}`));
              label.append(box);
              return hear(label);
            },
            "replaced by a submit button"() {
              const form = document.createElement("form");
              form.addEventListener("submit", (e) => {
                e.preventDefault();
                window.got.push(`the form is sent by ${e.submitter?.id}`);
              });
              form.append(Object.assign(made("new"), { type: "submit" }));
              return form;
            },
          };
          tray.addEventListener(
            type,
            () => {
              count += 1;
              if (moves || how === "still there") return;
              if (how === "hidden") old.style.display = "none";
              else if (how === "made invisible") old.style.visibility = "hidden";
              else if (how in kinds) old.replaceWith(kinds[how]());
              else if (how === "enabled" || how === "disabled") old.disabled = how === "disabled";
              else if (how === "covered by a frame") {
                const frame = Object.assign(document.createElement("iframe"), { id: "frame-over", title: "Over it" });
                frame.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
                tray.append(frame);
              } else if (how === "replaced") {
                const next = made(count === 1 ? "new" : "newer");
                here.replaceWith(next);
                here = next;
              } else if (how === "removed") old.remove();
              else {
                const cover = made("cover");
                cover.style.cssText = "position:absolute;inset:0";
                tray.append(cover);
              }
            },
            { once: !twice },
          );
          const r = old.getBoundingClientRect();
          return [Math.round(r.left + r.width / 2), moves ? Math.ceil(r.top) + 2 : Math.round(r.top + r.height / 2)];
        },
        [what, when, { "whose parent keeps the focus": "mousedown", "whose parent prevents pointerdown": "pointerdown" }[more], more === "each time of two", more === "over some time"],
      );
      await d.clear();
      for (let i = 1; i <= (more === "each time of two" ? 2 : 1); i += 1) {
        await d.down(p, i);
        // Real touch shows `:active` only once the finger has rested for a moment.
        await wait(what === "moved by :active" ? 250 : 30);
        if (what === "moved by :active") d.note = await d.page.evaluate(([x, y]) => `:active is ${document.querySelector("#old").matches(":active") ? "on" : "off"}, at the point is #${document.elementFromPoint(x, y).id}`, p);
        await d.up(i);
        await wait(60);
      }
      await wait(260);
      d.got = await d.page.evaluate(() => window.got);
      if (d.note !== undefined) d.note = `${d.got.join(", ")} (pressed: ${d.note})`;
    },
  })),
  // A label gives its field the focus with the browser's own click on it.
  ...["around", "for", "box", "shut"].flatMap((id) =>
    ["text", "inside", "text, twice"].map((where) => ({
      name: `label #${id}, its ${where === "inside" ? "inner element" : where}`,
      scene: "labels",
      label: where === "text, twice" ? "twice" : "once",
      async run(d) {
        const p = await d.page.evaluate(
          ([name, part]) => {
            const label = document.querySelector(`#${name}`);
            const range = document.createRange();
            range.selectNodeContents(part === "inside" ? label.querySelector("b") : label.firstChild);
            const r = range.getClientRects()[0];
            return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)];
          },
          [id, where],
        );
        await d.page.focus("#name");
        await d.clear();
        for (let i = 1; i <= (where === "text, twice" ? 2 : 1); i += 1) {
          await d.down(p, i);
          await wait(30);
          await d.up(i);
          await wait(60);
        }
        await wait(150);
        return [await d.page.evaluate(() => ({ checked: [Number(document.querySelector("#box-field").checked), 0] }))];
      },
    })),
  ),
  // A page that opens a field at the end of the tap and gives it the focus, as a drawing does for its text: who has it then?
  ...["input", "editable"].flatMap((kind) =>
    [
      ["over the finger", null],
      ["beside the finger", null],
      ["beside the finger", "touchend"],
      ["beside the finger", "pointerdown"],
    ].map(([where, kept]) => ({
      name: `tap that opens ${kind === "input" ? "a field" : "an editable element"} ${where}${kept ? `, with ${kept} prevented` : ""}`,
      scene: "replaced",
      async run(d) {
        const p = await d.page.evaluate(
          ([what, over, type]) => {
            const [tray, old] = ["#tray", "#old"].map((q) => document.querySelector(q));
            const field = document.createElement(what === "input" ? "input" : "div");
            if (what !== "input") field.contentEditable = "true";
            field.id = "opened";
            field.style.cssText = `position: absolute; box-sizing: border-box; left: 0; width: 100%; ${over ? "top: 0; height: 60px" : "top: 70px; height: 40px"}; background: #fbeee0`;
            old.addEventListener("pointerup", () => {
              tray.append(field);
              field.focus();
            }, { once: true });
            if (type) tray.addEventListener(type, (e) => e.preventDefault(), { passive: false });
            const r = old.getBoundingClientRect();
            return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)];
          },
          [kind, where === "over the finger", kept],
        );
        await d.tap(p);
        await wait(150);
        d.note = `the focus is on ${await d.page.evaluate(() => document.activeElement.id || document.activeElement.localName)}`;
      },
    })),
  ),
  // An element of the page's own that hands the focus on to what is in it, tapped beside that: does it have a ring there?
  ...["input", "textarea", "button", "select", "input type=range", "button, then an input", "hidden input, then a button"].map((kind) => ({
    name: `tap beside the ${kind} of an element that hands the focus on`,
    scene: "replaced",
    async run(d) {
      const p = await d.page.evaluate((what) => {
        const host = document.createElement("div");
        host.id = "host";
        host.style.cssText = "display: block; height: 60px; background: #fbeee0";
        host.attachShadow({ mode: "open", delegatesFocus: true }).innerHTML = `<span style="display: inline-block; width: 90px">Beside</span>${{
          "button, then an input": "<button>Clear</button><input size=8>",
          "hidden input, then a button": "<input type=hidden><button>Clear</button>",
        }[what] ?? `<${what} style="width: 90px"></${what}>`}`;
        document.querySelector("#tray").replaceChildren(host);
        const r = host.getBoundingClientRect();
        return [Math.round(r.left + 40), Math.round(r.top + 14)];
      }, kind);
      await d.tap(p);
      await wait(150);
      d.got = await d.page.evaluate(() => {
        const inside = document.querySelector("#host").shadowRoot.activeElement;
        return [`${inside?.localName ?? "nothing"} has the focus${inside?.matches(":focus-visible") ? ", with a ring" : ""}`];
      });
    },
  })),
  {
    name: "tap that opens the whole page for writing",
    scene: "replaced",
    async run(d) {
      const p = await d.page.evaluate(() => {
        const old = document.createElement("div");
        old.id = "old";
        old.textContent = "Pressed";
        document.querySelector("#tray").replaceChildren(old);
        old.addEventListener("pointerup", () => (document.body.contentEditable = "true"), { once: true });
        const r = old.getBoundingClientRect();
        return [Math.round(r.left + 60), Math.round(r.top + 10)];
      });
      await d.tap(p);
      await wait(150);
      d.got = [`${await d.page.evaluate(() => (document.activeElement === document.body && document.body.matches(":focus") ? "the page" : "nothing"))} has the focus`];
    },
  },
  {
    name: "tap on text in a line",
    scene: "inline",
    async run(d) {
      // The middle of its first line: how the text wraps is the font's, and the box around both lines is not all text.
      const [x, y, hit] = await d.page.evaluate(() => {
        const span = document.querySelector("#i-span");
        const r = span.getClientRects()[0];
        const at = [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)];
        return [...at, document.elementFromPoint(...at) === span];
      });
      if (!hit) throw new Error("#i-span is not under the finger");
      await d.tap([x, y]);
    },
  },
  ...[
    ["touch-action on what is in a line", "inline", ["canvas", "img", "svg", "shape", "video", "object", "embed", "button", "span", "cell"]],
    ["touch-action of the box around one that hides what is over its edge", "pictures", ["drawing", "canvas", "img", "box"]],
  ].map(([name, scene, ids]) => ({
    name,
    scene,
    async run(d) {
      const moved = {};
      for (const id of ids) {
        const [x, y, from, hit] = await d.page.evaluate((name) => {
          const el = document.querySelector(`#i-${name}`);
          document.querySelector("#outer").scrollTo(0, 0);
          // Its first line, where text wraps.
          const r = el.getClientRects()[0];
          const at = [Math.round(r.left + 40), Math.round(r.top + r.height / 2)];
          return [...at, document.querySelector("#outer").scrollTop, el.contains(document.elementFromPoint(...at))];
        }, id);
        if (!hit) throw new Error(`#i-${id} is not under the finger`);
        await wait(250);
        await d.drag([x, y], [0, -60], { steps: 6, hold: 200 });
        await wait(300);
        moved[id] = [0, (await d.scrolled()).outer[1] - from];
      }
      return [moved];
    },
    // Each round starts with a scripted scroll, whose `scrollend` is no finger's.
    skip: (e) => e.type === "scrollend",
  })),
  ...["touchstart", "touchend", "pointerdown", "mousedown"].map((type) => ({
    name: `tap with ${type} prevented`,
    scene: "list",
    async run(d) {
      await d.page.evaluate((t) => document.querySelector("#list").addEventListener(t, (e) => e.preventDefault(), { passive: false }), type);
      await d.tap(await d.at("#list"));
    },
  })),
  {
    name: "drag down the list and back",
    scene: "list",
    async run(d) {
      const p = await d.at("#list");
      await d.drag(p, [0, -200]);
      await wait(200);
      const first = await d.scrolled();
      await d.drag(p, [0, 90]);
      await wait(200);
      return [first, await d.scrolled()];
    },
  },
  {
    name: "drag past the start",
    scene: "list",
    async run(d) {
      await d.drag(await d.at("#list"), [0, 120]);
      await wait(900);
      return [await d.scrolled()];
    },
  },
  {
    name: "drag across",
    scene: "wide",
    async run(d) {
      const p = await d.at("#wide", 0.8);
      await d.drag(p, [-140, 0]);
      await wait(200);
      return [await d.scrolled()];
    },
  },
  {
    name: "drag across a list that only goes down",
    scene: "list",
    async run(d) {
      await d.drag(await d.at("#list"), [-140, 0]);
      await wait(200);
      return [await d.scrolled()];
    },
  },
  {
    name: "slanted drags on a row in a list",
    scene: "wide",
    async run(d) {
      const at = [];
      for (const travel of [[-60, -80], [-100, -40], [-100, -8]]) {
        const p = await d.at("#phone", 0.7, 0.12);
        await d.page.evaluate(() => document.querySelector("#wide").scrollTo(0, 0));
        await d.page.evaluate(() => document.querySelector("#outer").scrollTo(0, 0));
        await wait(80);
        await d.drag(p, travel, { steps: 20 });
        await wait(150);
        at.push(await d.scrolled());
      }
      return at;
    },
  },
  ...["nested", "contain"].map((scene) => ({
    name: scene === "nested" ? "nested scrollers" : "overscroll-behavior: contain",
    scene,
    async run(d) {
      const at = [];
      const p = await d.at("#inner");
      // Down the inner one, past its end in one drag, then once more from its end.
      for (const y of [-200, -220, -60]) {
        await d.drag(p, [0, y]);
        await wait(700);
        at.push(await d.scrolled());
      }
      return at;
    },
  })),
  ...["none", "pan-y"].map((scene) => ({
    name: `touch-action: ${scene}`,
    scene,
    async run(d) {
      const p = await d.at("#phone", 0.6, 0.25);
      await d.drag(p, [-100, 0]);
      await wait(150);
      const across = await d.scrolled();
      await d.drag(p, [0, -90]);
      await wait(150);
      return [across, await d.scrolled()];
    },
  })),
  {
    name: "touchmove prevented",
    scene: "list",
    async run(d) {
      await d.page.evaluate(() => document.querySelector("#list").addEventListener("touchmove", (e) => e.preventDefault(), { passive: false }));
      await d.drag(await d.at("#list"), [0, -120]);
      await wait(150);
      return [await d.scrolled()];
    },
  },
  {
    name: "touchmove prevented for a while",
    scene: "list",
    async run(d) {
      await d.page.evaluate(() => {
        let n = 0;
        document.querySelector("#list").addEventListener("touchmove", (e) => (n += 1) <= 3 && e.preventDefault(), { passive: false });
      });
      await d.drag(await d.at("#list"), [0, -144]);
      await wait(150);
      return [await d.scrolled()];
    },
  },
  ...["pager", "pager-always"].map((scene) => ({
    name: scene === "pager" ? "snapping pager" : "snapping pager, one page at a time",
    scene,
    async run(d) {
      const at = [];
      // A short slow drag, a long slow one, small and hard flicks, a flick back.
      for (const [x, options] of [[-100, { steps: 20 }], [-230, { steps: 20 }], [-90, FLICK], [-140, FLICK], [90, FLICK], [-110, { ...FLICK, steps: 14 }]]) {
        await d.page.evaluate(() => document.querySelector("#pager").scrollTo({ left: 720, behavior: "instant" }));
        await wait(200);
        // Inside the window all the way: Firefox's test input reports the button as up beyond it.
        await d.drag(await d.at("#pager", x < 0 ? 0.85 : 0.3), [x, 0], options);
        await wait(1600);
        at.push(await d.scrolled());
      }
      return at;
    },
    // Each round starts with a scripted scroll, whose `scrollend` is no finger's.
    skip: (e) => e.type === "scrollend",
  })),
  {
    name: "flick",
    scene: "list",
    // Its speed, and so its way, depends on when each side's input arrives.
    tolerance: 0.2,
    async run(d) {
      await d.drag(await d.at("#list", 0.5, 0.8), [0, -150], { ...FLICK, steps: 8 });
      await wait(2200);
      return [await d.scrolled()];
    },
  },
  {
    name: "press that stops a flick",
    scene: "list",
    expected: "caught",
    async run(d) {
      const p = await d.at("#list", 0.5, 0.8);
      await d.drag(p, [0, -220], FLICK);
      await wait(150);
      await d.clear();
      await d.down(p);
      await wait(60);
      const caught = await d.scrolled();
      await wait(120);
      const later = await d.scrolled();
      await d.up();
      await wait(300);
      const [a, b, c] = [caught, later, await d.scrolled()].map((s) => s.list[1]);
      return [{ stayed: [Number(a === b && b === c), 0] }];
    },
    skip: (e) => e.type === "scrollend" || /^(mouse|focus|click)/.test(e.type),
  },
  {
    name: "slanted drags on a map",
    scene: "map",
    async run(d) {
      const at = [];
      for (const travel of [[-70, -70], [-100, -88], [-100, -75], [-100, -30], [-20, -100]]) {
        await d.page.evaluate(() => document.querySelector("#map").scrollTo(0, 0));
        await wait(80);
        await d.drag(await d.at("#map"), travel, { steps: 20 });
        await wait(150);
        at.push(await d.scrolled());
      }
      return at;
    },
    skip: (e) => e.type === "scrollend",
  },
  {
    name: "pointer captured by another element",
    scene: "none",
    async run(d) {
      await d.page.evaluate(() => {
        const area = document.querySelector("#area");
        area.addEventListener("pointerdown", (e) => document.querySelector("#outer").setPointerCapture(e.pointerId));
      });
      await d.drag(await d.at("#phone", 0.5, 0.2), [0, 60]);
      await wait(150);
    },
  },
];

/** What a run of a case leaves: the events, positions, focus and clicks. */
async function result(browser, kind, item) {
  const d = await open(browser, kind, item.scene, item.query);
  try {
    if (kind === "mouse") {
      // The mouse is already over the phone, as it is before any press.
      await d.page.mouse.move(...(await d.at("#phone", 0.5, 0.4)));
      await d.clear();
    }
    const positions = (await item.run(d)) ?? [];
    const heard = await d.heard();
    return { heard, positions, got: d.got ?? null, note: d.note, focus: await d.focus(), clicks: heard.filter((e) => e.type === "click").length, errors: d.errors };
  } finally {
    await d.close();
  }
}

/** Real touch rounds to whole px and moves by its own steps. */
const NEAR = 3;

function compare(engine, item, real, mouse) {
  const name = `${engine}: ${item.name}`;
  check(`${name}: no error in the page`, mouse.errors.length === 0, mouse.errors);
  if (item.rule !== undefined) {
    console.log(`     ${name}: real touch on ${process.platform}: ${real.note}`);
    check(`${name}: the tap is for the pressed element, or what took its place`, JSON.stringify(mouse.got) === JSON.stringify(item.rule), { rule: item.rule, mouse: mouse.got });
    check(`${name}: clicks`, mouse.clicks === 1, mouse.clicks);
    return true;
  }
  if (item.expected === "frames") {
    if (verbose) console.log(`     real touch: ${lines(real.heard).slice(-9).join(", ")}; the focus: ${real.focus || "nowhere"}`);
    check(`${name}: no click`, real.clicks === 0 && mouse.clicks === 0, { real: real.clicks, mouse: mouse.clicks });
    check(`${name}: nothing else either`, mouse.got.length === 0 && mouse.focus === "name, with a ring", { got: mouse.got, focus: mouse.focus });
    return true;
  }
  const own = engine === "webkit" && item.label !== undefined;
  const gone = engine !== "chromium" && item.scene === "replaced";
  if (item.field !== true && item.label !== "twice") {
    const skip = own ? (e) => e.target.endsWith("-field") : (item.skip ?? (gone ? (e) => e.type === "focusout" && /^#(old|new)$/.test(e.target) : undefined));
    const a = lines(real.heard, skip);
    const b = lines(mouse.heard, skip);
    const at = a.findIndex((line, i) => line !== b[i]);
    const first = at < 0 ? a.length : at;
    check(`${name}: events`, JSON.stringify(a) === JSON.stringify(b), { index: first, real: a.slice(Math.max(0, first - 2), first + 6), mouse: b.slice(Math.max(0, first - 2), first + 6) });
  }
  if (item.expected === "caught") check(`${name}: no click`, mouse.clicks === 0, mouse.clicks);
  else {
    const free = item.label === "twice" || (own && /^(box|new)-field$/.test(real.focus));
    const who = (focus) => focus.replace(/^(box|new)-field, with a ring$/, "$1-field"); // see "boxes"
    if (!free) check(`${name}: focus`, who(real.focus) === who(mouse.focus), { real: real.focus, mouse: mouse.focus });
    check(`${name}: clicks`, real.clicks === mouse.clicks, { real: real.clicks, mouse: mouse.clicks });
  }
  if (real.got !== null) {
    if (verbose) console.log(`     real touch: ${real.got.join(", ")}; the focus: ${real.focus || "nowhere"}`);
    const got = gone ? real.got.filter((line) => !/^(old|new) blur$/.test(line)) : real.got;
    check(`${name}: what each element hears`, JSON.stringify(got) === JSON.stringify(mouse.got), { real: got, mouse: mouse.got });
  }
  const near = (a, b) => Math.abs(a - b) <= Math.max(NEAR, (item.tolerance ?? 0) * Math.abs(a));
  const same = real.positions.every((scrollers, i) => Object.entries(scrollers).every(([id, [x, y]]) => near(x, mouse.positions[i]?.[id]?.[0]) && near(y, mouse.positions[i]?.[id]?.[1])));
  check(`${name}: positions`, same, { real: real.positions, mouse: mouse.positions });
  return same;
}

const chromium = await playwright.chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
const cases = CASES.filter((item) => only === null || only.some((part) => item.name.includes(part)));
const real = new Map();
for (const item of cases) real.set(item, await result(chromium, "touch", item));

const table = [];
for (const engine of browsers) {
  const browser = engine === "chromium" ? chromium : await playwright[engine].launch(startOptions(engine));
  for (const item of cases) {
    const before = failures.length;
    const mouse = await result(browser, "mouse", item);
    compare(engine, item, real.get(item), mouse);
    const show = (r) => r.positions.map((s) => Object.values(s).map(([x, y]) => (x !== 0 && y !== 0 ? `${x},${y}` : String(x || y))).join("/")).join("  ");
    table.push([engine, item.name, failures.length === before ? "same" : "DIFFERS", show(real.get(item)), show(mouse), `${real.get(item).clicks}/${mouse.clicks}`]);
  }
  if (only === null || only.includes("alone")) {
    const { alone } = await import("./touch-alone.mjs");
    await alone({ engine, browser, open, check, wait, lines, base });
  }
  if (only === null || only.includes("motion")) {
    const { pager } = await import("./touch-pager.mjs");
    await pager({ engine, browser, check, wait, base });
  }
  if (only === null || only.includes("3d")) {
    const { turned } = await import("./touch-3d.mjs");
    await turned({ engine, browser, check, wait, base });
  }
  if (browser !== chromium) await browser.close();
}
await chromium.close();
await server.close();

console.log("\nWhere real touch and the finger differ on purpose:");
for (const [name, why] of Object.entries(EXPECTED)) console.log(`  ${name}: ${why}`);
console.log("\n| Browser | Case | Result | Scrolled, real touch | Scrolled, finger | Clicks |\n|---|---|---|---|---|---|");
for (const row of table) console.log(`| ${row.join(" | ")} |`);
console.log(`\ntouch-compare: ${passed} passed, ${failures.length} failed`);
for (const line of failures) console.log(`  FAIL ${line}`);
process.exit(failures.length > 0 ? 1 : 0);

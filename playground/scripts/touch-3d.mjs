// The finger on an element inside a frame, without a `toLocal` of its own, while the frame is drawn in 3D: on a turned and
// on a folded phone, with the body there before the finger, after it, and taken away in between. Travel is laid out on
// the glass and sent to where it appears in the window, so a list has to move by as much as the finger did on it. Run by
// touch-compare.mjs in each browser (`--only 3d`).

/** The travel of a drag on the glass, and what is left of it after the slop. */
const TRAVEL = 130;
const LEFT = TRAVEL - 15;

export async function turned({ engine, browser, launch, check: report, wait, base }) {
  /** A browser of this script's own, once the one given has refused a 3D context. */
  let own = null;
  const check = (name, good, detail) => report(`${engine}: 3d: ${name}`, good, detail);

  const open = async (query) => {
    const context = await (own ?? browser).newContext({ viewport: { width: 1200, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}/3d.html?clean&ring=no&${query}`);
    await page.waitForFunction(() => window.phone3d !== undefined);
    await page.evaluate(() => {
      // A list that scrolls both ways, over the page or in the frame's own layer, as a keyboard lies there.
      window.lay = (where) => {
        document.querySelector("#keys")?.remove();
        const list = Object.assign(document.createElement("div"), { id: "keys" });
        list.style.cssText = "position:absolute;inset:0;z-index:9;overflow:auto;pointer-events:auto;background:#dfe6f7";
        list.innerHTML = '<div style="width:2000px;height:3000px;background:repeating-linear-gradient(45deg,#c9d4f0 0 20px,#dfe6f7 20px 40px)"></div>';
        const home = where === "layer" ? document.querySelector('#phone [data-phone-sim-layer="system"]') : document.querySelector("#phone .app");
        if (getComputedStyle(home).position === "static") home.style.position = "relative";
        home.append(list);
      };
      window.scrolled = () => [Math.round(document.querySelector("#keys").scrollLeft), Math.round(document.querySelector("#keys").scrollTop)];
      window.finger = (options) => {
        window.held?.destroy();
        window.held = window.phone3d.attachFinger(document.querySelector("#keys"), options);
      };
      window.body = window.phone3d.phone;
      /** Where a point of the page appears: by the body, or by the light frame's box. */
      window.shown = (x, y) => {
        const at = window.body?.toScreen(x, y);
        if (at != null) return at;
        const list = document.querySelector("#keys");
        const r = list.getBoundingClientRect();
        return { x: r.left + (x * r.width) / list.offsetWidth, y: r.top + (y * r.height) / list.offsetHeight };
      };
    });
    return { context, page, errors };
  };
  /** Until the body has come to rest, and the light frame's box, which glides for up to 0.6 s. */
  const rest = async (page) => {
    await wait(700);
    await page.waitForFunction(() => window.body == null || window.body.state.moving === false, undefined, { timeout: 20_000 });
    await wait(100);
  };
  const point = (page, x, y) =>
    page.evaluate(([a, b]) => {
      const at = window.shown(a, b);
      return [at.x, at.y, document.elementFromPoint(at.x, at.y)?.closest("#keys") !== null];
    }, [x, y]);
  /** Drags `[dx, dy]` on the glass from its middle, and says how far the list went. */
  const drag = async (page, [dx, dy], inside) => {
    await page.evaluate(() => document.querySelector("#keys").scrollTo(300, 300));
    await wait(80);
    const [x, y] = await page.evaluate(() => [document.querySelector("#keys").offsetWidth / 2, document.querySelector("#keys").offsetHeight / 2]);
    const from = [x - dx / 2, y - dy / 2];
    const first = await point(page, ...from);
    if (!first[2]) throw new Error("the list is not under the finger");
    await page.mouse.move(first[0], first[1]);
    await page.mouse.down();
    for (let i = 1; i <= 10; i += 1) {
      const [px, py] = await point(page, from[0] + (dx * i) / 10, from[1] + (dy * i) / 10);
      await page.mouse.move(px, py);
      if (inside?.at === i) await inside.run();
    }
    await wait(80);
    const during = await page.evaluate(() => window.scrolled());
    await page.mouse.up();
    await wait(200);
    return { during, after: await page.evaluate(() => window.scrolled()) };
  };
  const follows = async (page, name) => {
    const across = (await drag(page, [-TRAVEL, 0])).after;
    const down = (await drag(page, [0, -TRAVEL])).after;
    const near = (value, want) => Math.abs(value - want) <= 3;
    check(`${name}: the list goes as far as the finger on it`, near(across[0], 300 + LEFT) && near(across[1], 300) && near(down[1], 300 + LEFT) && near(down[0], 300), { across, down });
  };
  /** Whether the browser gave the phone a body: a machine without a graphics card may refuse the 3D context now and then. */
  const bodied = (page) => page.evaluate(() => window.phone3d.phone.state.webgl === "ready" && window.phone3d.phone.state.weight === "3d");
  const scene = async (name, query, run) => {
    let d = await open(query);
    for (let i = 0; i < 4 && !(await bodied(d.page)); i += 1) {
      await d.context.close();
      // One that refuses once goes on refusing: another process may get it.
      if (own !== null) await own.close();
      own = await launch();
      d = await open(query);
    }
    try {
      if (!(await bodied(d.page))) throw new Error("the browser gives no 3D context, in five processes one after the other");
      await run(d.page);
      check(`${name}: no error in the page`, d.errors.length === 0, d.errors);
    } catch (error) {
      check(`${name}: ran`, false, String(error));
    } finally {
      await d.context.close();
    }
  };

  for (const [name, query] of [
    ["turned", "preset=iphone-18-pro&hold=angle"],
    ["turned, on its side", "preset=iphone-18-pro&hold=landscape"],
    ["half open", "preset=iphone-duo&hold=half"],
    ["laptop", "preset=iphone-duo&hold=laptop"],
  ]) {
    await scene(name, query, async (page) => {
      await page.evaluate(() => window.lay("page"));
      await rest(page);
      await page.evaluate(() => window.finger());
      await follows(page, `${name}, the body first`);
      // The body goes: the light frame's own box counts again. It comes back: the glass does.
      await page.evaluate(() => {
        window.body.destroy();
        window.body = null;
      });
      await rest(page);
      await follows(page, `${name}, the body taken away`);
      await page.evaluate(() => (window.body = window.phone3d.attachPhone3D(document.querySelector("#phone"), { pose: "angle" })));
      await rest(page);
      await follows(page, `${name}, the body after the finger`);
    });
  }

  await scene("in the frame's layer", "preset=iphone-18-pro&hold=angle", async (page) => {
    await page.evaluate(() => (window.lay("layer"), window.finger()));
    await rest(page);
    await follows(page, "in the frame's layer");
    // Red control: measured by the list's box alone, as without the frame, the turned glass is missed.
    await page.evaluate(() => {
      const list = document.querySelector("#keys");
      window.finger({ toLocal: (x, y) => ({ x: (x * list.offsetWidth) / list.getBoundingClientRect().width, y: (y * list.offsetWidth) / list.getBoundingClientRect().width }) });
    });
    const missed = (await drag(page, [0, -TRAVEL])).after;
    check("red control: the box alone misses it", Math.abs(missed[1] - (300 + LEFT)) > 6, missed);
    await page.evaluate(() => window.finger());

    // The body goes in the middle of a press: what is on the glass stays under the finger's last point, and nothing jumps.
    let before;
    const { during, after } = await drag(page, [0, -TRAVEL], {
      at: 6,
      run: async () => {
        before = await page.evaluate(() => window.scrolled());
        await page.evaluate(() => {
          window.body.destroy();
          window.body = null;
        });
      },
    });
    check("a body that goes in mid-press moves nothing", before[1] > 330 && Math.abs(during[1] - before[1]) <= 1 && Math.abs(after[1] - before[1]) <= 1, { before, during, after });
    await follows(page, "and the next press has the light frame's box");

    // What the page says itself is the stronger.
    await page.evaluate(() => (window.body = window.phone3d.attachPhone3D(document.querySelector("#phone"), { pose: "angle" })));
    await rest(page);
    await page.evaluate(() => {
      const { body } = window;
      window.finger({ toLocal: (x, y) => { const at = body.toLocal(x, y); return at && { ...at, y: at.y * 2 }; } });
    });
    const doubled = (await drag(page, [0, -TRAVEL])).after;
    check("a toLocal of the page's own is the stronger", Math.abs(doubled[1] - (300 + TRAVEL * 2 - 15)) <= 4, doubled);
  });
  if (own !== null) await own.close();
}

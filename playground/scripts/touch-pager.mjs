// The finger over `pagedSwipeOn` of @n-uf/motion, on the playground's first page: with the mouse swipe handing its drags
// to the pager, and without it, when the pager hears nothing but the finger. Run by touch-compare.mjs in each browser;
// in Chromium real touch turns the same pages first.

export async function pager({ engine, browser, check, wait, base }) {
  const run = async (name, { sink, real }) => {
    const says = (what) => `${engine}: motion pager, ${name}: ${what}`;
    const context = await browser.newContext({ viewport: { width: 1200, height: 1000 }, ...(real ? { hasTouch: true } : {}) });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      await page.goto(`${base}/index.html`);
      await page.waitForFunction(() => window.phoneSimPlayground !== undefined);
      if (!sink) await page.evaluate(() => void (document.getElementById("main").sink = undefined));
      if (!real) {
        await page.addScriptTag({ type: "module", content: 'import { attachFinger } from "/@id/@n-uf/phone-sim/touch"; window.finger = attachFinger(document.getElementById("main"));' });
        await page.waitForFunction(() => window.finger !== undefined);
      }
      const cdp = real ? await context.newCDPSession(page) : null;
      const touch = (type, points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y]) => ({ x, y })) });
      const down = async (p) => (real ? touch("touchStart", [p]) : (await page.mouse.move(...p), await page.mouse.down()));
      const move = (p) => (real ? touch("touchMove", [p]) : page.mouse.move(...p));
      const up = () => (real ? touch("touchEnd", []) : page.mouse.up());
      const at = (selector) =>
        page.evaluate((s) => {
          const r = document.querySelector(s).getBoundingClientRect();
          return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)];
        }, selector);
      const drag = async (from, [dx, dy], { hold = 150 } = {}) => {
        await down(from);
        for (let i = 1; i <= 12; i += 1) {
          await wait(16);
          await move([from[0] + (dx * i) / 12, from[1] + (dy * i) / 12]);
        }
        await wait(hold);
        const pulled = await page.evaluate(() => Math.round(window.phoneSimPlayground.trackX()));
        await up();
        await wait(500);
        return pulled;
      };
      const index = () => page.evaluate(() => window.phoneSimPlayground.page());
      const taps = () => page.evaluate(() => window.phoneSimPlayground.taps());
      const row = () => page.evaluate(() => document.getElementById("list").scrollTop);

      const tap = await at("#tap");
      await down(tap);
      await wait(40);
      await up();
      await wait(300);
      check(says("a tap is one click"), (await taps()) === 1, await taps());

      await drag(await at("#list"), [0, -60]);
      check(says("a drag down the list scrolls it and turns no page"), (await row()) > 30 && (await index()) === 0, { scrolled: await row(), page: await index() });

      // No further than this: outside the window, Firefox under automation tells of a mouse without its button.
      const pulled = await drag(await at("#lead"), [-180, 0]);
      check(says("the page follows a drag"), pulled < -140 && pulled > -200, pulled);
      check(says("and one drag turns one page"), (await index()) === 1, await index());
      await drag(await at("#pager"), [-180, 0]);
      check(says("the next drag turns the next"), (await index()) === 2, await index());
      await drag(await at("#pager"), [180, 0]);
      check(says("and a drag back turns it back"), (await index()) === 1, await index());
      await drag(await at("#pager"), [-30, 0]);
      check(says("a short, slow drag turns none"), (await index()) === 1, await index());
      check(says("no drag clicked anything"), (await taps()) === 1, await taps());
      check(says("no error in the page"), errors.length === 0, errors);
    } catch (error) {
      check(says("ran"), false, String(error));
    } finally {
      await context.close();
    }
  };
  if (engine === "chromium") await run("real touch", { sink: true, real: true });
  await run("the finger with the mouse swipe", { sink: true, real: false });
  await run("the finger alone", { sink: false, real: false });
}

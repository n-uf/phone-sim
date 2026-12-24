// Pictures of the keyboard for a person to look at: at rest and half-way, upright and on its side, dark and light.
import { join } from "node:path";

export async function keep({ open, focus, pause, keyAt, done, engine, folder }) {
  const shot = (page, name) => page.screenshot({ path: join(folder, `${name}-${engine}.png`) });
  /** The slide stopped at a share of its time. */
  const half = async (page, id, at) => {
    await pause(page, 700); // the phone itself has come to rest
    await page.evaluate(
      async ({ id, at }) => {
        const { iframe, keyboard } = window.lab;
        const animate = Element.prototype.animate;
        // Both clocks, the push's and the keys', stand still at the same moment.
        Element.prototype.animate = function (...args) {
          const clock = animate.apply(this, args);
          if (this === keyboard.root) {
            clock.pause();
            clock.currentTime = at;
          }
          return clock;
        };
        const el = iframe.contentDocument.getElementById(id);
        iframe.contentDocument.scrollingElement.scrollTop += el.getBoundingClientRect().bottom - iframe.offsetHeight + 90;
        el.focus({ preventScroll: true });
        for (const slide of keyboard.root.getAnimations()) {
          slide.pause();
          slide.currentTime = at;
        }
        await new Promise((next) => setTimeout(next, 120));
        Element.prototype.animate = animate;
      },
      { id, at },
    );
  };
  /** The focus as after a press on a field `bottom` px down the glass, where the keys will lie. */
  const at = async (page, id, bottom = 780) => {
    await page.evaluate(
      ({ id, bottom }) => {
        const doc = window.lab.iframe.contentDocument;
        const el = doc.getElementById(id);
        doc.scrollingElement.scrollTop += el.getBoundingClientRect().bottom - bottom;
        el.focus({ preventScroll: true });
      },
      { id, bottom },
    );
    await pause(page, 800);
  };
  for (const tone of ["dark", "light"]) {
    const page = await open(`view=form&tone=${tone}`);
    await half(page, "find", 90);
    await shot(page, `half-${tone}`);
    await done(page);
    const rest = await open(`view=form&tone=${tone}`);
    await at(rest, "find");
    await shot(rest, `rest-${tone}`);
    const [x, y] = await keyAt(rest, "q");
    await rest.mouse.move(x, y);
    await rest.mouse.down();
    await pause(rest, 150);
    await shot(rest, `pressed-${tone}`);
    await rest.mouse.up();
    await done(rest);
    const side = await open(`view=form&tone=${tone}&hold=side`, { height: 480 });
    await at(side, "email", 340);
    await shot(side, `side-${tone}`);
    await done(side);
  }
  const talk = await open("view=talk");
  await half(talk, "line", 90);
  await shot(talk, "talk-half");
  await done(talk);
  const pans = await open("view=talk");
  await focus(pans, "line");
  await shot(pans, "talk-rest");
  await done(pans);
  const sideHalf = await open("view=talk&hold=side", { height: 480 });
  await half(sideHalf, "line", 90);
  await shot(sideHalf, "side-half");
  await done(sideHalf);
  const contained = await open("view=talk&contain");
  await focus(contained, "line");
  await shot(contained, "contained");
  await done(contained);
  for (const [id, name] of [["count", "number"], ["pin", "pin"], ["email", "email"], ["note", "text"]]) {
    const page = await open("view=form");
    await focus(page, id);
    await shot(page, `keys-${name}`);
    await done(page);
  }
  const symbols = await open("view=form");
  await focus(symbols, "note");
  for (const key of ["numbers", "symbols"]) {
    await symbols.mouse.click(...(await keyAt(symbols, key)));
    await pause(symbols, 250);
    await shot(symbols, `keys-${key}`);
  }
  await done(symbols);
  const narrow = await open("view=form", { width: 360, height: 640 });
  await at(narrow, "tel");
  await shot(narrow, "narrow");
  await done(narrow);
  const fold = await open("view=form&preset=iphone-duo", { width: 1000, height: 760 });
  await fold.evaluate(() => window.lab.phone.setAttribute("fold", "110"));
  await pause(fold, 900);
  await at(fold, "email", 560);
  await shot(fold, "folded");
  await done(fold);
  const deep = await open("view=form&weight=3d", { width: 1100 });
  await pause(deep, 1500);
  await at(deep, "find");
  await shot(deep, "in-3d");
  await done(deep);
}

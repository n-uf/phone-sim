// What the finger does that real touch can't be asked: run by touch-compare.mjs in each browser, after the cases both
// sides share.

/** Counts the listeners alive on the window, the animation frames asked for, and what is written into the page. */
const SPY = () => {
  const live = new Set();
  const { addEventListener, removeEventListener, requestAnimationFrame } = window;
  const captureOf = (options) => (typeof options === "boolean" ? options : options?.capture === true);
  window.addEventListener = function (type, listener, options) {
    live.add({ type, listener, capture: captureOf(options), signal: typeof options === "object" ? options?.signal : undefined });
    return addEventListener.call(this, type, listener, options);
  };
  window.removeEventListener = function (type, listener, options) {
    for (const r of live) if (r.type === type && r.listener === listener && r.capture === captureOf(options)) live.delete(r);
    return removeEventListener.call(this, type, listener, options);
  };
  window.windowListeners = () => [...live].filter((r) => r.signal?.aborted !== true).length;
  window.frames_ = 0;
  window.requestAnimationFrame = (callback) => {
    window.frames_ += 1;
    return requestAnimationFrame.call(window, callback);
  };
};

export async function alone({ engine, browser, open: openPage, check: report, wait, lines }) {
  const check = (name, good, detail) => report(`${engine}: ${name}`, good, detail);
  const scene = async (name, query, run, options) => {
    const d = await openPage(browser, "mouse", name, query, options);
    try {
      await run(d);
      check(`${name}${query}: no error in the page`, d.errors.length === 0, d.errors);
    } catch (error) {
      check(`${name}${query}: ran`, false, String(error));
    } finally {
      await d.close();
    }
  };
  const types = (heard) => lines(heard).map((line) => line.split(" ")[0]);
  const top = (d, id = "list") => d.page.evaluate((i) => Math.round(document.getElementById(i).scrollTop), id);
  const tip = (d) =>
    d.page.evaluate(() => {
      const el = document.querySelector("phone-sim-finger");
      if (el === null) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, shown: getComputedStyle(el).opacity !== "0" };
    });

  await scene("list", "&at=rest", async (d) => {
    const p = await d.at("#list");
    await d.page.mouse.move(p[0] - 40, p[1]);
    await d.page.mouse.move(...p, { steps: 4 });
    await wait(200);
    check("a finger does not hover", (await d.heard()).length === 0, types(await d.heard()));
    const spot = await tip(d);
    check("the fingertip is at the mouse", spot !== null && spot.shown && Math.hypot(spot.x - p[0], spot.y - p[1]) < 1, spot);
    check("the arrow is gone", (await d.page.evaluate(() => getComputedStyle(document.querySelector("#list .row")).cursor)) === "none");

    // The end gives, and nothing is written into the page.
    await d.page.evaluate(() => {
      window.writes = [];
      new MutationObserver((records) => window.writes.push(...records.map((r) => `${r.type} ${r.attributeName ?? ""}`))).observe(document.querySelector("#page"), { subtree: true, childList: true, attributes: true, characterData: true });
    });
    const row = () => d.page.evaluate(() => Math.round(document.querySelector("#list .row").getBoundingClientRect().top - document.querySelector("#list").getBoundingClientRect().top));
    await d.drag(p, [0, 160], { up: false });
    const given = await row();
    check("an end gives", given > 20 && given < 100, given);
    await d.up();
    await wait(60);
    const back = await row();
    check("and springs back over some time", back > 0 && back < given, { given, back });
    await wait(1200);
    check("to where it was", (await row()) === 0);
    await d.drag(p, [0, -300], { steps: 5, hold: 0 });
    await wait(1600);
    check("a flick scrolls", (await top(d)) > 330, await top(d));
    check("nothing is written into the page", (await d.page.evaluate(() => window.writes)).length === 0, await d.page.evaluate(() => window.writes));
    check("nothing is selected", (await d.page.evaluate(() => String(getSelection()))) === "");

    // stop() and destroy().
    await d.page.evaluate(() => window.touchLab.finger().stop());
    await wait(200);
    check("stop() takes the fingertip away", (await tip(d)).shown === false);
    await d.page.mouse.move(p[0] + 5, p[1]);
    await wait(200);
    check("the next move brings it back", (await tip(d)).shown === true);
    await d.drag(p, [0, 200], { steps: 5, hold: 0 });
    await wait(80);
    const stopped = await d.page.evaluate(() => (window.touchLab.finger().stop(), document.querySelector("#list").scrollTop));
    await wait(300);
    check("stop() ends a flick at once", Math.abs((await top(d)) - stopped) <= 1, [stopped, await top(d)]);
    await d.clear();
    await d.drag(p, [0, -60], { up: false });
    const held = await d.page.evaluate(() => (window.touchLab.finger().stop(), document.querySelector("#list").scrollTop));
    await d.move([p[0], p[1] - 160]);
    await d.up();
    await wait(200);
    check("stop() ends a drag at once, and its click with it", Math.abs((await top(d)) - held) <= 1 && types(await d.heard()).includes("touchcancel") && !types(await d.heard()).includes("click"), types(await d.heard()));

    // The very next move after a tap takes the fingertip along, however soon it comes.
    let along = 0;
    for (let i = 0; i < 8; i += 1) {
      await d.page.mouse.move(...p);
      await d.page.mouse.down();
      await d.page.mouse.up();
      await d.page.mouse.move(p[0] + 30, p[1] + 10);
      await wait(40);
      const now = await tip(d);
      if (now.shown && Math.hypot(now.x - p[0] - 30, now.y - p[1] - 10) < 1) along += 1;
    }
    check("the first move after a tap takes the fingertip along", along === 8, along);
    // Let go beside the phone, it is gone.
    const beside = await d.at("#phone", 1, 0.5);
    await d.drag(p, [beside[0] + 60 - p[0], 0]);
    await d.page.mouse.move(beside[0] + 70, p[1]);
    await wait(250);
    check("let go beside the target, the fingertip is gone", (await tip(d)).shown === false, await tip(d));
    await d.page.mouse.move(...p);

    // A window that loses the keyboard for good ends the drag; one whose focus only moves about does not.
    for (const away of [false, true]) {
      await d.clear();
      await d.drag(p, [0, -60], { up: false });
      await d.page.evaluate((gone) => {
        document.hasFocus = () => !gone;
        window.dispatchEvent(new Event("blur"));
      }, away);
      await wait(60);
      const cancelled = types(await d.heard()).includes("touchcancel");
      check(away ? "a drag ends when the window loses the keyboard" : "a drag goes on while the focus only moves", cancelled === away, types(await d.heard()));
      await d.up();
      await d.page.evaluate(() => delete document.hasFocus);
      await wait(200);
    }

    // The dot is the page's to ask for.
    const painted = () => d.page.evaluate(() => getComputedStyle(document.querySelector("phone-sim-finger")).backgroundImage);
    const plain = await painted();
    await d.page.evaluate(() => {
      document.querySelector("#phone").style.setProperty("--phone-sim-finger-dot", "rgb(1, 2, 3)");
      window.touchLab.finger().stop();
    });
    await d.page.mouse.move(p[0] + 8, p[1]);
    check("the fingertip has a dot only when asked", !plain.includes("rgb(1, 2, 3)") && (await painted()).includes("rgb(1, 2, 3)"), [plain, await painted()]);

    await d.drag(p, [0, -60], { up: false });
    await d.page.evaluate(() => (window.touchLab.finger().destroy(), window.touchLab.finger().destroy()));
    await d.up();
    check("destroy() leaves nothing", await d.page.evaluate(() => document.querySelector("phone-sim-finger") === null && document.adoptedStyleSheets.length === 0 && document.querySelector("[data-phone-sim-finger]") === null));
    await d.clear();
    await d.tap(p);
    const after = types(await d.heard());
    check("after destroy() the mouse is a mouse again", after.includes("pointerdown(mouse)") && after.includes("mousedown") && !after.includes("touchstart"), after);
  });

  await scene("list", "&spy", async (d) => {
    await d.page.addInitScript(SPY);
    await d.page.reload();
    await d.page.waitForFunction(() => window.touchLab?.ready === true);
    const p = await d.at("#list");
    const listeners = () => d.page.evaluate(() => window.windowListeners());
    const before = await listeners();
    await d.page.mouse.move(...p);
    check("hovering adds no listener on the window", (await listeners()) === before, [before, await listeners()]);
    await d.down(p);
    check("a press listens on the window", (await listeners()) > before);
    await d.move([p[0], p[1] - 80]);
    await d.up();
    await wait(1500);
    check("nothing is left on the window at rest", (await listeners()) === before, [before, await listeners()]);
    const frames = await d.page.evaluate(() => window.frames_);
    await wait(300);
    check("no animation frame at rest", (await d.page.evaluate(() => window.frames_)) === frames);
  });

  await scene("list", "&at=escape", async (d) => {
    const p = await d.at("#list");
    await d.page.evaluate(() => window.addEventListener("keydown", (e) => (window.escaped = e.defaultPrevented)));
    await d.page.keyboard.press("Escape");
    check("Escape is the page's while nothing is dragged", (await d.page.evaluate(() => window.escaped)) === false);
    await d.drag(p, [0, -100], { up: false, hold: 0 });
    await d.page.keyboard.press("Escape");
    const at = await top(d);
    check("Escape in a drag is marked used", (await d.page.evaluate(() => window.escaped)) === true);
    await d.move([p[0], p[1] - 220]);
    await d.up();
    await wait(300);
    check("and ends the drag, with no flick and no click", (await top(d)) === at && at > 50 && types(await d.heard()).includes("touchcancel") && !types(await d.heard()).includes("click"), { at, now: await top(d), heard: types(await d.heard()) });
    await d.clear();
    await d.tap(p);
    check("the next tap clicks", (await d.heard()).filter((e) => e.type === "click" && e.trusted && e.pointerType === "touch").length === 1, lines(await d.heard()));

    // Released outside the target.
    await d.clear();
    await d.page.evaluate(() => {
      window.outside = [];
      for (const type of ["click", "pointerup", "mouseup"]) document.querySelector("#events").addEventListener(type, () => window.outside.push(type));
      // As a page that lets the pointer go when the browser takes it over.
      document.querySelector("#list").addEventListener("pointercancel", (e) => e.target.hasPointerCapture(e.pointerId) && e.target.releasePointerCapture(e.pointerId));
    });
    const v = await d.at("#list", 0.5, 0.8);
    const start = await top(d);
    await d.down(v);
    for (const [x, y] of [[0, -30], [250, -60], [420, -110]]) {
      await wait(16);
      await d.move([v[0] + x, v[1] + y]);
    }
    await wait(120);
    await d.up();
    await wait(200);
    check("a drag that leaves the frame still scrolls, and its release counts", (await top(d)) - start > 70 && types(await d.heard()).at(-1) !== "touchmove" && !(await d.page.evaluate(() => window.outside)).includes("click"), { moved: (await top(d)) - start, outside: await d.page.evaluate(() => window.outside), heard: types(await d.heard()).slice(-3) });
    await d.clear();
    await d.tap(p);
    check("the tap after it clicks", types(await d.heard()).filter((t) => t.startsWith("click")).length === 1);

    // Clicks that are nobody's drag.
    await d.page.evaluate(() => {
      const row = document.querySelector("#list .row:nth-child(12)");
      row.focus();
      document.querySelector("#list").addEventListener("touchend", () => row.click(), { once: true });
    });
    await d.clear();
    await d.drag(p, [0, 60]);
    const own = (await d.heard()).filter((e) => e.type === "click");
    check("a click the page makes at a drag's end passes", own.length === 1 && own[0].trusted === false, own);
    await d.page.focus("#list .row:nth-child(14)");
    await d.clear();
    await d.page.keyboard.press("Enter");
    check("a click from the keyboard passes", (await d.heard()).filter((e) => e.type === "click").length === 1);
    const place = await top(d);
    await d.page.mouse.move(...p);
    await d.page.mouse.wheel(0, 120);
    await wait(700);
    check("the wheel scrolls", (await top(d)) - place > 60, { place, now: await top(d), size: await d.page.evaluate(() => document.querySelector("#list").scrollHeight) });
  });

  await scene("list", "&at=told", async (d) => {
    const p = await d.at("#list");
    await d.page.evaluate(() => document.querySelector("#list").addEventListener("pointermove", () => window.touchLab.finger().stop(), { once: true }));
    await d.down(p);
    await d.move([p[0] + 2, p[1]]);
    await d.up();
    await wait(60);
    const heard = types(await d.heard());
    check("a press stopped from inside its own pointermove hears nothing after touchcancel", heard.includes("touchcancel") && !heard.slice(heard.indexOf("touchcancel") + 1).some((t) => t.startsWith("touch")), heard);
  });

  await scene("pager", "&at=two", async (d) => {
    // Two scrollers still running when one press catches them both: each has to come to rest, and give its snapping back.
    const flick = [await d.at("#pager"), await d.at("#outer", 0.5, 0.85)];
    await d.drag(flick[0], [-160, 0], { steps: 5, ms: 8, hold: 0 });
    await d.drag(flick[1], [0, -140], { steps: 4, ms: 8, hold: 0 });
    await d.down(flick[1]);
    await d.up();
    await wait(1500);
    const left = await d.page.evaluate(() => {
      const pager = document.querySelector("#pager");
      return { inline: pager.style.scrollSnapType, off: Math.round(pager.scrollLeft % pager.clientWidth) };
    });
    check("two scrollers caught by one press both come to rest", left.inline === "" && left.off === 0, left);
    await d.clear();
    await d.tap(await d.at("#outer", 0.5, 0.85));
    check("and the next tap clicks", types(await d.heard()).some((t) => t.startsWith("click")), types(await d.heard()));
  });

  await scene("swipe", "&same&at=later", async (d) => {
    // The press is on the target itself, so nothing of it may be left to hear the next one.
    const p = await d.at("#swipe");
    await d.tap(p);
    await d.page.evaluate(() => {
      window.later = [];
      const sink = { onStart: () => window.later.push("start"), onMove() {}, onEnd: () => window.later.push("end"), onCancel: () => window.later.push("cancel") };
      window.touchLab.attachMouseSwipe(document.querySelector("#swipe"), { sink });
    });
    await d.drag(p, [-120, -10], { steps: 6, hold: 0 });
    await wait(300);
    const later = await d.page.evaluate(() => window.later);
    check("a mouse swipe attached after a press hears its swipe", JSON.stringify(later) === '["start","end"]', later);
  });

  for (const query of ["", "&order=finger-first", "&same", "&same&order=finger-first"]) {
    await scene("swipe", query, async (d) => {
      const p = await d.at("#swipe");
      const swipes = () => d.page.evaluate(() => window.touchLab.swipes.splice(0));
      const same = query.includes("same");
      await d.drag(p, [-120, -10], { steps: 6, hold: 0 });
      await wait(500);
      const claimed = await swipes();
      check(`swipe${query}: a drag across is the swipe's`, JSON.stringify(claimed) === '["start","end -1"]' && (await top(d)) === 0, { claimed, top: await top(d) });
      check(`swipe${query}: with no click`, !types(await d.heard()).includes("click(touch)"), types(await d.heard()));
      check(`swipe${query}: the page heard one finger`, types(await d.heard()).filter((t) => t.startsWith("pointerdown")).length === 1, types(await d.heard()));
      await d.clear();
      await d.drag(p, [10, -100]);
      await wait(300);
      const left = await swipes();
      check(`swipe${query}: a drag down is the finger's`, left.length === 0 && (same || (await top(d)) > 70), { left, top: await top(d) });
      // One long jump: the swipe still has the first word.
      await d.page.evaluate(() => (document.querySelector("#list").scrollTop = 0));
      await wait(100);
      const q = await d.at("#swipe");
      await d.down(q);
      await d.move([q[0] + 90, q[1] + 4]);
      await d.move([q[0] + 90, q[1] - 80]);
      const during = await top(d);
      await d.up();
      await wait(200);
      const jumped = await swipes();
      check(`swipe${query}: one jump is decided by the swipe first`, jumped[0] === "start" && during === 0 && (await top(d)) === 0, { jumped, during });
      await d.clear();
      await d.tap(await d.at("#swipe"));
      check(`swipe${query}: a tap on it is a tap`, types(await d.heard()).includes("click(touch)"), types(await d.heard()));
    });
  }

  await scene("list", "&scale=0.5", async (d) => {
    await d.drag(await d.at("#phone", 0.5, 0.7), [0, -100]);
    await wait(200);
    check("under a scale the page follows the finger", Math.abs((await top(d)) - 185) <= 4, await top(d));
  });

  await scene("list", "&at=local", async (d) => {
    const p = await d.at("#list");
    // A surface turned by a quarter: down the screen is across the page. Its lower half is another pane.
    await d.page.evaluate(() => {
      const lab = window.touchLab;
      lab.finger().destroy();
      window.off = false;
      const r = document.querySelector("#phone").getBoundingClientRect();
      window.turned = lab.attachFinger(document.querySelector("#phone"), { toLocal: (x, y) => (window.off ? null : { x: y, y: x, pane: y > r.bottom - 60 ? "b" : "a" }) });
    });
    await d.drag(p, [-100, 0]);
    await wait(200);
    const turned = await top(d);
    check("travel is measured on the surface", Math.abs(turned - 85) <= 4, turned);
    await d.down(p);
    for (const x of [-20, -40, -60]) await d.move([p[0] + x, p[1]]);
    const before = await top(d);
    await d.move([p[0] - 120, p[1] + 260]);
    check("on another pane the press keeps its last point", (await top(d)) === before, [before, await top(d)]);
    await d.page.evaluate(() => (window.off = true));
    await d.move([p[0] - 150, p[1]]);
    check("off the surface too", (await top(d)) === before, [before, await top(d)]);
    await d.up();
    await d.clear();
    await d.tap(p);
    check("a press off the surface is the mouse's", types(await d.heard()).includes("pointerdown(mouse)") && !types(await d.heard()).includes("touchstart"), types(await d.heard()));
  });

  await scene("list", "&at=lists", async (d) => {
    await d.page.evaluate(() => {
      window.lists = [];
      for (const type of ["touchstart", "touchmove", "touchend"])
        document.querySelector("#list").addEventListener(type, (e) => {
          const t = e.changedTouches.item(0);
          window.lists.push([type, e.touches.length, e.targetTouches.length, e.changedTouches.length, t.identifier, t.target === e.target, Math.round(t.clientX), Math.round(t.clientY), e.touches.item(3)]);
        });
    });
    const p = await d.at("#list");
    await d.drag(p, [0, -40], { steps: 1 });
    const want = [["touchstart", 1, 1, 1, 0, true, p[0], p[1], null], ["touchmove", 1, 1, 1, 0, true, p[0], p[1] - 40, null], ["touchend", 0, 0, 1, 0, true, p[0], p[1] - 40, null]];
    const lists = await d.page.evaluate(() => window.lists);
    check("touch events carry their lists", JSON.stringify(lists) === JSON.stringify(want), lists);
  });

  await scene("fields", "&at=fields", async (d) => {
    const p = await d.at("#name", 0.05);
    check("over a field the cursor is a caret", (await d.page.mouse.move(...p), await d.page.evaluate(() => getComputedStyle(document.querySelector("#name")).cursor)) === "text" && (await tip(d)).shown === false);
    await d.clear();
    await d.drag(p, [140, 0]);
    const heard = types(await d.heard());
    check("a drag in a field selects", (await d.page.evaluate(() => { const i = document.querySelector("#name"); return i.selectionEnd - i.selectionStart; })) > 3 && heard.includes("pointerdown(mouse)") && !heard.includes("touchstart"), heard);
  });

  await scene("frame", "", async (d) => {
    const inner = (run) => d.page.evaluate(run);
    const p = await d.at("#frame", 0.5, 0.8);
    const y = () => inner(() => Math.round(document.querySelector("#frame").contentDocument.scrollingElement.scrollTop));
    await d.clear();
    await d.tap(p);
    check("frame: a tap is a tap", types(await d.heard()).includes("touchstart") && types(await d.heard()).at(-1) === "click(touch)", types(await d.heard()));
    await d.clear();
    await d.down(p);
    for (const [x, dy] of [[0, -40], [300, -70], [420, -115]]) {
      await wait(16);
      await d.move([p[0] + x, p[1] + dy]);
    }
    await wait(120);
    await d.up();
    await wait(250);
    check("frame: the page scrolls, also from outside the frame", (await y()) >= 70 && (await y()) <= 118 && types(await d.heard()).includes("touchend"), { y: await y(), heard: types(await d.heard()) });
    const at = await y();
    // The focus is around the frame, where a listener of long ago waits for Escape.
    await inner(() => {
      window.outerKeys = [];
      window.addEventListener("keydown", (event) => window.outerKeys.push(event.key), true);
      document.querySelector("#scenes a").focus();
    });
    await d.drag(p, [0, -60], { up: false });
    await d.page.keyboard.press("Escape");
    const escaped = await y();
    await d.move([p[0], p[1] - 160]);
    await d.up();
    await wait(200);
    check("frame: Escape ends a drag, wherever the keyboard was", (await y()) === escaped && escaped > at && types(await d.heard()).includes("touchcancel"), [at, escaped, await y()]);
    check("frame: and the page around it does not hear it", (await inner(() => window.outerKeys.length)) === 0, await inner(() => window.outerKeys));

    // The page is left: into the browser's cache, and back.
    await inner(() => {
      const w = document.querySelector("#frame").contentWindow;
      w.dispatchEvent(new w.PageTransitionEvent("pagehide", { persisted: true }));
    });
    await d.clear();
    await d.tap(p);
    check("frame: a page that is left is let go", types(await d.heard()).includes("pointerdown(mouse)"), types(await d.heard()));
    await inner(() => (window.touchLab.finger().destroy(), window.touchLab.attach()));
    await d.clear();
    await d.tap(p);
    check("frame: and can be attached again", types(await d.heard()).filter((t) => t === "touchstart").length === 1, types(await d.heard()));

    // The frame goes to another origin while a finger is on it.
    await d.down(p);
    const safe = await d.page.evaluate(async () => {
      const f = document.querySelector("#frame");
      const w = f.contentWindow;
      const done = new Promise((r) => f.addEventListener("load", r, { once: true }));
      f.removeAttribute("srcdoc");
      f.src = "data:text/html,<p>Elsewhere</p>";
      await done;
      try {
        window.touchLab.finger().stop();
        window.touchLab.finger().destroy();
        window.touchLab.finger().destroy();
        const none = window.touchLab.attachFinger(w);
        none.stop();
        none.destroy();
        return true;
      } catch (error) {
        return String(error);
      }
    });
    await d.up();
    check("frame: a window that changed its origin is safe", safe === true, safe);
  });

  await scene(
    "list",
    "&at=reduced",
    async (d) => {
      await d.drag(await d.at("#list", 0.5, 0.8), [0, -200], { steps: 5, hold: 0 });
      const first = await top(d);
      await wait(400);
      check("with reduced motion a flick ends at once, and scrollend still comes", first > 220 && (await top(d)) === first && types(await d.heard()).filter((t) => t === "scrollend").length === (await d.page.evaluate(() => ("onscrollend" in window ? 1 : 0))), { first, now: await top(d), heard: types(await d.heard()).slice(-3) });
    },
    { reducedMotion: "reduce" },
  );

  if (engine === "chromium") {
    await scene(
      "list",
      "&at=both",
      async (d) => {
        const p = await d.at("#list");
        await d.drag(p, [0, -80]);
        await d.clear();
        await d.touch("touchStart", [p]);
        await wait(40);
        await d.touch("touchEnd", []);
        await wait(300);
        const heard = await d.heard();
        check("a real finger beside the mouse is left alone, its click too", heard.every((e) => e.trusted) && heard.filter((e) => e.type === "click").length === 1 && heard.filter((e) => e.type === "touchstart").length === 1, lines(heard));
        await d.clear();
        await d.tap(p);
        check("and the mouse is a finger again after it", types(await d.heard()).filter((t) => t === "touchstart").length === 1, types(await d.heard()));
      },
      { hasTouch: true },
    );
    await scene("list", "&at=bar", async (d) => {
      await d.page.addStyleTag({ content: "#list::-webkit-scrollbar{width:16px;background:#eee}#list::-webkit-scrollbar-thumb{background:#999}" });
      await wait(100);
      const [x, y] = await d.at("#list", 1, 0.02);
      await d.clear();
      await d.drag([x - 8, y], [0, 60]);
      check("a scrollbar is dragged by the mouse", (await top(d)) > 150 && !types(await d.heard()).includes("touchstart"), { top: await top(d), heard: types(await d.heard()) });
    });
  }
}

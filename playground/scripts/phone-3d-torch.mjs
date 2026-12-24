// The torch on the 3D phone's back, and taps on its body, for phone-3d-spec.mjs. The torch is found in the picture, by
// what turning it on makes white, so a tap is checked against what one sees and not against the library's own numbers.

const tools = () => {
  const wait = (ms) => new Promise((next) => setTimeout(next, ms));
  const { phone } = window.phone3d;
  const canvas = () => document.querySelector("#place > [data-phone-sim-3d] > [data-phone-sim-3d=body]");
  const picture = () => canvas().getContext("2d").getImageData(0, 0, canvas().width, canvas().height);
  const rest = async () => {
    for (let i = 0; i < 3; i += 1) await new Promise(requestAnimationFrame);
    do await wait(60);
    while (phone.state.moving);
  };
  window.taps = [];
  document.addEventListener("phone-sim-tap", ({ detail, target }) => window.taps.push(`${target.id} ${detail.part}`));
  window.torch = {
    wait,
    rest,
    picture,
    set: async (on) => (phone.set({ torch: on }), rest()),
    /** The share of the pixels that two pictures don't have alike. */
    differ: (a, b) => (a.width !== b.width || a.height !== b.height ? 1 : a.data.reduce((sum, v, i) => sum + (v === b.data[i] ? 0 : 1), 0) / a.data.length),
    /** The middle, in the window, of the largest spot that is white with the torch on and was not without it. */
    find: async () => {
      await window.torch.set(false);
      const off = canvas().getBoundingClientRect();
      const dark = picture();
      await window.torch.set(true);
      const box = canvas().getBoundingClientRect();
      const lit = picture();
      const k = lit.width / box.width;
      const white = [];
      for (let y = 0; y < lit.height; y += 1) {
        for (let x = 0; x < lit.width; x += 1) {
          const at = (y * lit.width + x) * 4;
          if (Math.min(lit.data[at], lit.data[at + 1], lit.data[at + 2]) < 246) continue;
          // The picture may have grown for the light.
          const [ox, oy] = [Math.round(x + (box.x - off.x) * k), Math.round(y + (box.y - off.y) * k)];
          if (Math.min(...dark.data.slice((oy * dark.width + ox) * 4, (oy * dark.width + ox) * 4 + 3)) > 235) continue;
          white.push([x, y]);
        }
      }
      // The glints in the cameras are white too: the torch is the largest spot.
      const around = ([x, y]) => white.filter(([a, b]) => Math.hypot(a - x, b - y) < 9);
      const spot = white.map(around).reduce((most, one) => (one.length > most.length ? one : most), []);
      const middle = (i) => spot.reduce((sum, at) => sum + at[i], 0) / spot.length + 0.5;
      return spot.length === 0 ? null : [box.x + middle(0) / k, box.y + middle(1) / k];
    },
    /** A colour of the picture, at a point of the window. */
    colour: ([x, y]) => {
      const box = canvas().getBoundingClientRect();
      const k = canvas().width / box.width;
      return [...canvas().getContext("2d").getImageData((x - box.x) * k, (y - box.y) * k, 1, 1).data];
    },
  };
};

export async function torch({ open, ok, near, turn, done }) {
  const visit = async (query, options) => {
    const page = await open(query, options);
    await page.evaluate(tools);
    await page.evaluate(async () => {
      await window.torch.rest();
      await window.torch.wait(700); // the page scales the frame
      window.phone3d.phone.set({});
      await window.torch.rest();
    });
    return page;
  };
  const taps = (page) => page.evaluate(() => window.taps.splice(0));

  { // the light
    const page = await visit("clean&ring=no&hold=back&finish=black");
    const out = await page.evaluate(async () => {
      const { phone } = window.phone3d;
      const { picture, set, differ, find, colour, wait } = window.torch;
      const before = picture();
      const states = [phone.state.torch];
      await set(true);
      states.push(phone.state.torch);
      const at = await find();
      const near = at === null ? null : [0, 26, 44, 420].map((far) => colour([at[0], at[1] + far]));
      const { frames } = window.spy;
      await wait(400);
      const idle = window.spy.frames - frames;
      await set(false);
      states.push(phone.state.torch);
      const dark = at === null ? null : [0, 26, 44, 420].map((far) => colour([at[0], at[1] + far]));
      return { states, at, near, dark, idle, after: differ(before, picture()) };
    });
    ok("the torch says how bright it is", out.states.join() === "0,1,0", out.states);
    const brighter = (i) => out.near !== null && out.near[i][0] - out.dark[i][0];
    ok("it is white-hot, with a warm bloom around it, and leaves the rest alone", brighter(0) > 20 && Math.min(...(out.near?.[0].slice(0, 3) ?? [0])) > 245 && brighter(1) > brighter(2) && brighter(2) > 8 && out.near[2][0] > out.near[2][2] && out.near[3].every((v, i) => near(v, out.dark[3][i], 2)), out); // but for the grain
    ok("on, nothing is drawn at rest", out.idle === 0, out.idle);
    ok("and off again, the picture is the one before, to the pixel", out.after === 0, out.after);
    await done(page);
  }

  { // at once, and phones without one
    const still = await visit("clean&ring=no&hold=back", { reducedMotion: "reduce" });
    const once = await still.evaluate(() => {
      const { phone } = window.phone3d;
      phone.set({ torch: true });
      const on = phone.state.torch;
      phone.set({ torch: false });
      return [on, phone.state.torch];
    });
    ok("with reduced motion it is on and off at once", once.join() === "1,0", once);
    await done(still);
    const none = await visit("clean&ring=no&hold=back&preset=iphone-se");
    const out = await none.evaluate(async () => {
      const { picture, set, differ } = window.torch;
      const before = picture();
      await set(true);
      return [window.phone3d.phone.state.torch, differ(before, picture())];
    });
    ok("a phone without a flash stays dark, and says so", out.join() === "0,0", out);
    const grip = await none.evaluate(() => (document.querySelector("[data-phone-sim-3d=grip]").focus(), true));
    await none.keyboard.press("Enter");
    ok("and Enter finds no torch on it", grip && (await taps(none)).length === 0);
    await done(none);
  }

  // Tapped where one sees it, whichever way the phone is held.
  for (const [name, query, pose] of [
    ["from behind", "hold=back", null],
    ["aslant", "hold=back", { yaw: 128, pitch: 14 }],
    ["aslant the other way", "hold=back", { yaw: 232, pitch: -20 }],
    ["on its side", "hold=landscape", { yaw: 190, pitch: 5 }],
    ["a folded one", "preset=iphone-duo&hold=half", { yaw: 200, pitch: 8 }],
    ["taken apart", "hold=exploded", { yaw: 200, pitch: 8 }],
  ]) {
    const page = await visit(`clean&ring=no&finish=black&${query}`);
    const [at, yaw] = await page.evaluate(async (look) => {
      const { phone } = window.phone3d;
      if (look !== null) phone.set({ pose: look });
      await window.torch.rest();
      const found = await window.torch.find();
      await window.torch.set(false);
      return [found, phone.state.yaw];
    }, pose);
    if (at === null) {
      ok(`${name}: a tap on the torch is said, and turns it on in the playground`, false, "no light");
      await done(page);
      continue;
    }
    const got = [];
    for (const [dx, dy] of [[0, 0], [11, 0], [0, -11], [-8, 7]]) {
      await page.mouse.move(at[0] + dx, at[1] + dy);
      await page.waitForTimeout(30);
      got.push(await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, [at[0] + dx, at[1] + dy]));
      await page.mouse.down();
      await page.mouse.up();
      got.push(...(await taps(page)));
    }
    await page.mouse.click(...at);
    await page.evaluate(() => window.torch.rest());
    const end = await page.evaluate(() => [window.phone3d.phone.state.torch, window.phone3d.phone.state.yaw]);
    ok(`${name}: a tap on the torch is said, and turns it on in the playground`, got.join() === Array(4).fill("pointer,phone torch").join() && end[0] === 1 && end[1] === yaw, [got, end, yaw]);
    await done(page);
  }

  { // a tap or a drag
    const page = await visit("clean&ring=no&finish=black&hold=back");
    const at = (await page.evaluate(async () => {
      const found = await window.torch.find();
      await window.torch.set(false);
      return found;
    })) ?? [600, 300];
    await page.mouse.move(...at);
    await page.mouse.down();
    await page.mouse.move(at[0] + 60, at[1], { steps: 6 });
    const dragged = await page.evaluate(() => [window.phone3d.phone.state.yaw, getComputedStyle(document.querySelector("[data-phone-sim-3d=grip]")).cursor]);
    await page.waitForTimeout(150);
    await page.mouse.up();
    ok("a drag that starts on the torch turns the phone, and is no tap", near(turn(dragged[0]), turn(207 + 56 * 0.36), 1) && dragged[1] === "grabbing" && (await taps(page)).length === 0, dragged);
    await page.evaluate(() => (window.phone3d.phone.set({ pose: "back" }), window.torch.rest()));
    const spots = await page.evaluate(() => {
      const box = document.querySelector("[data-phone-sim-3d=grip]").getBoundingClientRect();
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      return { back: [x, y + 90], beside: [box.x + 8, y] };
    });
    await page.mouse.move(...spots.back);
    const cursor = await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, spots.back);
    await page.mouse.click(...spots.back);
    await page.mouse.move(spots.back[0], spots.back[1]);
    await page.mouse.down();
    await page.mouse.move(spots.back[0] + 2, spots.back[1] + 1);
    await page.mouse.up();
    await page.mouse.click(...spots.beside);
    const quiet = await page.evaluate(async () => (await window.torch.rest(), [window.phone3d.phone.state.yaw, window.phone3d.phone.state.pitch]));
    ok("the back is the back, also with a shaky hand, and beside the body is nothing", cursor === "grab" && (await taps(page)).join() === "phone back,phone back", cursor);
    ok("a tap leaves the phone as it is", near(turn(quiet[0]), 207, 0.01) && near(quiet[1], 7, 0.01), quiet);
    // The edge that faces the viewer, and the glass.
    await page.evaluate(() => (window.phone3d.phone.set({ pose: { yaw: -90, pitch: 0 } }), window.torch.rest()));
    const middle = await page.evaluate(() => {
      const box = document.querySelector("[data-phone-sim-3d=grip]").getBoundingClientRect();
      return [box.x + box.width / 2, box.y + box.height / 2];
    });
    await page.mouse.click(...middle);
    ok("its edge is its side", (await taps(page)).join() === "phone side");
    await page.evaluate(() => (window.phone3d.phone.set({ pose: "front" }), window.torch.rest()));
    await page.mouse.click(middle[0], middle[1]);
    const front = await taps(page);
    await page.focus("[data-phone-sim-3d=grip]");
    await page.keyboard.press("Enter");
    ok("the glass is the page's, and from the front Enter finds no torch", front.length === 0 && (await taps(page)).length === 0, front);
    await page.evaluate(() => (window.phone3d.phone.set({ pose: "back" }), window.torch.rest()));
    await page.keyboard.press("Enter");
    const keyed = await page.evaluate(async () => (await window.torch.rest(), window.phone3d.phone.state.torch));
    ok("Enter reports the torch while the back faces the viewer", (await taps(page)).join() === "phone torch" && keyed === 1, keyed);
    // A press that stops a spin, and a phone that isn't turnable.
    await page.evaluate(() => (window.phone3d.phone.letGo("yaw", 500), window.torch.wait(80)));
    await page.mouse.click(...middle);
    const caught = await taps(page);
    ok("a press that stops a spinning phone is no tap", caught.length === 0, caught);
    await page.evaluate(() => (window.phone3d.phone.set({ pose: "back", turnable: false }), window.torch.rest()));
    await page.mouse.move(...at);
    const over = await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, at);
    await page.mouse.click(...at);
    ok("not turnable, it can still be tapped", over === "pointer" && (await taps(page)).join() === "phone torch", over);
    await done(page);
  }

  { // how bright, and what is under the pointer
    const page = await visit("clean&ring=no&hold=back&finish=black");
    const at = await page.evaluate(() => window.torch.find());
    const light = await page.evaluate(async (place) => {
      const out = [];
      for (const torch of [1, 0.65, 0.2, 7, -1, 0, true, false]) {
        await window.torch.set(torch);
        out.push([window.phone3d.phone.state.torch, window.torch.colour([place[0], place[1] + 26])[0]]);
      }
      return out;
    }, at);
    ok("the torch is as bright as its number, from 0 to 1", light.map(([v]) => v).join() === "1,0.65,0.2,1,0,0,1,0" && light[0][1] > light[1][1] && light[1][1] > light[2][1] && light[2][1] >= light[5][1], light);

    const parts = () => page.evaluate(() => window.hovers.splice(0));
    await page.evaluate(() => {
      window.hovers = [];
      window.bright = [];
      document.addEventListener("phone-sim-hover", ({ detail, target }) => window.hovers.push(`${target.id} ${detail.part}`));
      window.phone3d.phone.subscribe(({ torch }) => window.bright.push([performance.now(), torch]));
    });
    const away = [at[0], 6];
    const down = [at[0] + 6, at[1] + 330];
    await page.mouse.move(...away);
    await parts();
    for (const y of [330, 331, 300, 320]) await page.mouse.move(at[0], at[1] + y);
    const back = await parts();
    await page.mouse.move(...at);
    await page.mouse.move(at[0] + 1, at[1]);
    const torch = await parts();
    // The blinks are the page's, and come from the event alone.
    await page.evaluate(async () => (await window.torch.wait(1000), await window.torch.rest())); // a slow machine still dims it then
    const blinks = await page.evaluate(() => window.bright.splice(0));
    const peaks = blinks.filter(([, v], i) => i > 0 && i < blinks.length - 1 && v > 0.4 && v >= blinks[i - 1][1] && v > blinks[i + 1][1]).map(([, v]) => v);
    ok("what is under the pointer is told once for every change", back.join() === "phone back" && torch.join() === "phone torch", [back, torch]);
    // Where a picture takes as long as a blink, not every one is seen, nor at its brightest.
    const quick = blinks.length > 25;
    ok("three soft blinks when the pointer comes onto the torch, and then nothing", (quick ? peaks.length === 3 && Math.min(...peaks) > 0.5 : blinks.some(([, v]) => v > 0.1) && peaks.length <= 3) && Math.max(...blinks.map(([, v]) => v)) < 0.72 && blinks.at(-1)[1] === 0, [peaks, blinks.length]);
    const quiet = await page.evaluate(async () => {
      const { frames } = window.spy;
      await window.torch.wait(400);
      return window.spy.frames - frames;
    });
    ok("a pointer at rest on it costs nothing", quiet === 0 && (await parts()).length === 0, quiet);

    // Off again and on it within a second there are none, and later there are.
    const again = async (ms) => {
      await page.mouse.move(...away);
      await page.evaluate(() => window.torch.wait(1700));
      await page.mouse.move(...at);
      await page.evaluate((time) => window.torch.wait(time), ms);
      await page.mouse.move(...away);
      await page.evaluate(() => window.torch.rest());
      await page.evaluate(() => window.bright.splice(0));
      await page.mouse.move(...at);
      await page.evaluate(() => window.torch.wait(400));
      const most = await page.evaluate(() => Math.max(0, ...window.bright.splice(0).map(([, v]) => v)));
      await page.mouse.move(...away);
      return most;
    };
    ok("coming back at once it doesn't blink again", (await again(100)) < 0.2);
    await parts();

    // Away with a drag, and away because the phone turns.
    await page.mouse.move(...down);
    await page.mouse.down();
    await page.mouse.move(down[0] + 30, down[1]);
    await page.mouse.move(down[0] + 60, down[1]);
    const dragged = await parts();
    await page.mouse.up();
    await page.evaluate(() => (window.phone3d.phone.set({ pose: "back" }), window.torch.rest()));
    await page.mouse.move(...away);
    await parts();
    await page.mouse.move(...down);
    const before = await parts();
    await page.evaluate(() => (window.phone3d.phone.set({ pose: "front" }), window.torch.rest()));
    const turned = await parts();
    ok("a drag takes it away, and so does the phone when it turns away under the pointer", dragged.join() === "phone back,phone null" && before.join() === "phone back" && turned.at(-1) === "phone null", { dragged, before, turned });

    // A tap in the middle of the blinks goes straight to full.
    await page.evaluate(() => (window.phone3d.phone.set({ pose: "back" }), window.torch.rest()));
    await page.mouse.move(...away);
    await page.evaluate(() => window.torch.wait(1700));
    await page.evaluate(() => window.bright.splice(0));
    await page.mouse.move(...at);
    await page.evaluate(async () => {
      for (let i = 0; i < 200 && window.phone3d.phone.state.torch < 0.3; i += 1) await window.torch.wait(4);
    });
    await page.mouse.down();
    await page.mouse.up();
    const lit = await page.evaluate(async () => (await window.torch.rest(), window.bright.splice(0).map(([, v]) => v)));
    const last = lit.findLastIndex((v, i) => i > 0 && v < lit[i - 1] && v < 0.7);
    ok("a tap goes from a blink straight to full", lit.at(-1) === 1 && lit.slice(last + 1).filter((v, i, all) => i > 0 && v < all[i - 1] && v < 0.99).length === 0, lit);
    await done(page);

    const still = await visit("clean&ring=no&hold=back&finish=black", { reducedMotion: "reduce" });
    const spot = await still.evaluate(async () => {
      const found = await window.torch.find();
      await window.torch.set(false);
      window.most = 0;
      window.phone3d.phone.subscribe(({ torch }) => (window.most = Math.max(window.most, torch)));
      return found;
    });
    await still.mouse.move(...spot);
    const calm = await still.evaluate(async () => (await window.torch.wait(500), window.most));
    ok("with reduced motion it doesn't blink", calm === 0, calm);
    await done(still);
  }

  { // the room
    const page = await visit("clean&ring=no&hold=front&torch");
    const pool = () => page.evaluate(async () => {
      await window.torch.rest();
      const el = document.getElementById("pool");
      const box = el.getBoundingClientRect();
      return [Number(el.style.opacity), box.x + box.width / 2, box.y + box.height / 2];
    });
    const front = await pool();
    const look = async (pose) => (await page.evaluate((next) => window.phone3d.phone.set({ pose: next }), pose), pool());
    const [right, up, back] = [await look({ yaw: 25, pitch: 0 }), await look({ yaw: 0, pitch: 20 }), await look("back")];
    ok("the torch lights the wall behind the phone, and the light moves with it", front[0] === 1 && right[1] < front[1] - 40 && up[2] > front[2] + 40 && back[0] === 0, { front, right, up, back });
    await look("front");
    const lost = await page.evaluate(async () => {
      const ext = window.spy.contexts[0].getExtension("WEBGL_lose_context");
      const dim = () => [Number(document.getElementById("pool").style.opacity), window.phone3d.phone.state.torch];
      ext.loseContext();
      await window.torch.wait(100);
      const out = dim();
      ext.restoreContext();
      await window.torch.wait(200);
      await window.torch.rest();
      return [...out, ...dim()];
    });
    ok("without a body there is no light, and with it it is back", lost.join() === "0,0,1,1", lost);
    await done(page);
  }
}

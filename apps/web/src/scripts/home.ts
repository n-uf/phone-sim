// The home page's own pieces: the page to play with, the counter, the light phone and the buttons. The same in the
// window and in the phone; what is changed in one shows in the other (src/stage/page.ts).
import { framed, here, pocket, setFinish, staged, still, wide } from "../stage/page";

const root = document.documentElement;
const $ = <E extends HTMLElement>(selector: string): E => document.querySelector(selector) as E;
const $$ = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
const instantly = (top: number): void => scrollTo({ top, behavior: "instant" });

/* ---------- the finish ---------- */
const light = $("#light");
const tiles = $$(".tile[data-finish]");
const showFinish = (id: string): void => {
  setFinish(id);
  light.setAttribute("finish", id);
  for (const tile of tiles) tile.setAttribute("aria-pressed", String(tile.dataset.finish === id));
};
here.finish = showFinish;
for (const tile of tiles) {
  tile.addEventListener("click", () => {
    showFinish(tile.dataset.finish as string);
    here.told.finish?.(tile.dataset.finish as string);
  });
}

/* ---------- the counter ---------- */
const counter = $("#count");
let counted = 0;
const count = (n: number): void => {
  counted = n;
  (counter.querySelector(".n") as HTMLElement).textContent = String(n);
};
here.count = count;
here.counted = () => counted;
counter.addEventListener("click", () => {
  count(counted + 1);
  here.told.count?.(counted);
});

/* ---------- the light phone ---------- */
// Its element is only defined when somebody comes near it: until then it is the server's markup, and looks the same.
const wakeLight = (): Promise<unknown> => import("@n-uf/phone-sim/element/register");
new IntersectionObserver(
  (entries, watch) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    watch.disconnect();
    void wakeLight();
  },
  { rootMargin: "300px" },
).observe(light);
// A finish picked on an earlier page: the server's markup is burgundy.
if (root.dataset.colour !== undefined) {
  showFinish(root.dataset.colour);
  void wakeLight();
}
const turn = $("#turn");
turn.addEventListener("click", () => {
  void wakeLight().then(() => {
    const lies = light.getAttribute("orientation") !== "landscape";
    light.setAttribute("orientation", lies ? "landscape" : "portrait");
    [...$(".turn-words").children].forEach((word, i) => (i === (lies ? 1 : 0) ? word.removeAttribute("aria-hidden") : word.setAttribute("aria-hidden", "true")));
  });
});

/* ---------- the buttons, drawn when one comes near them ---------- */
for (const panes of $$(".panes")) {
  new IntersectionObserver((entries, watch) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    watch.disconnect();
    void import("../stage/panes").then(({ drawPanes }) => drawPanes(panes, still));
  }, { rootMargin: "200px" }).observe(panes);
}

/* ---------- whether words are under the header, for the veil there ---------- */
if (!framed) {
  const under = new Set<Element>();
  // The top eighth of the window: the header, and a little more, so that the veil is there in time.
  const band = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) under[isIntersecting ? "add" : "delete"](target);
    root.toggleAttribute("data-under", under.size > 0);
  }, { rootMargin: "0px 0px -87% 0px" });
  for (const words of $$(".story .scene .col")) band.observe(words);
}

/* ---------- the light on the wall leans a little to where the pointer is ---------- */
if (!framed) {
  const wall = $(".wall");
  // Beside the words only: on a narrow page the wall ends at the window's edges, and covers what goes under it.
  const lean = (x: number, y: number): void => void (wall.style.translate = still.matches || !wide.matches ? "" : `${(x * 26).toFixed(1)}px ${(y * 18).toFixed(1)}px`);
  wide.addEventListener("change", () => lean(0, 0));
  addEventListener("pointermove", ({ clientX, clientY, pointerType }) => {
    if (pointerType === "mouse") lean((clientX / innerWidth) * 2 - 1, (clientY / innerHeight) * 2 - 1);
  }, { passive: true });
  root.addEventListener("pointerleave", () => lean(0, 0));
}

/* ---------- by keyboard: what has the focus is in sight ---------- */
if (!framed) {
  const [stage, wall] = [$("#stage"), $(".wall")];
  let byKey = false;
  addEventListener("keydown", ({ key }) => (byKey = key === "Tab"), { capture: true });
  addEventListener("pointerdown", () => (byKey = false), { capture: true });
  // The stage stays where it is while the page goes on over it, and on a narrow page the words go under it. The browser takes
  // neither for hidden. It scrolls by its own rules first.
  const show = (): void => void requestAnimationFrame(() => {
    const it = document.activeElement;
    if (!byKey || !staged() || it === null || it === document.body) return;
    const { left, top, width, height } = it.getBoundingClientRect();
    const over = document.elementFromPoint(left + width / 2, top + height / 2);
    const behavior = still.matches ? "instant" : "smooth";
    if (over === null) {
      // The last phone to choose from, of which only the edge is in the window.
      it.scrollIntoView({ block: "nearest", inline: "nearest", behavior });
    } else if (it.contains(over) || over.contains(it)) {
      return;
    } else if (stage.contains(it)) {
      if (over.closest("#site") !== null) here.lookAt({ id: "play", part: 0 }, true);
    } else if (stage.contains(over)) {
      const from = pocket.matches ? wall.getBoundingClientRect().bottom : 0;
      scrollBy({ top: top + height / 2 - (from + innerHeight) / 2, behavior });
    }
  });
  addEventListener("focusin", show);
  // The page in the phone is a window of its own: when it takes the focus, this one only hears that it lost it.
  addEventListener("blur", show);
}

/* ---------- in the phone ---------- */
if (framed) {
  const mark = $<HTMLInputElement>("#mark");
  mark.addEventListener("input", () => here.told.mark?.(mark.value));
  $("#over").addEventListener("click", () => here.told.over?.());
  for (const option of $$("[data-option]")) {
    option.addEventListener("click", () => {
      const on = option.getAttribute("aria-checked") !== "true";
      option.setAttribute("aria-checked", String(on));
      here.told.option?.(option.dataset.option as string, on);
    });
  }
  addEventListener("scroll", () => root.toggleAttribute("data-scrolled", scrollY > 6), { passive: true });

  const play = (on: boolean): void => {
    if ((root.dataset.play !== undefined) === on) return;
    root.toggleAttribute("data-play", on);
    here.lookAt({ id: "", part: 0 }); // the top of either
  };
  here.play = play;
  here.wordsAt = (id) => {
    const playing = root.dataset.play !== undefined;
    const y = scrollY;
    play(false);
    if (playing) here.lookAt({ id, part: 0 });
    const box = document.querySelector(`[data-spot="${CSS.escape(id)}"] .col`)?.getBoundingClientRect();
    if (playing) {
      play(true);
      instantly(y);
    }
    return box ? { left: box.left, right: box.right, top: box.top } : null;
  };
}

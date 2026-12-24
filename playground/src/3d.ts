// The 3D playground: every phone, finish, view and posture around one live page, and several phones sharing a context.
// `?preset=…&finish=…&hold=…` start it in a given state, `&fold=…` at an angle, `&clean` hides the controls, `&light`
// leaves the light frame, `&ring=no` leaves the ring away, `&finger` makes the mouse a finger on the glass,
// `&torch` starts with the torch on.
import "@n-uf/phone-sim/styles.css";
import "@n-uf/phone-sim/3d.css";
import "./3d.css";
import { PHONE_FINISHES } from "@n-uf/phone-sim";
import "@n-uf/phone-sim/element/register";
import { attachPhone3D, PHONE_POSTURES, type Phone3D, type Phone3DOptions, type Phone3DState } from "@n-uf/phone-sim/3d";
import { attachFinger } from "@n-uf/phone-sim/touch";

const get = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
/** The hue and chroma of the room each finish stands in. */
const ROOMS: Readonly<Record<string, readonly [hue: number, chroma: number]>> = {
  burgundy: [12, 1], glacier: [262, 1.12], silver: [205, 0.55], black: [285, 0], orange: [25, 1.1], navy: [274, 1.25], sage: [158, 0.75], lavender: [302, 1.2],
};
/** What the light frame is told, as the attributes of `<phone-sim>`. */
interface FrameOptions {
  readonly preset: string;
  readonly finish: string;
  readonly orientation: "portrait" | "landscape" | "landscape-secondary";
  readonly fold: number;
}
/** One object for the attributes, so the page and its checks can change several and read them back. */
function framed(el: HTMLElement, first: FrameOptions): { readonly options: FrameOptions; set(next: Partial<FrameOptions>): void } {
  let options = first;
  const set = (next: Partial<FrameOptions>): void => {
    options = { ...options, ...next };
    for (const [name, value] of Object.entries(options)) if (el.getAttribute(name) !== String(value)) el.setAttribute(name, String(value));
  };
  set({});
  return {
    get options() {
      return options;
    },
    set,
  };
}
const PRESETS: Readonly<Record<string, string>> = { "iphone-18-pro": "iPhone 18 Pro", "iphone-18-pro-max": "iPhone 18 Pro Max", "iphone-air": "iPhone Air", android: "Android", "iphone-duo": "iPhone Duo" };
/** A way to hold the phone: its name, what the frame gets, what the body gets. */
type Hold = readonly [string, Partial<FrameOptions>, Phone3DOptions];
const flat = { exploded: false, turnable: true } as const;
const SLAB: Readonly<Record<string, Hold>> = {
  angle: ["Angle", { orientation: "portrait" }, { pose: "angle", ...flat }],
  front: ["Front", { orientation: "portrait" }, { pose: "front", ...flat }],
  fixed: ["Fixed", { orientation: "portrait" }, { pose: "front", exploded: false, turnable: false }],
  side: ["Side",{ orientation: "portrait" }, { pose: "side", ...flat }],
  back: ["Back", { orientation: "portrait" }, { pose: "back", ...flat }],
  landscape: ["On its side", { orientation: "landscape" }, { pose: "angle", ...flat }],
  secondary: ["Other side", { orientation: "landscape-secondary" }, { pose: "angle", ...flat }],
  exploded: ["Layers", { orientation: "portrait" }, { pose: { yaw: -40, pitch: 15 }, exploded: true, turnable: true }],
};
const held = (id: keyof typeof PHONE_POSTURES, label: string): Hold => {
  const { fold, orientation, pose } = PHONE_POSTURES[id];
  return [label, { fold, orientation }, { pose, ...flat }];
};
const FOLD: Readonly<Record<string, Hold>> = {
  open: held("open", "Open"),
  upright: held("upright", "Upright"),
  half: held("half", "Half open"),
  laptop: held("laptop", "Laptop"),
  standing: held("standing", "Standing"),
  closed: held("closed", "Closed"),
  back: ["Back", { fold: 180, orientation: "portrait" }, { pose: "back", ...flat }],
};

/* ---------- the page in the phone ---------- */
get("phone").insertAdjacentHTML("afterbegin", `<div class="app"><div class="app-in">
    <header><h3>This is a live page</h3><p>Real HTML under the glass. Tap it, scroll it, type in it.</p></header>
    <section class="card tiles" aria-label="Finish">${PHONE_FINISHES.map(({ id, label, metal, back }) => `<button type="button" data-finish="${id}" style="--m:${metal};--b:${back}"><i></i>${label}</button>`).join("")}</section>
    <section class="card"><div><b>Counter</b><span>Survives every fold and turn</span></div><button type="button" id="count">0</button></section>
    <section class="card"><input id="mark" aria-label="Your mark on the back" maxlength="14" value="phone-sim" autocomplete="off" spellcheck="false" /><button type="button" id="over">Turn over</button></section>
    ${Array.from({ length: 6 }, (_, i) => `<section class="card note"><b>Note ${i + 1}</b><span>Scroll on. The page keeps its place when the phone is folded, turned or taken apart.</span></section>`).join("")}
  </div></div>`);
const other = document.createElement("div");
other.id = "second";
other.className = "page other";
other.innerHTML = `<div class="pane"><strong id="hinge"></strong><h3>The other half</h3><p>A second pane, on the half the page left free.</p><input class="field" aria-label="A field on the second pane" /></div>`;

/* ---------- state ---------- */
const wanted = new URLSearchParams(location.search);
const now = { preset: wanted.get("preset") ?? "iphone-18-pro", finish: wanted.get("finish") ?? "burgundy", hold: wanted.get("hold") ?? "" };
const holds = (): Readonly<Record<string, Hold>> => (now.preset === "iphone-duo" ? FOLD : SLAB);
if (holds()[now.hold] === undefined) now.hold = Object.keys(holds())[0];
const [, held0, look0] = holds()[now.hold];
const frame = framed(get("phone"), { preset: now.preset, finish: now.finish, orientation: "portrait", fold: 180, ...held0, ...(wanted.has("fold") ? { fold: Number(wanted.get("fold")) } : null) });
const mark = get<HTMLInputElement>("mark");
const slider = get<HTMLInputElement>("fold");
const ringed = wanted.get("ring") !== "no" && !wanted.has("light");
const words = ["Front", "Side", "Back", "Side"].map((word) => {
  const el = Object.assign(document.createElement("span"), { className: "word", textContent: word });
  get("place").append(el);
  return el;
});
/** Puts the words on the ring, which turns with the phone: they are the page's, the ring is the body's. */
function label({ ring, yaw }: Phone3DState): void {
  const { offsetLeft, offsetTop } = get("phone");
  words.forEach((el, i) => {
    const degrees = i * 90 + yaw;
    const near = ring === null ? 0 : Math.cos((degrees * Math.PI) / 180);
    el.style.opacity = "0";
    if (ring === null || near < 0.3) return;
    const { x, y, light } = ring(degrees, 0.5);
    el.style.transform = `translate(${offsetLeft + x}px,${offsetTop + y}px) translate(-50%,-50%)`;
    el.style.opacity = String(Math.min(1, near * 2 - 0.6) * light);
  });
}
/** Where each phone's torch is, px from its middle, as seen from the front. */
const TORCHES: Readonly<Record<string, readonly [x: number, y: number]>> = { "iphone-18-pro": [-147, -375], "iphone-18-pro-max": [-163, -413], "iphone-air": [-127, -398], android: [57, -391], "iphone-duo": [-18, -255] };
/** How far behind the phone the wall is, and how far before it the viewer. */
const WALL = 420;
const VIEWER = 2900;
/**
 * The torch lights the wall while the phone's back faces it: its beam starts at the torch, runs along the back's normal
 * and ends in a pool, the longer the more it falls aslant.
 */
function pool({ yaw, pitch, fold, torch }: Phone3DState): void {
  const el = get("pool");
  const { preset, orientation } = frame.options;
  const [side, up] = [Math.sin, Math.cos].map((f) => f(((orientation === "portrait" ? 0 : orientation === "landscape" ? -90 : 90) * Math.PI) / 180));
  // An open foldable has it on its right half, which turns back as the phone is folded.
  const bent = preset === "iphone-duo" ? Math.sin((fold * Math.PI) / 180) * 45 : 0;
  const [a, b] = [yaw - (orientation === "portrait" ? bent : 0), pitch].map((degrees) => (degrees * Math.PI) / 180);
  const turn = (x: number, y: number, z: number): readonly [number, number, number] => {
    const [x1, z1] = [x * Math.cos(a) + z * Math.sin(a), z * Math.cos(a) - x * Math.sin(a)];
    return [x1, y * Math.cos(b) - z1 * Math.sin(b), y * Math.sin(b) + z1 * Math.cos(b)];
  };
  const [tx, ty] = TORCHES[preset] ?? [0, 0];
  const from = turn((tx + (preset === "iphone-duo" ? (250 * fold) / 180 : 0)) * up - ty * side, tx * side + ty * up, -27);
  const [x, y, z] = turn(0, 0, -1);
  const light = torch * Math.min(1, Math.max(0, (-z - 0.15) * 2.2));
  el.style.opacity = String(light);
  if (light === 0) return;
  const far = (WALL + from[2]) / -z;
  const size = VIEWER / (VIEWER + WALL);
  const angle = Math.atan2(y, x);
  el.style.transform = `translate(${(from[0] + x * far) * size}px,${(from[1] + y * far) * size}px) rotate(${angle}rad) scale(${Math.min(2, 1 / -z)},1) rotate(${-angle}rad)`;
}
const phone: Phone3D | null = wanted.has("light")
  ? null
  : attachPhone3D(get("phone"), {
      ...look0, mark: mark.value, second: wanted.has("alone") ? null : other, ring: ringed, torch: wanted.has("torch"),
      onFrame: (state) => {
        label(state);
        pool(state);
      },
    });
let lit = wanted.has("torch");
/** The next step of the blinks, and when others may begin. */
let blinking = 0;
let calm = 0;
/** Three short, soft blinks: on, off, on, off, on, off. */
function blink(step = 0): void {
  const on = step % 2 === 0;
  phone?.set({ torch: on ? 0.65 : 0 });
  blinking = step < 5 ? window.setTimeout(blink, on ? 90 : 110, step + 1) : 0;
}
// A torch that a tap turns on says so when the pointer comes onto it. Flashes can do harm: never more than three within a
// second, of all phones of the page together, so the next ones wait until a second after these; and none for who wants less motion.
get("phone").addEventListener("phone-sim-hover", ({ detail }) => {
  if (blinking !== 0) phone?.set({ torch: false });
  clearTimeout(blinking);
  blinking = 0;
  if (detail.part !== "torch" || lit || performance.now() < calm || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  calm = performance.now() + 1600;
  blink();
});
get("phone").addEventListener("phone-sim-tap", ({ detail }) => {
  if (detail.part !== "torch") return;
  clearTimeout(blinking);
  blinking = 0;
  lit = !lit;
  phone?.set({ torch: lit }); // from a blink straight to full
});
// The finger is on the glass wherever the phone is turned; beside it the mouse is left alone and turns the phone.
if (wanted.has("finger")) attachFinger(get("phone"));

const press = (list: Iterable<Element>, on: (el: HTMLElement) => boolean): void => {
  for (const el of list) el.setAttribute("aria-pressed", String(on(el as HTMLElement)));
};
get("finishes").innerHTML = PHONE_FINISHES.map(({ id, label, metal }) => `<button type="button" data-finish="${id}" aria-label="${label}" title="${label}" style="--m:${metal}"></button>`).join("");
get("presets").innerHTML = Object.entries(PRESETS).map(([id, label]) => `<button type="button" data-preset="${id}">${label}</button>`).join("");
if (wanted.has("clean")) for (const id of ["controls", "finishes"]) get(id).style.display = "none";

/** Scales the frame to the room above the controls: its own box, whatever phone it is. */
function fit(): void {
  const { width, height } = get("stage").getBoundingClientRect();
  const { offsetWidth, offsetHeight } = get("phone");
  const room = height - (ringed ? 230 : 200);
  // The ring stands under the frame's box, by as much whatever the phone.
  get("place").style.scale = String(Math.min((width - 48) / (offsetWidth + (ringed ? 60 : 0)), room / (offsetHeight + (ringed ? 200 : 0)), 1.1) * (now.hold === "exploded" ? 0.78 : ringed ? 1 : 0.92));
  get("place").style.translate = ringed ? "0 -58px" : "";
}
let hue = 12;
function show(): void {
  const { finish, fold } = frame.options;
  const [own, chroma] = ROOMS[finish];
  hue = own + 360 * Math.round((hue - own) / 360); // the short way round
  document.documentElement.style.setProperty("--h", String(hue));
  document.documentElement.style.setProperty("--c", String(chroma));
  get("phone").style.setProperty("--phone-sim-ring", `oklch(0.74 ${0.15 * chroma} ${hue})`);
  press(document.querySelectorAll("[data-finish]"), (el) => el.dataset.finish === finish);
  press(document.querySelectorAll("[data-preset]"), (el) => el.dataset.preset === now.preset);
  const row = get("holds");
  const kind = holds() === FOLD ? "fold" : "slab";
  if (row.dataset.kind !== kind) {
    row.dataset.kind = kind;
    row.innerHTML = Object.entries(holds()).map(([id, [label]]) => `<button type="button" data-hold="${id}">${label}</button>`).join("");
  }
  press(row.children, (el) => el.dataset.hold === now.hold);
  get("fold-row").toggleAttribute("inert", kind === "slab");
  (other.querySelector("#hinge") as HTMLElement).textContent = get("degrees").textContent = `${fold}°`;
  if (document.activeElement !== slider) slider.value = String(fold);
  fit();
}
function hold(id: string): void {
  now.hold = id;
  const [, box, look] = holds()[id];
  frame.set({ preset: now.preset, ...box });
  phone?.set(look);
}

document.addEventListener("click", (event) => {
  const at = (event.target as Element).closest<HTMLElement>("[data-finish], [data-preset], [data-hold], #over, #count");
  if (at === null) return;
  const { finish, preset, hold: id } = at.dataset;
  if (at.id === "count") at.textContent = String(Number(at.textContent) + 1);
  else if (at.id === "over") {
    now.hold = "back";
    phone?.set({ pose: "back" });
  } else if (finish !== undefined) frame.set({ finish });
  else if (preset !== undefined) {
    const was = holds();
    now.preset = preset;
    if (holds() === was) frame.set({ preset });
    else hold(Object.keys(holds())[0]);
  } else if (id !== undefined) hold(id);
  show();
});
mark.addEventListener("input", () => phone?.set({ mark: mark.value }));
slider.addEventListener("input", () => {
  now.hold = "";
  frame.set({ fold: Number(slider.value), orientation: "portrait" });
  phone?.set({ pose: "angle" });
  show();
});
// The frame's box takes a new shape a moment after it is asked for.
const resized = new ResizeObserver(fit);
for (const id of ["stage", "phone"]) resized.observe(get(id));
show();

/* ---------- several phones ---------- */
const shelf: Phone3D[] = [];
if (!wanted.has("clean")) {
  for (const [preset, finish, orientation, fold, pose] of [
    ["iphone-air", "glacier", "portrait", 180, "back"],
    ["android", "sage", "portrait", 180, "angle"],
    ["iphone-duo", "black", "portrait", 122, "angle"],
    ["iphone", "orange", "landscape", 180, "angle"],
  ] as const) {
    const slot = document.createElement("div");
    slot.className = "slot";
    slot.innerHTML = `<div class="place"><phone-sim class="page" preset="${preset}" finish="${finish}" orientation="${orientation}" fold="${fold}" viewport-fit="cover" surface="dark" fit="none" overscroll="none"><div class="app"><h3>${PHONE_FINISHES.find(({ id }) => id === finish)?.label}</h3></div></phone-sim></div>`;
    get("shelf").append(slot);
    const place = slot.firstElementChild as HTMLElement;
    const root = place.firstElementChild as HTMLElement;
    place.style.scale = String(Math.min(230 / root.offsetWidth, 380 / root.offsetHeight));
    shelf.push(attachPhone3D(root, { pose, mark: "phone-sim" }));
  }
}

declare global {
  interface Window {
    phone3d: { phone: Phone3D | null; frame: typeof frame; shelf: Phone3D[]; attachPhone3D: typeof attachPhone3D; attachFinger: typeof attachFinger };
  }
}
window.phone3d = { phone, frame, shelf, attachPhone3D, attachFinger };

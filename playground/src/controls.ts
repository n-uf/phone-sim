// The controls' playground: every piece around one phone, wired as a page would.
// `?preset=…` names the phone, `&weight=light` starts without the 3D body, `&ground=light|plain` changes the ground,
// `&size=…` the hosts' font size in px, `&dir=rtl` the reading direction, `&hold=…` the posture,
// `&late` hands the controls a phone whose state is that of its last picture.
import "@n-uf/phone-sim/styles.css";
import "@n-uf/phone-sim/3d.css";
import "@n-uf/phone-sim/controls.css";
import "./controls.css";
import "@n-uf/phone-sim/element/register";
import { attachPhone3D, type Phone3D, type Phone3DOptions } from "@n-uf/phone-sim/3d";
import { foldArc, modelSwitch, postureAt, posturePicker, posturesFor, ringGrip, tiltArc, type ControlledPhone, type ControlledPhoneState, type PostureId } from "@n-uf/phone-sim/controls";

const get = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const wanted = new URLSearchParams(location.search);
const page = document.documentElement;
page.dataset.ground = wanted.get("ground") ?? "dark";
page.dir = wanted.get("dir") ?? "ltr";
if (wanted.has("size")) get("stage").style.setProperty("--size", `${wanted.get("size")}px`);

const PHONES: Readonly<Record<string, string>> = { "iphone-18-pro": "iPhone 18 Pro", "iphone-air": "iPhone Air", android: "Android", "iphone-duo": "iPhone Duo" };
const WORDS: Readonly<Record<PostureId, string>> = {
  front: "Front", angle: "Upright", landscape: "On its side", layers: "Layers", open: "Open", upright: "Upright", half: "Half open", laptop: "Laptop", standing: "Standing", closed: "Closed",
};
const frame = get("phone") as HTMLElement & { fold: number; orientation: string };
const now = { preset: wanted.get("preset") ?? "iphone-18-pro", weight: (wanted.get("weight") ?? "3d") as "light" | "3d", hold: (wanted.get("hold") ?? "") as PostureId };
frame.setAttribute("preset", now.preset);
frame.setAttribute("finish", "burgundy");

/** The 3D body with what its handle is about to get: `subscribe`, and a weight that can change. */
function body(): ControlledPhone & { weigh(weight: "light" | "3d"): void; set(options: Phone3DOptions): void } {
  const listeners = new Set<(state: ControlledPhoneState) => void>();
  let given: Phone3DOptions = { ring: true, pose: "front", turnable: false };
  let phone: Phone3D | null = null;
  const none: ControlledPhoneState = { weight: "light", moving: false, yaw: 0, pitch: 0, ring: null };
  /** `&late`: a page may well keep the state it was told with the last picture, and hand that on. */
  const late = wanted.has("late");
  let last = none;
  const tell = (): void => {
    last = phone?.state ?? none;
    listeners.forEach((run) => run(last));
  };
  return {
    get state() {
      return late ? last : phone?.state ?? none;
    },
    set(options) {
      given = { ...given, ...options };
      phone?.set(options);
    },
    hold: (axis) => phone?.hold(axis),
    turn: (axis, by) => phone?.turn(axis, by),
    letGo: (axis, speed, to) => phone?.letGo(axis, speed, to),
    subscribe(run) {
      listeners.add(run);
      return () => listeners.delete(run);
    },
    weigh(weight) {
      if ((weight === "3d") === (phone !== null)) return;
      if (phone === null) phone = attachPhone3D(frame, { ...given, onFrame: tell });
      else {
        phone.destroy();
        phone = null;
      }
      tell();
    },
  };
}
const phone = body();

/* ---------- the pieces ---------- */
const own = (name: string): HTMLElement => Object.assign(document.createElement("i"), { className: `own ${name}` });
const items = () => posturesFor(now.preset, now.weight).map((posture) => ({ ...posture, label: WORDS[posture.id] }));
const picker = posturePicker(get("postures"), { items: items(), value: null, onPick: (id) => hold(id as PostureId) });
const tilt = tiltArc(get("tilt"), phone, { label: "Tilt" });
const fold = foldArc(get("fold"), frame, phone, {
  label: "Fold",
  onFold(degrees, done) {
    if (!done) return;
    now.hold = postureAt(now.preset, degrees, { orientation: frame.orientation, weight: now.weight });
    picker.set({ value: now.hold });
  },
});
const ring = ringGrip(frame, phone, { label: "Turn the phone", words: { front: "Front", side: "Side", back: "Back" } });
const depth = modelSwitch(get("depth"), { label: "How the phone is drawn", items: [{ id: "light", label: "2D" }, { id: "3d", label: "3D" }], value: now.weight, onPick: (id) => weigh(id as "light" | "3d") });
const view = modelSwitch(get("view"), {
  label: "View",
  items: [{ id: "desktop", label: "Desktop", element: own("wide") }, { id: "mobile", label: "Mobile", element: own("tall") }],
  value: "mobile",
  onPick: () => {},
});

/* ---------- the page's part ---------- */
/** Scales the frame to its room. */
function fit(): void {
  const { width, height } = get("stage").getBoundingClientRect();
  const { offsetWidth, offsetHeight } = frame;
  const narrow = width <= 820;
  get("place").style.scale = String(Math.min((narrow ? width - 110 : Math.min(width - 440, 740)) / offsetWidth, (height * (narrow ? 0.8 : 0.9) - 110) / (offsetHeight + 230), 1));
  ring.set({}); // the ring's words keep their size
}
function hold(id: PostureId): void {
  const list = items();
  const posture = list.find((one) => one.id === id && !one.disabled) ?? list[0];
  now.hold = posture.id;
  frame.orientation = posture.orientation;
  frame.fold = posture.fold;
  phone.set({ pose: posture.pose, exploded: posture.exploded, turnable: posture.pose !== "front" });
  picker.set({ items: list, value: posture.id });
  tilt.set({ disabled: posture.pose === "front" });
}
/** The closest of what can be shown now, on this phone and in this weight. */
const nearest = (): PostureId => {
  const list = items();
  const same = list.find(({ id }) => id === now.hold);
  return same === undefined ? list[0].id : same.disabled ? same.nearest : same.id;
};
function weigh(weight: "light" | "3d"): void {
  now.weight = weight;
  phone.weigh(weight);
  depth.set({ value: weight });
  hold(nearest());
}
get("phones").innerHTML = Object.entries(PHONES).map(([id, name]) => `<button type="button" data-preset="${id}" aria-pressed="${id === now.preset}">${name}</button>`).join("");
get("phones").addEventListener("click", ({ target }) => {
  const id = (target as HTMLElement).dataset.preset;
  if (id === undefined) return;
  const { nearest: other } = items().find((one) => one.id === now.hold) ?? { nearest: "front" as PostureId };
  now.preset = id;
  frame.setAttribute("preset", id);
  for (const button of get("phones").children) button.setAttribute("aria-pressed", String((button as HTMLElement).dataset.preset === id));
  hold(items().some((one) => one.id === now.hold) ? now.hold : other);
});
get("count").addEventListener("click", ({ target }) => {
  (target as HTMLElement).textContent = String(Number((target as HTMLElement).textContent) + 1);
});
if (now.hold === ("" as PostureId)) now.hold = now.weight === "light" ? "front" : now.preset === "iphone-duo" ? "open" : "angle";
phone.weigh(now.weight);
hold(nearest());
const sized = new ResizeObserver(fit);
for (const id of ["stage", "phone"]) sized.observe(get(id));

const kit = { posturePicker, tiltArc, foldArc, ringGrip, modelSwitch, posturesFor };
declare global {
  interface Window {
    controls: { phone: typeof phone; frame: typeof frame; hold: typeof hold; weigh: typeof weigh; pieces: Record<"picker" | "tilt" | "fold" | "ring" | "depth" | "view", { destroy(): void }>; kit: typeof kit };
  }
}
window.controls = { phone, frame, hold, weigh, pieces: { picker, tilt, fold, ring, depth, view }, kit };

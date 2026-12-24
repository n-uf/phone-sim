// The playground of ./bridge and ./keyboard: a page in the phone, in its iframe or as the frame's children (`?view=own`).
// `?view=form|talk|inner|own`, `&tone=light`, `&hold=side`, `&preset=…`, `&push=none`, `&contain`, `&clean` (no controls),
// `&finger` (the mouse is a finger, on the page and on the keys), `&weight=3d`, `&bare` (nothing attached: for checks).
import "@n-uf/phone-sim/styles.css";
import "@n-uf/phone-sim/3d.css";
import "@n-uf/phone-sim/keyboard.css";
import "./keyboard.css";
import "@n-uf/phone-sim/element/register";
import { attachPhone3D } from "@n-uf/phone-sim/3d";
import { connectPage } from "@n-uf/phone-sim/bridge";
import { attachKeyboard, type KeyboardState } from "@n-uf/phone-sim/keyboard";
import { attachFinger } from "@n-uf/phone-sim/touch";

const query = new URLSearchParams(location.search);
const get = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const phone = get("phone");
const says = get("says");
const log: string[] = [];
const say = (what: string): void => {
  log.push(what);
  says.textContent = what;
};
const tone = query.get("tone") ?? "dark";
document.documentElement.dataset.tone = tone;
document.documentElement.toggleAttribute("data-clean", query.has("clean"));
phone.setAttribute("surface", tone);
if (query.has("preset")) phone.setAttribute("preset", query.get("preset") as string);
if (query.has("contain")) phone.setAttribute("viewport-fit", "contain");

const view = query.get("view") ?? "form";
const iframe = document.createElement("iframe");
iframe.title = "A page in the phone";
const address = (name: string): string => `./framed.html?view=${name}&tone=${tone}`;
const own = document.createElement("div");
own.className = "page";
own.innerHTML = `<form id="own"><input id="first" aria-label="First" placeholder="First" /><input id="second" aria-label="Second" placeholder="Second" /><input id="third" aria-label="Third" placeholder="Third" /></form>`;
if (view === "own") phone.append(own);
else {
  iframe.src = query.get("src") ?? address(view);
  phone.append(iframe);
}
phone.addEventListener("phone-sim-keyboard", (event) => say(`keyboard ${JSON.stringify((event as CustomEvent<KeyboardState>).detail)}`));

const HOLDS: Readonly<Record<string, () => void>> = {
  upright: () => phone.setAttribute("orientation", "portrait"),
  side: () => phone.setAttribute("orientation", "landscape"),
  "the other side": () => phone.setAttribute("orientation", "landscape-secondary"),
};
HOLDS[query.get("hold") ?? "upright"]?.();

const attach = () => {
  const keyboard = attachKeyboard(phone, { push: query.get("push") === "none" ? "none" : "pan" });
  const finger = query.has("finger") ? attachFinger(keyboard.root) : null;
  if (view === "own") keyboard.watch(own);
  const bridge =
    view === "own"
      ? null
      : connectPage(iframe, phone, {
          onPage: (page) => {
            say(`page ${page.location.pathname}${page.location.search}`);
            const touch = query.has("finger") ? attachFinger(page) : null;
            const end = keyboard.watch(page);
            return () => {
              say("page gone");
              touch?.destroy();
              end();
            };
          },
          onLost: () => say("lost"),
          onEscape: () => say("escape"),
          onLeave: (url) => say(`leave ${url}`),
          ...(query.has("wait") ? { wait: Number(query.get("wait")) || true } : {}),
        });
  return { keyboard, bridge, finger };
};
const attached = query.has("bare") ? null : attach();
const body = query.get("weight") === "3d" ? attachPhone3D(phone, { pose: (query.get("pose") as "angle" | null) ?? "angle" }) : null;
Object.assign(window, { lab: { phone, iframe, log, attach, attachPhone3D, connectPage, attachKeyboard, attachFinger, ...attached, body } });

/** The whole phone in the room it has. */
const place = get("place");
const fit = (): void => {
  place.style.scale = String(Math.min(1, (innerWidth - 24) / phone.offsetWidth, place.clientHeight / phone.offsetHeight));
};
for (const el of [phone, place]) new ResizeObserver(fit).observe(el);

const button = (row: string, name: string, run: () => void): void => {
  const el = document.createElement("button");
  el.type = "button";
  el.textContent = name;
  el.addEventListener("click", run);
  get(row).append(el);
};
for (const name of ["form", "talk", "inner"]) button("views", name, () => (iframe.src = address(name)));
button("views", "own children", () => (location.search = "?view=own"));
for (const [name, run] of Object.entries(HOLDS)) button("holds", name, run);
button("holds", "keys away", () => attached?.keyboard.hide());

// The app runs in the phone, the text opens its screens, and the page takes the app's color. On a real phone there is no phone in
// the phone: the app is a card there, and opens over the whole screen.
import "@n-uf/phone-sim/styles.css";
import "@n-uf/phone-sim/3d.css";
import "@n-uf/phone-sim/keyboard.css";
import "@n-uf/phone-sim/element/register";
import { attachPhone3D } from "@n-uf/phone-sim/3d";
import { connectPage } from "@n-uf/phone-sim/bridge";
import { attachKeyboard } from "@n-uf/phone-sim/keyboard";
import { attachFinger } from "@n-uf/phone-sim/touch";
import { FINISH, FIT, PHONE } from "./phone.js";
import { createTide } from "./tide.js";

/** Where there is no room for a phone beside the text, as on a real one, also on its side; the same in page.css. */
const small = matchMedia("(max-width: 860px), (max-height: 430px)");
/** How the phone is held beside each part of the text. */
const POSES = [{ yaw: -17, pitch: 5 }, { yaw: 13, pitch: 4 }, { yaw: -10, pitch: 7 }, { yaw: 11, pitch: 5 }];

const root = document.documentElement;
const $ = (selector) => document.querySelector(selector);
const [phone, app, side] = [$("#phone"), $("#app"), $(".side")];
/** The parts of the text that name a screen, and the one in the middle of the window. */
const parts = [...document.querySelectorAll("[data-app]")];
let now = 0;
/** The folder the app lies in. */
const home = new URL(".", app.src);

/* ---------- the app in the phone ---------- */
let body = null;
/** The app's page, while it is there. */
let page = null;
Object.assign(phone, { preset: PHONE, finish: FINISH, viewportFit: FIT });
const keyboard = attachKeyboard(phone);
connectPage(app, phone, {
  onPage(there) {
    page = there;
    page.postMessage("hello", location.origin); // it answers with its color
    if (now > 0) show(parts[now].dataset.app);
    page.addEventListener("keydown", onKey); // Escape closes it, also from within
    const finger = attachFinger(page); // the mouse works as a finger
    const end = keyboard.watch(page); // and the phone has keys
    return () => {
      page = null;
      finger.destroy();
      end();
    };
  },
});
const place = () => {
  phone.setAttribute("active", String(!small.matches));
  if (small.matches) {
    body?.destroy();
    body = null;
  } else body ??= attachPhone3D(phone, { pose: POSES[now % POSES.length] });
};

/** Opens a screen of the app without loading it again, and without a step in the browser's history. */
function show(address) {
  if (page === null) return; // it asks for the screen itself once it is there
  if (address.startsWith("#")) page.location.replace(new URL(address, page.location.href).href);
  else {
    // A router hears of a new path as it does when somebody goes back to it.
    page.history.replaceState(null, "", new URL(address.replace(/^\//, ""), home));
    page.dispatchEvent(new page.PopStateEvent("popstate"));
  }
}

/* ---------- the text ---------- */
const eye = new IntersectionObserver((seen) => {
  for (const { isIntersecting, target } of seen) {
    const next = parts.indexOf(target);
    if (!isIntersecting || next === now || root.hasAttribute("data-app-open")) continue;
    now = next;
    show(target.dataset.app);
    body?.set({ pose: POSES[now % POSES.length] });
  }
}, { root: document, rootMargin: "-50% 0px" });

/* ---------- the page's color, and the tea around the phone ---------- */
const COLUMNS = 80;
const line = $("#tide path"); // which may have been taken out of the page
const tide = createTide(COLUMNS, (path) => line.setAttribute("d", path(innerWidth, innerHeight)));
/** Where the tea stands in the app, as a share of its height. An app that says nothing of it has a calm line there. */
let level = 0.656;
let top = 0;
const flow = (how) => {
  if (!line) return;
  const { left, right, top: from, height } = app.getBoundingClientRect();
  const at = (x) => Math.round((x / innerWidth) * (COLUMNS - 1));
  const was = top;
  top = from + level * height;
  if (how === "shift") tide.shift(top - was);
  else tide[how](top, [at(left), at(right)]);
};
let heard = false;
addEventListener("message", ({ data, source, origin }) => {
  const told = data?.app;
  if (source !== app.contentWindow || origin !== location.origin || typeof told !== "object" || told === null) return;
  // `color` becomes `--app-color`, and so on. What a page can do with that is up to page.css.
  for (const [name, value] of Object.entries(told)) root.style.setProperty(`--app-${name}`, String(value));
  const height = Number(told.level ?? NaN);
  if (Number.isFinite(height)) level = height;
  flow(heard ? "set" : "jump");
  heard = true;
});
addEventListener("scroll", () => flow("shift"), { passive: true });
addEventListener("resize", () => flow("jump"));
new ResizeObserver(() => flow("jump")).observe(phone);

/* ---------- a real phone: the app over the whole screen, until one goes back ---------- */
const isOpen = () => root.hasAttribute("data-app-open");
/** What keyboards and screen readers get to: of the card only its button, and beside the open app nothing. */
const reach = () => {
  $(".stand").inert = small.matches && !isOpen();
  for (const el of document.querySelectorAll("header, .words, footer")) el.inert = isOpen();
  for (const [name, value] of Object.entries({ role: "dialog", "aria-modal": "true", "aria-label": app.title })) {
    if (isOpen()) side.setAttribute(name, value);
    else side.removeAttribute(name);
  }
};
const open = (full) => {
  if (isOpen() === full) return;
  const from = side.getBoundingClientRect();
  if (full) root.style.setProperty("--hole", `${from.height}px`);
  root.toggleAttribute("data-app-open", full);
  reach();
  flow("jump");
  if (!small.matches) return; // the window has grown, and the phone stands beside the text
  (full ? $(".close") : $(".open")).focus({ preventScroll: true });
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (full) {
    const card = `inset(${Math.max(0, from.top)}px ${innerWidth - from.right}px ${Math.max(0, innerHeight - from.bottom)}px ${from.left}px round 30px)`;
    side.animate({ clipPath: [card, "inset(0 round 0px)"] }, { duration: 480, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  } else side.animate({ opacity: [0.2, 1], scale: [1.04, 1] }, { duration: 320, easing: "ease-out" });
};
/** How long the browser's history was once the app was open. The app's own steps count there too. */
let steps = 0;
function close() {
  if (!isOpen()) return;
  open(false);
  // The step that opened it goes too, unless the app has taken some since: then Back goes through those first.
  if (history.state?.app && history.length === steps) history.back();
}
function onKey(event) {
  if (event.key === "Escape" && !event.defaultPrevented) close();
}
$(".open").addEventListener("click", () => {
  history.pushState({ app: true }, "");
  steps = history.length;
  open(true);
});
$(".close").addEventListener("click", close);
addEventListener("popstate", () => open(false));
addEventListener("keydown", onKey);

small.addEventListener("change", () => {
  if (!small.matches) close();
  reach();
  place();
});
reach();
place();
flow("jump");
for (const part of parts) eye.observe(part);

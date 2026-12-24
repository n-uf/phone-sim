// The stage: the phone with a page of this site in it, the controls around it, and the way from one view to the other. On the
// home page the phone stands beside the words and shows the page to play with; on the way to the Mobile view the words fly
// into the phone, which glides to the middle, and the whole site goes on in there. On a reading page the phone comes in for
// the Mobile view only. What a phone can do is the library's (./parts.ts); this file says where it stands and what for.
//
// One number, `at`, drives the way from Desktop (0) to Mobile (1), so it can turn back at any moment. Nothing runs at rest.
import "@n-uf/phone-sim/element/register";
import { DEVICE_PRESETS, PHONE_FINISHES, resolvePhoneGeometry, type DevicePresetId } from "@n-uf/phone-sim";
import { attachFinger } from "@n-uf/phone-sim/touch";
import { PLAY, STAGE } from "../lib/home.mjs";
import { FRAME_NAME, KEYS, PLAY_NAME } from "../lib/marks.mjs";
import { DOCS, SECTIONS } from "../lib/site.mjs";
import { here, isHome, setFinish, still, wide, type SitePage, type Spot } from "./page";
import { attachKeyboard, connectPage, foldArc, loadPhone3D, postureAt, posturePicker, posturesFor, ringGrip, tiltArc, type Posture, type PostureId, type WeightedPhone } from "./parts";
import { between, mix, plan, smooth, type Place } from "./plan.mjs";
import type { Switches, View, Weight } from "./switches";
import { createTorch } from "./torch";

export interface Stage {
  go(view: View): void;
  draw(weight: Weight): void;
}

/** How the phone is held: a posture of the library's, or its back, which only the story and the page show. */
type Held = PostureId | "back";
/** What the history entry keeps of the Mobile view, so a reload comes back to it. No address says any of it. */
interface Saved {
  readonly view: "mobile";
  readonly weight: Weight;
  readonly preset: DevicePresetId;
  readonly held: PostureId | null;
}

const PHONES: Partial<Record<DevicePresetId, string>> = { "iphone-18-pro": "iPhone 18 Pro", "iphone-18-pro-max": "iPhone 18 Pro Max", "iphone-air": "iPhone Air", android: "Android", "iphone-duo": "iPhone Duo" };
const FOLDABLE: DevicePresetId = "iphone-duo";
/** From one view to the other (ms). */
const FLIGHT = 1200;
/** On the way: until here the phone shows the page to play with, from here on the site. */
const TURNS_PAGE = 0.19;

const root = document.documentElement;
const $ = <E extends HTMLElement>(selector: string, from: ParentNode = document): E => from.querySelector(selector) as E;

export function createStage(switches: Switches): Stage {
  const stage = $("#stage");
  const site = $("#site");
  const frame = $("#phone");
  const glass = $(".glass", frame);
  /** This page's own address and title: the Mobile view shows those of the page in the phone. */
  const home = { path: location.pathname, address: location.pathname + location.search + location.hash, title: document.title };
  const saved = root.dataset.view === "mobile" ? (history.state as Saved) : null;

  let want: 0 | 1 = saved === null ? 0 : 1;
  let at: number = want;

  /* ---------- the phone and how it is held ---------- */
  let preset: DevicePresetId = saved?.preset ?? "iphone-18-pro";
  let weight: Weight = saved?.weight ?? "3d";
  let hold: Held = "front";
  /** What was picked in the Mobile view; the story holds the phone its own way. */
  let picked: PostureId | null = saved?.held ?? null;
  /** How the body was held before the light frame took its place. */
  let before: Held = "front";
  let phone: WeightedPhone | null = null;

  const postures = (): Posture[] => posturesFor(preset, weight);
  /** The same way to hold it, or what comes closest on this kind of phone. */
  const like = (id: Held): Held => {
    if (id === "back" || postures().some((posture) => posture.id === id)) return id;
    const other = posturesFor(preset === FOLDABLE ? "iphone-18-pro" : FOLDABLE, "3d").find((posture) => posture.id === id);
    return other?.nearest ?? "front";
  };
  const usual = (): PostureId => (weight === "light" ? "front" : preset === FOLDABLE ? "open" : "angle");
  const handy = (): Held => (picked === null ? usual() : like(picked));
  /** What the light frame can't show becomes what comes closest. */
  const shown = (id: Held): Held => {
    if (id === "back") return weight === "light" ? "front" : id;
    const posture = postures().find((one) => one.id === id);
    return posture?.disabled ? posture.nearest : id;
  };
  const words = STAGE.postures.words as Readonly<Record<PostureId, string>>;
  const items = () => postures().map((posture) => ({ ...posture, label: words[posture.id] }));

  const put = (id: Held): void => {
    const posture = postures().find((one) => one.id === id);
    frame.setAttribute("orientation", posture?.orientation ?? "portrait");
    frame.setAttribute("fold", String(posture?.fold ?? 180));
  };
  const mark = (id: Held): void => picker.set({ value: id === "back" ? null : id });
  const pose = (id: Held): void => {
    hold = shown(like(id));
    put(hold);
    const posture = postures().find((one) => one.id === hold);
    if (weight === "3d") phone?.set({ pose: posture?.pose ?? "back", exploded: posture?.exploded ?? false, turnable: hold !== "front" });
    mark(hold);
    const fixed = weight === "light" || hold === "front";
    tilt.set({ disabled: fixed });
    ring.set({ disabled: fixed });
    rest();
  };
  const choose = (id: DevicePresetId): void => {
    const another = (id === FOLDABLE) !== (preset === FOLDABLE);
    preset = id;
    frame.setAttribute("preset", id);
    for (const tab of models.children) tab.setAttribute("aria-pressed", String((tab as HTMLElement).dataset.model === id));
    foldBay.inert = id !== FOLDABLE;
    if (another) {
      picker.set({ items: items() });
      before = like(before);
      pose(hold);
      if (picked !== null) picked = hold === "back" ? null : hold;
    } else rest();
    remember();
  };

  /** 2D or 3D around the very same page. What only the body can show waits, dimmed, in its place. */
  const draw = (next: Weight): void => {
    if (next === weight) return;
    if (next === "light") before = hold;
    weight = next;
    switches.depth.set({ value: next });
    root.dataset.depth = next;
    picker.set({ items: items() });
    if (phone !== null) phone.set({ weight: next });
    else if (next === "3d") void bring3D();
    pose(next === "light" ? hold : before === "front" && hold === "front" ? usual() : before);
    remember();
  };
  const bring3D = async (): Promise<void> => {
    const { attachPhone3D } = await loadPhone3D();
    if (weight !== "3d" || phone !== null) return;
    phone = attachPhone3D(frame, { pose: "front", turnable: false, ring: true, second: pages, mark: text });
    if (phone.state.webgl === "none") {
      phone.destroy();
      phone = null;
      const { light, body, none } = STAGE.depth;
      switches.depth.set({ items: [{ id: "light", label: light }, { id: "3d", label: body, disabled: true }] });
      $("#depth").title = none;
      draw("light");
      return;
    }
    lightFrom(phone);
    for (const control of [tilt, fold, ring]) control.set({ phone });
    // On the way it stays as it is; it is held as it should be once it is there.
    if (at === want) pose(want === 1 ? handy() : hold);
  };

  /* ---------- the page in it ---------- */
  let page: HTMLIFrameElement | null = null;
  let inside: { readonly win: Window; readonly page: SitePage } | null = null;
  /** Where the next page in the phone goes on, once it is there. */
  let goesOn: Spot | null = null;
  let text = PLAY.mark.value;
  const lightFrom = createTorch(frame, $("#place"));
  const keys = attachKeyboard(frame);
  attachFinger(keys.root, { toLocal: (x, y) => (phone?.state.weight === "3d" ? phone.toLocal(x, y) : { x, y }) });

  const paint = (id: string): void => {
    setFinish(id);
    frame.setAttribute("finish", id);
    for (const dot of dots.children) dot.setAttribute("aria-pressed", String((dot as HTMLElement).dataset.finish === id));
    dotName.textContent = PHONE_FINISHES.find((finish) => finish.id === id)?.label ?? "";
  };
  /** The status bar's ink, and what the page's place shows while a page is on its way, follow the page's ground. */
  const ground = (): void => {
    if (page === null || inside === null) return;
    frame.setAttribute("surface", inside.page.dark() ? "dark" : "light");
    page.toggleAttribute("data-ground", !inside.page.home);
    const { documentElement } = inside.win.document;
    page.style.setProperty("--ground", inside.win.getComputedStyle(documentElement).backgroundColor);
    page.style.colorScheme = inside.page.dark() ? "dark" : "light";
  };

  const open = (path: string): void => {
    if (page !== null) return;
    page = document.createElement("iframe");
    page.title = STAGE.page;
    page.name = want === 0 && at === 0 ? PLAY_NAME : FRAME_NAME;
    page.src = path;
    glass.append(page);
    connectPage(page, frame, {
      onEscape: () => {
        if (want === 0) return;
        go("desktop");
        $('#view [aria-checked="true"]').focus({ preventScroll: true });
      },
      onPage(win) {
        const finger = attachFinger(win);
        const quiet = keys.watch(win);
        const { sitePage } = win;
        if (sitePage !== undefined) {
          inside = { win, page: sitePage };
          sitePage.told = {
            finish(id) {
              here.finish(id);
              paint(id);
            },
            count: (n) => here.count?.(n),
            theme: ground,
            mark(words) {
              text = words;
              phone?.set({ mark: words });
            },
            over: () => pose("back"),
            option: (name, on) => frame.setAttribute(name, name === "status-bar" && on ? "auto" : String(on)),
          };
          sitePage.count?.(here.counted?.() ?? 0);
          if (root.dataset.colour !== undefined) sitePage.finish(root.dataset.colour);
          ground();
        }
        (page as HTMLIFrameElement).dataset.here = "";
        if (want === 1) {
          follow();
          if (trip !== null && trip.to === null) trip.to = sitePage?.wordsAt?.(trip.id) ?? null;
        }
        swap();
        if (goesOn !== null) sitePage?.lookAt(goesOn);
        goesOn = null;
        pageIsHere();
        return () => {
          finger.destroy();
          quiet();
          inside = null;
        };
      },
    });
  };
  let pageIsHere = (): void => {};
  const firstPage = new Promise<void>((done) => (pageIsHere = done));

  /** The address and the title are those of the page one reads, whichever view it is read in. */
  const remember = (): void => {
    if (want === 1) history.replaceState({ view: "mobile", weight, preset, held: picked } satisfies Saved, "", inside?.win.location.pathname ?? location.href);
    else history.replaceState(null, "", home.address);
  };
  const follow = (): void => {
    remember();
    document.title = (want === 1 && inside?.win.document.title) || home.title;
    const path = inside?.win.location.pathname;
    for (const link of pages.querySelectorAll("a")) {
      if (link.pathname === path) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
  };
  const elsewhere = (): boolean => inside !== null && inside.win.location.pathname !== home.path;
  const keep = (): void => {
    if (inside === null) return;
    try {
      sessionStorage.setItem(KEYS.place, JSON.stringify({ path: inside.win.location.pathname, spot: inside.page.exact() }));
    } catch {
      // storage is off: the next page starts at its top
    }
  };

  /* ---------- the controls ---------- */
  const models = $("#models");
  const dots = $("#dots");
  const dotName = $("#dot-name");
  const foldBay = $(".fold-bay");
  const picker = posturePicker($("#postures"), {
    label: STAGE.postures.label,
    items: items(),
    value: null,
    onPick(id) {
      if (want === 1) picked = id as PostureId;
      pose(id as PostureId);
      remember();
    },
  });
  const tilt = tiltArc($("#tilt"), null, { label: STAGE.tilt, disabled: true });
  const ring = ringGrip(frame, null, { label: STAGE.ring.label, words: STAGE.ring, disabled: true });
  const fold = foldArc($("#fold"), frame, null, {
    label: STAGE.fold,
    onFold(degrees, done) {
      if (!done) return;
      hold = postureAt(preset, degrees, { orientation: frame.getAttribute("orientation") ?? "portrait", weight });
      if (want === 1) picked = hold;
      mark(hold);
      remember();
    },
  });
  const button = (className: string, name: string, value: string): HTMLButtonElement => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = className;
    el.dataset[name] = value;
    return el;
  };
  models.setAttribute("aria-label", STAGE.phones);
  for (const [id, name] of Object.entries(PHONES) as [DevicePresetId, string][]) {
    const tab = button("tab", "model", id);
    const small = document.createElement("small");
    small.textContent = `${DEVICE_PRESETS[id].width} × ${DEVICE_PRESETS[id].height}`;
    tab.append(name, small);
    tab.addEventListener("click", () => choose(id));
    models.append(tab);
  }
  dots.setAttribute("aria-label", STAGE.finish);
  for (const { id, label, metal } of PHONE_FINISHES) {
    const dot = button("dot", "finish", id);
    dot.ariaLabel = dot.title = label;
    dot.style.setProperty("--m", metal);
    dot.append(document.createElement("i"));
    dot.addEventListener("click", () => {
      here.finish(id);
      inside?.page.finish(id);
      paint(id);
    });
    dots.append(dot);
  }
  dotName.setAttribute("aria-live", "polite");

  /** The other half of a folded phone lists the site's pages. */
  const pages = document.createElement("nav");
  pages.className = "other-half";
  pages.ariaLabel = STAGE.pages.title;
  const title = document.createElement("p");
  title.textContent = STAGE.pages.title;
  pages.append(title);
  const useCases = SECTIONS.find(({ dir }) => dir === "use-cases");
  for (const [path, label] of [["/", STAGE.pages.home], ...DOCS.map((doc) => [doc.path, doc.label]), ["/use-cases/", useCases?.title ?? ""]]) {
    const link = document.createElement("a");
    link.href = path;
    link.textContent = label;
    link.addEventListener("click", (event) => {
      if (want === 0 || inside === null || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      if (inside.win.location.pathname !== path) inside.win.location.assign(path);
    });
    pages.append(link);
  }

  /* ---------- where everything stands ---------- */
  /** The size the phone is going to have: the frame's own styles still say the old one for a moment after a change. */
  const placeIn = (view: 0 | 1): Place => {
    const size = resolvePhoneGeometry(preset, { finish: "burgundy", orientation: (frame.getAttribute("orientation") ?? "portrait") as "portrait", fold: Number(frame.getAttribute("fold") ?? 180) });
    const room = { width: stage.clientWidth, height: stage.clientHeight };
    if (view === 1 || isHome) return plan(view, room, size, hold);
    // A reading page has no phone beside it: it comes from a little below, and goes there again.
    const there = plan(1, room, size, hold);
    return { ...there, k: there.k * 0.9, gy: there.gy + 56 };
  };
  let now: Place | null = null;
  const set = (place: Place): void => {
    now = place;
    for (const [name, value] of Object.entries(place)) stage.style.setProperty(`--${name}`, name === "k" ? value.toFixed(4) : `${value.toFixed(2)}px`);
  };
  const rest = (): void => {
    if (at !== want) return;
    set(placeIn(want));
    ring.set({});
  };

  /* ---------- from one view to the other ---------- */
  /** The words that fly: where they stand in the window, and where they will stand in the phone. */
  let trip: { readonly el: HTMLElement; readonly id: string; readonly x: number; readonly y: number; readonly w: number; to: { readonly left: number; readonly right: number; readonly top: number } | null } | null = null;
  let raf = 0;
  let last = 0;
  let playing = true;

  /** Where a point of the page in the phone is in the window. */
  const inWindow = (x: number, y: number): { readonly x: number; readonly y: number } => {
    const point = phone?.state.weight === "3d" ? phone.toScreen(x, y) : null;
    if (point !== null) return point;
    const box = glass.getBoundingClientRect();
    return { x: box.left + x * (now?.k ?? 1), y: box.top + y * (now?.k ?? 1) };
  };
  const wordsInside = (id: string): HTMLElement | null => inside?.win.document.querySelector(`[data-spot="${CSS.escape(id)}"] .col`) ?? null;
  const hush = (id: string, opacity: string): void => {
    const el = wordsInside(id);
    if (el !== null) el.style.opacity = opacity;
  };
  /** Beside the words the phone shows the page to play with; on the way that one fades and the site takes its place. */
  const swap = (): void => {
    if (inside === null || !inside.page.home) return;
    const plays = isHome && at < TURNS_PAGE;
    const box = inside.win.document.querySelector<HTMLElement>("#site");
    playing = inside.win.document.documentElement.dataset.play !== undefined;
    if (plays !== playing) {
      inside.win.name = plays ? PLAY_NAME : FRAME_NAME;
      inside.page.play?.(plays);
      if (!plays && trip !== null && want === 1) inside.page.lookAt({ id: trip.id, part: 0 });
    }
    if (box !== null) box.style.opacity = !isHome || at === 0 || at === 1 ? "" : String(plays ? 1 - smooth(0, 0.17, at) : smooth(0.21, 0.42, at));
  };

  const picture = (): void => {
    swap();
    const [from, to] = [placeIn(0), placeIn(1)];
    const place = between(from, to, smooth(0.04, 0.86, at));
    set(place);
    ring.set({});
    if (!isHome) {
      stage.style.opacity = at === 1 ? "" : String(smooth(0.08, 0.6, at));
      site.style.opacity = at === 0 ? "" : String(1 - smooth(0, 0.42, at));
      return;
    }
    root.style.setProperty("--rest", String(1 - smooth(0, 0.26, at)));
    // The words fly through where these stand, so they step aside and come back behind them.
    stage.style.setProperty("--aside", String(1 - smooth(0.01, 0.12, at) + smooth(0.74, 0.94, at)));
    if (trip === null) return;
    const { el, id, x, y, w, to: goal } = trip;
    if (goal !== null) {
      const fly = smooth(0.02, 0.74, at);
      const a = inWindow(goal.left, goal.top);
      const b = inWindow(goal.right, goal.top);
      const scale = mix(1, Math.hypot(b.x - a.x, b.y - a.y) / w, fly);
      el.style.transform = at === 0 ? "" : `translate(${mix(0, a.x - x, fly).toFixed(2)}px,${mix(0, a.y - y, fly).toFixed(2)}px) scale(${scale.toFixed(4)})`;
      hush(id, at === 0 || at === 1 ? "" : String(smooth(0.5, 0.78, at)));
    }
    el.style.opacity = at === 0 ? "" : String(1 - smooth(goal === null ? 0 : 0.52, goal === null ? 0.3 : 0.8, at));
  };
  const land = (): void => {
    if (trip === null) return;
    trip.el.removeAttribute("data-flying");
    trip.el.style.transform = trip.el.style.opacity = "";
    hush(trip.id, "");
    trip = null;
  };
  const board = (id: string): void => {
    land();
    if (!isHome) return;
    const el = $(`[data-spot="${CSS.escape(id)}"] .col`, site) ?? $("[data-spot] .col", site);
    const box = el.getBoundingClientRect();
    const part = (el.closest("[data-spot]") as HTMLElement).dataset.spot as string;
    trip = { el, id: part, x: box.left, y: box.top, w: box.width, to: inside?.page.wordsAt?.(part) ?? null };
    el.dataset.flying = "";
  };
  const arrive = (): void => {
    raf = last = 0;
    root.removeAttribute("data-moving");
    land();
    picture();
    // The phone arrives ready to use, however the story held it; unless one had picked how to hold it.
    if (want === 1) pose(handy());
    else if (isHome) scene(true);
  };
  const step = (time: number): void => {
    const dt = last === 0 ? 16 : Math.min(time - last, 40);
    last = time;
    at = Math.min(1, Math.max(0, at + (want === 1 ? dt : -dt) / FLIGHT));
    if (at === want) return arrive();
    picture();
    raf = requestAnimationFrame(step);
  };

  /** Out of the phone on another page than this one: that page opens where one was reading. */
  let leaving = 0;
  const leave = (): void => {
    const to = (inside as NonNullable<typeof inside>).win.location;
    keep();
    root.style.background = inside?.win.getComputedStyle(inside.win.document.documentElement).backgroundColor ?? "";
    root.dataset.leaving = "";
    leaving = window.setTimeout(() => {
      history.replaceState(null, "", home.address);
      location.replace(to.pathname);
    }, still.matches ? 0 : 240);
  };
  const stay = (): void => {
    clearTimeout(leaving);
    leaving = 0;
    root.removeAttribute("data-leaving");
    root.style.background = "";
  };

  const go = (view: View): void => {
    switches.view.set({ value: view });
    const to = view === "mobile" ? 1 : 0;
    if (leaving !== 0) return to === 1 ? stay() : undefined;
    if (to === want) return;
    keys.hide();
    if (to === 0 && elsewhere()) return leave();
    if (at === want) {
      if (to === 1) {
        const spot = here.spot();
        open(home.path);
        if (inside === null) goesOn = spot;
        else if (!isHome) inside.page.lookAt(spot);
        board(spot.id);
      } else {
        const spot = inside?.page.spot() ?? here.spot();
        // The page to play with is not a part of the page here: it stands under the first words.
        const seen = isHome && spot.id === "play" ? { id: "hero", part: 0 } : spot;
        here.lookAt(seen);
        board(seen.id);
      }
    }
    want = to;
    root.dataset.view = view;
    root.dataset.moving = "";
    site.inert = want === 1;
    if (weight === "3d") phone?.set({ pose: "front", turnable: false, exploded: false });
    if (want === 1) {
      hold = shown(handy());
      put(hold);
      mark(hold);
    }
    follow();
    if (still.matches) {
      at = want;
      cancelAnimationFrame(raf);
      arrive();
    } else if (raf === 0) raf = requestAnimationFrame(step);
  };

  /* ---------- the story: beside each part of the page the phone is held as it says ---------- */
  let live = "";
  const sceneNow = (): string | undefined => $(`[data-spot="${CSS.escape(here.spot().id)}"]`).dataset.scene;
  const scene = (again = false): void => {
    if (want !== 0 || at !== 0) return;
    const id = sceneNow();
    if (id === undefined) return;
    if (page === null) openWhenReady();
    if (id === live && !again) return;
    live = id;
    pose(id as Held);
  };
  let looking = 0;
  if (isHome) {
    addEventListener("scroll", () => {
      if (looking === 0) looking = requestAnimationFrame(() => {
        looking = 0;
        scene();
      });
    }, { passive: true });
  }
  /** The page in the phone never competes with this one for the first picture. */
  let waits = false;
  const openWhenReady = (): void => {
    if (waits) return;
    waits = true;
    if (document.readyState === "complete") open(home.path);
    else addEventListener("load", () => setTimeout(() => open(home.path)), { once: true });
  };

  /* ---------- start ---------- */
  here.told.count = (n) => inside?.page.count?.(n);
  if (root.dataset.colour !== undefined) here.finish(root.dataset.colour);
  paint(root.dataset.colour ?? "burgundy");
  frame.setAttribute("preset", preset);
  for (const tab of models.children) tab.setAttribute("aria-pressed", String((tab as HTMLElement).dataset.model === preset));
  foldBay.inert = preset !== FOLDABLE;
  root.dataset.depth = weight;
  root.dataset.view = want === 1 ? "mobile" : "desktop";
  switches.depth.set({ value: weight });
  frame.addEventListener("phone-sim-change", (event) => event.target === frame && rest());
  // Its place glides to a new size; the words on the ring keep theirs once it is there.
  $("#place").addEventListener("transitionend", (event) => event.target === event.currentTarget && ring.set({}));
  addEventListener("keydown", (event) => {
    if (event.key === "Escape" && want === 1 && !event.defaultPrevented && !event.repeat) go("desktop");
  });
  new ResizeObserver(() => (at === want ? rest() : picture())).observe(stage);
  wide.addEventListener("change", () => {
    // Too small for a stage: the site stands alone, as it is. With room again it is the Desktop view.
    if (wide.matches || (want === 0 && at === 0)) return;
    if (leaving !== 0) return;
    cancelAnimationFrame(raf);
    want = 0;
    at = 0;
    root.dataset.view = "desktop";
    switches.view.set({ value: "desktop" });
    site.inert = false;
    follow();
    arrive();
  });
  addEventListener("pagehide", () => want === 1 && leaving === 0 && keep());
  addEventListener("pageshow", (event) => {
    if (!event.persisted || leaving === 0) return;
    // Brought back by the browser as it was left: on its way out of the phone.
    stay();
    want = 0;
    at = 0;
    root.dataset.view = "desktop";
    site.inert = false;
    follow();
    arrive();
  });
  if (want === 1) {
    site.inert = true;
    try {
      const kept = JSON.parse(sessionStorage.getItem(KEYS.place) ?? "null") as { path?: string; spot?: Spot } | null;
      if (kept?.path === home.path) goesOn = kept.spot ?? null;
      sessionStorage.removeItem(KEYS.place);
    } catch {
      // nothing is kept: the page starts at its top
    }
    hold = shown(handy());
    put(hold);
    mark(hold);
    rest();
    open(home.path);
  } else if (isHome) scene(true);
  stage.dataset.ready = "";
  // The page first, then the body around it: the light frame is there already.
  if (weight === "3d") void Promise.race([firstPage, new Promise((late) => setTimeout(late, isHome || want === 1 ? 2500 : 0))]).then(bring3D);

  return { go, draw };
}

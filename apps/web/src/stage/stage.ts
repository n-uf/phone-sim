// The stage: the phone with a page of this site in it, the controls around it, and the way from one view to the other. On the
// home page the phone stands beside the words and shows the page to play with; on the way to the Mobile view the words fly
// into the phone, which glides to the middle, and the whole site goes on in there. On a reading page the phone comes in for
// the Mobile view only. What a phone can do is the library's; this file says where it stands and what for.
//
// One number, `at`, drives the way from Desktop (0) to Mobile (1), so it can turn back at any moment. Nothing runs at rest.
import "@n-uf/phone-sim/element/register";
import { PHONE_FINISHES, resolvePhoneGeometry, type DevicePresetId } from "@n-uf/phone-sim";
import { connectPage, type PageBridge } from "@n-uf/phone-sim/bridge";
import { attachKeyboard } from "@n-uf/phone-sim/keyboard";
import keyboard from "@n-uf/phone-sim/keyboard.css?inline";
import { attachFinger } from "@n-uf/phone-sim/touch";
import { PLAY, STAGE } from "../lib/home.mjs";
import { BODY_COMES, FRAME_NAME, KEYS, PLAY_NAME } from "../lib/marks.mjs";
import { DOCS, SECTIONS } from "../lib/site.mjs";
import { PHONE_IDS, phoneTabs } from "./models";
import { here, isHome, pocket, setFinish, still, wide, type SitePage, type Spot } from "./page";
import { foldArc, loadPhone3D, postureAt, posturePicker, posturesFor, ringGrip, tiltArc, type Phone3D, type Posture, type PostureId } from "./parts";
import { between, mix, plan, planPocket, smooth, type Place } from "./plan.mjs";
import { addStyle } from "./style";
import type { Switches, View, Weight } from "./switches";
import { createTorch } from "./torch";

addStyle(keyboard);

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

const FOLDABLE: DevicePresetId = "iphone-duo";
/** From one view to the other (ms). */
const FLIGHT = 1200;
/** How long a page may take to come into the phone (ms). */
const PATIENCE = 12_000;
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
  let phone: Phone3D | null = null;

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
  /** `asIs`: a phone that is held so already keeps the angle it was folded to by hand, which isn't quite the posture's. */
  const pose = (id: Held, asIs = false): void => {
    const next = shown(like(id));
    if (!asIs || next !== hold) put(next);
    hold = next;
    const posture = postures().find((one) => one.id === hold);
    if (weight === "3d") phone?.set({ pose: posture?.pose ?? "back", exploded: posture?.exploded ?? false, turnable: hold !== "front" });
    mark(hold);
    const fixed = weight === "light" || hold === "front";
    tilt.set({ disabled: fixed });
    ring.set({ disabled: fixed });
    rest();
  };
  /** Only a foldable has a fold to change, and seven ways to be held. */
  const foldable = (): void => {
    foldBay.inert = preset !== FOLDABLE;
    stage.toggleAttribute("data-foldable", preset === FOLDABLE);
  };
  const choose = (id: DevicePresetId): void => {
    const another = (id === FOLDABLE) !== (preset === FOLDABLE);
    preset = id;
    frame.setAttribute("preset", id);
    markPhone(id);
    foldable();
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
    if (next === "light") {
      before = hold;
      coming = null;
    }
    weight = next;
    switches.depth.set({ value: next });
    root.dataset.depth = next;
    picker.set({ items: items() });
    if (phone !== null) phone.set({ weight: next });
    else if (next === "3d") void bring3D();
    pose(next === "light" ? hold : before === "front" && hold === "front" ? usual() : before, true);
    remember();
  };
  /** The load that is under way: a new wish for 3D joins it, and only a wish for 2D gives it up. */
  let coming: ReturnType<typeof loadPhone3D> | null = null;
  const bring3D = async (): Promise<void> => {
    if (weight !== "3d" || phone !== null || coming !== null) return;
    const mine = (coming = loadPhone3D());
    const part = await mine.catch(() => null);
    if (mine !== coming) return;
    coming = null;
    // Somebody only passed over the switch of a reading page: it is asked for again with the Mobile view.
    if (!isHome && want === 0) return;
    if (part === null) {
      say(STAGE.flat);
      draw("light"); // its switch is there for another try
      return;
    }
    unsay(STAGE.flat);
    dispatchEvent(new Event(BODY_COMES));
    phone = part.attachPhone3D(frame, { pose: "front", turnable: false, ring: true, second: pages, mark: text });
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
    if (at === want) pose(want === 1 ? handy() : hold, true);
  };
  /** A reading page's phone has no body while nobody sees it: the page may have a phone of its own beside its text. */
  const drop3D = (): void => {
    phone?.destroy();
    phone = null;
    for (const control of [tilt, fold, ring]) control.set({ phone: null });
  };

  const notice = document.createElement("p");
  notice.className = "notice";
  notice.setAttribute("role", "status");
  document.body.append(notice);
  /** The clock of the word that is shown. */
  let noticed = 0;
  const say = (words: string): void => {
    clearTimeout(noticed);
    notice.textContent = words;
    notice.dataset.on = "";
    noticed = window.setTimeout(unsay, 7000, words);
  };
  /** Takes a word away: its time is over, or it isn't true any more. */
  const unsay = (words: string): void => {
    if (notice.textContent !== words) return;
    clearTimeout(noticed);
    notice.removeAttribute("data-on");
    noticed = window.setTimeout(() => (notice.textContent = ""), 400); // once it has faded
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
    // The room's colours glide there. Once they are, the body has to look again, or its ring keeps the one it saw on the way.
    setTimeout(() => (frame.dataset.painted = id), 680);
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
  };

  let bridge: PageBridge | null = null;
  /** Runs out when a page doesn't come. */
  let patience = 0;
  const wait = (): void => {
    clearTimeout(patience);
    patience = window.setTimeout(lost, PATIENCE);
  };
  /** The page didn't come: a word says so, and one is on the Desktop, where nothing is missing. The next wish tries again. */
  let refused = false;
  const lost = (): void => {
    close();
    refused = true;
    if (want === 0) return; // the still picture is there, and nobody asked for more
    say(STAGE.lost);
    out();
  };
  const close = (): void => {
    bridge?.destroy();
    clearTimeout(patience);
    page?.remove();
    bridge = page = inside = null;
  };
  /** Another page in the phone, in the place of the one that is there: nothing for Back to stop at. */
  const turnTo = (address: string, name: string): void => {
    if (page === null || bridge?.state !== "ready" || bridge.page === null) {
      close();
      open(address, name);
      return;
    }
    page.removeAttribute("data-here");
    inside = null;
    bridge.page.name = name;
    bridge.page.location.replace(address);
    wait();
  };
  /**
   * On the Desktop the home page's phone holds the page to play with, whatever way one came: a link that was still loading,
   * the browser's Back and Forward, a page that isn't one of the site's own.
   */
  const settle = (): void => {
    if (isHome && page !== null && want === 0 && at === 0 && bridge?.state === "ready" && (inside === null || elsewhere())) turnTo(home.address, PLAY_NAME);
  };

  const open = (address: string, name: string): void => {
    if (page !== null) return;
    page = document.createElement("iframe");
    page.title = STAGE.page;
    page.name = name;
    page.src = address;
    glass.append(page);
    wait();
    bridge = connectPage(page, frame, {
      // The browser's own page about an error, for example. A moment later, since the bridge may say so before it is here.
      onLost: () => setTimeout(() => bridge?.state === "foreign" && lost(), 0),
      onEscape: () => want === 1 && out(),
      onPage(win) {
        clearTimeout(patience);
        const { sitePage } = win;
        if (sitePage === undefined && win.location.pathname === home.path) {
          // An answer from the server, but not the page.
          setTimeout(lost, 0);
          return undefined;
        }
        unsay(STAGE.lost);
        const finger = attachFinger(win);
        const quiet = keys.watch(win);
        win.addEventListener("hashchange", () => want === 1 && remember());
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
        if (isHome && want === 0 && at === 0 && (inside === null || elsewhere())) setTimeout(settle, 0); // never shown
        else (page as HTMLIFrameElement).dataset.here = "";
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
          if (page !== null) wait(); // the next one is on its way
        };
      },
    });
  };
  let pageIsHere = (): void => {};
  const firstPage = new Promise<void>((done) => (pageIsHere = done));

  /** The address and the title are those of the page one reads, whichever view it is read in. */
  /** The window in the phone, also while it shows a page of this address that isn't one of the site's own, as an example. */
  const live = (): Window | null => bridge?.page ?? null;
  const addressInside = (): string | null => {
    const at = live()?.location;
    return at === undefined ? null : at.pathname + at.search + at.hash;
  };
  const remember = (): void => {
    if (want === 1) history.replaceState({ view: "mobile", weight, preset, held: picked } satisfies Saved, "", addressInside() ?? location.href);
    else history.replaceState(null, "", home.address);
  };
  const follow = (): void => {
    remember();
    document.title = (want === 1 && live()?.document.title) || home.title;
    const path = live()?.location.pathname;
    for (const link of pages.querySelectorAll("a")) {
      if (link.pathname === path) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
  };
  const elsewhere = (): boolean => (live()?.location.pathname ?? home.path) !== home.path;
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
  models.setAttribute("aria-label", STAGE.phones);
  const markPhone = phoneTabs(models, PHONE_IDS, (id) => choose(id));
  dots.setAttribute("aria-label", STAGE.finish);
  for (const { id, label, metal } of PHONE_FINISHES) {
    const dot = document.createElement("button");
    dot.type = "button";
    dot.className = "dot";
    dot.dataset.finish = id;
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
      const win = live();
      if (want === 0 || win === null || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      if (win.location.pathname !== path) win.location.assign(path);
    });
    pages.append(link);
  }

  /* ---------- where everything stands ---------- */
  /** The size the phone is going to have: the frame's own styles still say the old one for a moment after a change. */
  const placeIn = (view: 0 | 1): Place => {
    const size = resolvePhoneGeometry(preset, { finish: "burgundy", orientation: (frame.getAttribute("orientation") ?? "portrait") as "portrait", fold: Number(frame.getAttribute("fold") ?? 180) });
    const room = { width: stage.clientWidth, height: stage.clientHeight };
    if (pocket.matches) {
      const { scrollPaddingTop, scrollPaddingBottom } = getComputedStyle(stage);
      return planPocket(room, size, hold, { top: parseFloat(scrollPaddingTop) || 0, bottom: parseFloat(scrollPaddingBottom) || 0 });
    }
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
  /** It was opened on the way to the Mobile view, as the whole page: it never was the page to play with. */
  let straight = false;
  const swap = (): void => {
    if (inside === null || !inside.page.home) return;
    const plays = isHome && at < TURNS_PAGE && !straight;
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
    straight = false; // on the way back it fades into the page to play with like any other
    swap(); // while it is known which words flew: without motion this is the only picture
    land();
    picture();
    settle();
    // The phone arrives ready to use, however the story held it; unless one had picked how to hold it.
    if (want === 1) pose(handy());
    else if (isHome) scene(true);
    else drop3D();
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
    const address = addressInside() as string;
    keep();
    root.style.background = inside?.win.getComputedStyle(inside.win.document.documentElement).backgroundColor ?? ""; // an example has none
    root.dataset.leaving = "";
    // A step of its own in the history: Back leads to the page one had come from.
    leaving = window.setTimeout(() => {
      history.replaceState(null, "", home.address);
      location.assign(address);
    }, still.matches || !wide.matches ? 0 : 240);
  };
  /** Back to the Desktop by a key or a fault, with the focus on what leads into the phone again: what had it may be gone. */
  const out = (): void => {
    go("desktop");
    $('#view [aria-checked="true"]').focus({ preventScroll: true });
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
    // The page of this address, also when the phone has lost it meanwhile, by the browser's Forward for example.
    if (to === 1 && (page === null || (at === 0 && (inside === null || elsewhere())))) {
      refused = false;
      straight = isHome;
      if (page === null) open(home.address, FRAME_NAME);
      else turnTo(home.address, FRAME_NAME);
    }
    if (at === want) {
      if (to === 1) {
        const spot = here.spot();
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
      void bring3D(); // a reading page's has none while nobody sees it
      hold = shown(handy());
      put(hold);
      mark(hold);
    } else if (!isHome) unsay(STAGE.flat); // of a phone that isn't to be seen any more
    follow();
    if (still.matches) {
      at = want;
      cancelAnimationFrame(raf);
      arrive();
    } else if (raf === 0) raf = requestAnimationFrame(step);
  };

  /* ---------- the story: beside each part of the page the phone is held as it says ---------- */
  let told = "";
  const sceneNow = (): string | undefined => $(`[data-spot="${CSS.escape(here.spot().id)}"]`).dataset.scene;
  const scene = (again = false): void => {
    if (want !== 0 || at !== 0) return;
    const id = sceneNow();
    // On a narrow page some controls are there in their own part only.
    stage.dataset.part = here.spot().id;
    if (id === undefined) return;
    if (page === null && !refused) openWhenReady();
    if (id === told && !again) return;
    told = id;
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
    const begin = (): void => {
      waits = false;
      if (want === 0) open(home.address, PLAY_NAME);
    };
    if (document.readyState === "complete") begin();
    else addEventListener("load", () => setTimeout(begin), { once: true });
  };

  /* ---------- start ---------- */
  here.told.count = (n) => inside?.page.count?.(n);
  if (root.dataset.colour !== undefined) here.finish(root.dataset.colour);
  paint(root.dataset.colour ?? "burgundy");
  // A finish picked on the page itself, where a low window has no stage: the phone has it when it comes back.
  new MutationObserver(() => {
    const { colour } = root.dataset;
    if (colour === undefined || colour === frame.getAttribute("finish")) return;
    inside?.page.finish(colour);
    paint(colour);
  }).observe(root, { attributeFilter: ["data-colour"] });
  frame.setAttribute("preset", preset);
  markPhone(preset);
  foldable();
  root.dataset.depth = weight;
  root.dataset.view = want === 1 ? "mobile" : "desktop";
  switches.depth.set({ value: weight });
  frame.addEventListener("phone-sim-change", (event) => event.target === frame && rest());
  // Its place glides to a new size; the words on the ring keep theirs once it is there.
  $("#place").addEventListener("transitionend", (event) => event.target === event.currentTarget && ring.set({}));
  addEventListener("keydown", (event) => {
    if (event.key === "Escape" && want === 1 && !event.defaultPrevented && !event.repeat) out();
  });
  // In the Mobile view the content is the one in the phone.
  $(".skip").addEventListener("click", (event) => {
    if (want === 0 || page === null) return;
    event.preventDefault();
    page.focus();
    const content = inside?.win.document.querySelector<HTMLElement>("#content");
    if (!content) return;
    content.tabIndex = -1;
    content.focus();
  });
  new ResizeObserver(() => (at === want ? rest() : picture())).observe(stage);
  wide.addEventListener("change", () => {
    // Too small for a stage: the site stands alone, with the page one was reading. With room again it is the Desktop view.
    if (wide.matches || (want === 0 && at === 0)) return;
    if (leaving !== 0) return;
    if (want === 1 && elsewhere()) return leave();
    desktopAtOnce();
  });
  const desktopAtOnce = (): void => {
    cancelAnimationFrame(raf);
    want = 0;
    at = 0;
    root.dataset.view = "desktop";
    switches.view.set({ value: "desktop" });
    site.inert = false;
    follow();
    arrive();
  };
  addEventListener("pagehide", () => want === 1 && leaving === 0 && keep());
  addEventListener("pageshow", (event) => {
    if (!event.persisted || leaving === 0) return;
    // Brought back by the browser as it was left: on its way out of the phone.
    stay();
    desktopAtOnce();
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
    open(home.address, FRAME_NAME);
  } else if (isHome) scene(true);
  stage.dataset.ready = "";
  // The page first, then the body around it: the light frame is there already. On a reading page the stage comes when a hand
  // reaches for the view's switch, and it is meant that the body's file is asked for then too: Mobile is quick that way.
  if (weight === "3d") void Promise.race([firstPage, new Promise((late) => setTimeout(late, isHome || want === 1 ? 2500 : 0))]).then(bring3D);

  return { go, draw };
}

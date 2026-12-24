// The phone beside an article: the one of the home page, with the page's own demo on its glass. The frame is in the HTML and
// belongs to the page (React's, or an element); this gives it the 3D body, the ring, the controls and the way to do without.
// The body loads once the phone is in sight and the page has nothing else to do, and is there only while it can be seen, so
// a page never has two of them.
import "@n-uf/phone-sim/element/register";
import { DEVICE_PRESETS, resolvePhoneGeometry, type DevicePresetId, type PhoneFinishId, type PhoneOrientation } from "@n-uf/phone-sim";
import { STAGE } from "../../../lib/home.mjs";
import { BODY_COMES } from "../../../lib/marks.mjs";
import { fade } from "../../../stage/fade";
import { model, PHONE_IDS, phoneTabs } from "../../../stage/models";
import { loadPhone3D, modelSwitch, ringGrip, type Phone3D } from "../../../stage/parts";
import { ROOM, type Demo, type DemoOptions, type Shown } from "./boot";
import { standAs, turning } from "./stand";
import { untilLight } from "./until";

/** The phones whose page is a phone's in any case: a foldable's is as wide as a small desktop's. */
const IDS = PHONE_IDS.filter((id) => DEVICE_PRESETS[id].width < DEVICE_PRESETS[id].height);
/** How long this phone takes to go before the page fades, and one picture to fade into the next (ms). */
const [GOES, FADES] = [190, 220];

const root = document.documentElement;
const pause = (ms: number): Promise<void> => new Promise((next) => setTimeout(next, ms));
const idle = (): Promise<void> => new Promise((next) => ("requestIdleCallback" in window ? requestIdleCallback(() => next(), { timeout: 2000 }) : setTimeout(next, 200)));

export function createDemoPhone(host: HTMLElement, show: (shown: Shown) => void, { frameSwitch = false, own = false, look = () => ({ pose: "angle" }), ownGrip = false, onPhone, onFlat }: DemoOptions): Demo {
  const life = new AbortController();
  const { signal } = life;
  const $ = (selector: string): HTMLElement => host.querySelector(selector) as HTMLElement;
  const room = matchMedia(ROOM);
  /** Whether it stands beside the text: demo-phone.css says when. */
  const isBeside = (): boolean => getComputedStyle(host).position === "sticky";
  /** The frame that is there: a page may have several, of which one is shown. */
  const frame = (): HTMLElement => [...host.querySelectorAll<HTMLElement>("[data-phone-sim]")].find((one) => one.closest("[hidden]") === null) as HTMLElement;

  let preset: DevicePresetId = "iphone-18-pro";
  let orientation: PhoneOrientation = "portrait";
  let fold = 180;
  /** Whether one wants the frame, and whether it is there: not known at first, since a window that was small took it away. */
  let framed = true;
  let active: boolean | null = null;
  /** Whether the phone is in sight, the page has nothing else to do, and the body's file was asked for. */
  let [inSight, idles, asked] = [false, false, false];
  /** This browser draws no body, or its file didn't come: the light frame stays, which is a whole phone too. */
  let flat = false;
  let part: Awaited<ReturnType<typeof loadPhone3D>> | null = null;
  let phone: Phone3D | null = null;
  let ring: ReturnType<typeof ringGrip> | null = null;
  /** Whether it is on its way to another angle. */
  let turns = (): boolean => false;
  /** What puts another frame of the page's into this one's place, until it has. */
  let change: (() => void) | null = null;

  /* ---------- what stands around it ---------- */
  const models = own ? null : $(".dp-models");
  models?.setAttribute("role", "group");
  models?.setAttribute("aria-label", STAGE.phones);
  const mark = models && phoneTabs(models, IDS, (id) => {
    preset = id;
    choose();
  });
  const choose = (): void => {
    const { width, height } = resolvePhoneGeometry(preset, { finish: "burgundy", orientation, fold });
    const edge = (resolvePhoneGeometry(preset, { finish: "burgundy" }).width - DEVICE_PRESETS[preset].width) / 2;
    // Seen from an angle it reaches a little over its height.
    const sizes = { pw: width, ph: height, edge, ...(own && { "most-w": width, "most-h": height + 28 }) };
    for (const [name, value] of Object.entries(sizes)) host.style.setProperty(`--${name}`, `${value}px`);
    show({ preset, orientation, ...(own && { fold }) });
    mark?.(preset);
  };
  const control = frameSwitch
    ? modelSwitch($(".dp-switch"), {
        label: STAGE.demo.frame,
        items: [
          { id: "on", label: STAGE.demo.on, element: model("hand") },
          { id: "off", label: STAGE.demo.off, element: model("hand sheet") },
        ],
        value: "on",
        onPick: (id) => hold({ active: id === "on" }),
      })
    : null;
  const paint = (): void => show({ finish: (root.dataset.colour ?? "burgundy") as PhoneFinishId });

  /* ---------- the body ---------- */
  const ringNode = (): HTMLElement | null => (ownGrip ? null : host.querySelector('[data-phone-sim-control="ring"]'));
  /** The ring waits, or goes: nobody can reach what isn't to be seen, and who was on it is on what is there. */
  const leaveRing = (): void => {
    const node = ringNode();
    if (node === null) return;
    if (node.contains(document.activeElement)) (host.querySelector<HTMLElement>('.dp-switch [aria-checked="true"]') ?? host.querySelector<HTMLElement>(".dp-models button"))?.focus({ preventScroll: true });
    node.inert = true;
  };
  const drop = (): void => {
    leaveRing();
    ring?.destroy();
    if (phone !== null) onPhone?.(null);
    phone?.destroy();
    ring = phone = null;
  };
  /** The Mobile view is there, or on its way: the page's own phone is another one. */
  const away = (): boolean => root.dataset.view === "mobile" || root.dataset.moving !== undefined;

  let wish = new AbortController();
  /** Brings the phone to what is wanted now. A newer wish takes over wherever this one is. */
  const follow = async (): Promise<void> => {
    wish.abort();
    if (signal.aborted) return;
    wish = new AbortController();
    const mine = wish.signal;
    const old = (): boolean => mine.aborted;
    host.toggleAttribute("data-away", away());
    if (away()) {
      await pause(GOES);
      if (!old()) drop();
      return;
    }
    const wanted = framed && room.matches;
    const beside = isBeside();
    const solid = wanted && beside && !flat && (asked || (idles && inSight));
    host.dataset.frame = framed ? "on" : "off";
    let stays = false;
    if (change !== null) {
      // Another frame takes this one's place, and the phone stays as it is held: only what is on its glass fades into the other.
      const [held, turned] = [phone?.state, turns()];
      await fade(() => {
        change?.();
        change = null;
        drop();
        if (old() || !solid || held?.weight !== "3d") return;
        attach();
        if (phone === null) return;
        standAs(phone, held);
        phone.set({ second: second() }); // which draws it at once: the fade takes the first picture
        turns = turning(phone, turned);
        // One that was on its way goes on, and now: the next frame may be wanted before this fade has ended.
        if (turned) phone.set(look());
        stays = true;
      });
      if (old()) return;
    }
    if (phone !== null && !solid) {
      if (!beside) drop();
      else {
        // First it turns to the front, then the body fades, and only then the frame goes.
        leaveRing();
        ring?.set({ disabled: true });
        phone.set({ weight: "light" });
        await untilLight(phone, mine);
        if (old()) return;
        await pause(FADES);
        if (old()) return;
      }
    }
    if (active === null) show({ active: (active = wanted) });
    else if (active !== wanted) {
      active = wanted;
      await fade(() => show({ active: wanted }));
      if (old()) return;
    }
    if (!solid) return;
    if (phone === null) {
      asked = true;
      view.disconnect();
      part = await loadPhone3D().catch(() => null);
      if (old()) return;
      flat = part === null;
      attach();
      if (phone !== null) turns = turning(phone, true);
      if (flat) onFlat?.();
    }
    phone?.set({ weight: "3d", ...(!stays && look()) });
    ring?.set({ disabled: false });
    const node = ringNode();
    if (node !== null) node.inert = false;
  };
  /** What a page with a foldable may have for its other half. */
  const second = (): HTMLElement | null => host.querySelector(".dp-second");
  const attach = (): void => {
    if (part === null) return;
    const el = frame();
    // Both go right after the frame: the ring first, so that the body comes before it, and the keys go from the phone down to its ring.
    const grip = ownGrip ? null : ringGrip(el, null, { label: STAGE.ring.label, words: STAGE.ring });
    const made = part.attachPhone3D(el, { ring: true, ...look(), second: second() });
    flat = made.state.webgl === "none";
    if (flat) {
      grip?.destroy();
      return made.destroy();
    }
    phone = made;
    ring = grip;
    ring?.set({ phone: made });
    onPhone?.(made);
  };

  const swap = (to: () => void): void => {
    const before = change;
    change = () => {
      before?.();
      to();
    };
    void follow();
  };
  const hold = (held: Omit<Shown, "finish">): void => {
    const way = (): string => [preset, orientation, fold].join();
    const before = way();
    ({ preset = preset, orientation = orientation, fold = fold } = held);
    if (way() !== before) {
      choose();
      // On its side, or folded, it is looked at from another angle.
      if (phone?.state.weight === "3d") phone.set(look());
    }
    if (held.active !== undefined && held.active !== framed) {
      framed = held.active;
      control?.set({ value: framed ? "on" : "off" });
      void follow();
    }
  };

  /* ---------- start ---------- */
  const loaded = document.readyState === "complete" ? Promise.resolve() : new Promise((done) => addEventListener("load", done, { once: true, signal }));
  let waits = false;
  // It watches until the body is really asked for: one may scroll on meanwhile, or make the window wide enough only later.
  const view = new IntersectionObserver((entries) => {
    inSight = (entries.at(-1) as IntersectionObserverEntry).isIntersecting;
    if (!inSight) return;
    if (idles) void follow();
    if (idles || waits) return;
    waits = true;
    void loaded.then(idle).then(() => {
      idles = true;
      if (inSight && !signal.aborted) void follow();
    });
  });
  const watch = new MutationObserver((changes) => {
    if (changes.some(({ attributeName }) => attributeName === "data-colour")) paint();
    if (changes.some(({ attributeName }) => attributeName !== "data-colour")) void follow();
  });
  watch.observe(root, { attributeFilter: ["data-colour", "data-view", "data-moving"] });
  room.addEventListener("change", () => void follow(), { signal });
  // Where it stands goes by the room around it, which tells of itself by its size.
  let stood = isBeside();
  const place = new ResizeObserver(() => {
    ring?.set({}); // its words keep the size of the page's own, so it has to hear how far the phone is scaled
    if (isBeside() === stood) return;
    stood = !stood;
    void follow();
  });
  for (const el of [host, host.closest(".phone-room")]) if (el !== null) place.observe(el);
  $(".dp-place").addEventListener("transitionend", (event) => event.target === event.currentTarget && ring?.set({}), { signal });
  // The other phone may be quicker than this one goes.
  addEventListener(BODY_COMES, drop, { signal });
  view.observe($(".dp-view"));
  paint();
  choose();
  host.dataset.ready = "";
  if (own) requestAnimationFrame(() => host.toggleAttribute("data-fits", !signal.aborted));
  void follow();

  return {
    hold,
    swap,
    end() {
      life.abort();
      wish.abort();
      for (const watcher of [watch, view, place]) watcher.disconnect();
      drop();
      control?.destroy();
      models?.replaceChildren();
    },
  };
}

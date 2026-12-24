// The phone beside an article: the one of the home page, with the page's own demo on its glass. The frame is in the HTML and
// belongs to the page (React's, or an element); this gives it the 3D body, the ring, the controls and the way to do without.
// The body loads once the phone is in sight and the page has nothing else to do, and is there only while it can be seen, so
// a page never has two of them.
import "@n-uf/phone-sim/element/register";
import { DEVICE_PRESETS, resolvePhoneGeometry, type PhoneFinishId } from "@n-uf/phone-sim";
import { STAGE } from "../../../lib/home.mjs";
import { BODY_COMES } from "../../../lib/marks.mjs";
import { fade } from "../../../stage/fade";
import { model, PHONE_IDS, phoneTabs, type PhoneId } from "../../../stage/models";
import { loadPhone3D, modelSwitch, ringGrip, type WeightedPhone } from "../../../stage/parts";
import { ROOM, type DemoOptions, type Shown } from "./boot";

/** Where the phone stands beside the text; the same in demo-phone.css. */
const BESIDE = "(min-width: 1100px) and (min-height: 600px)";
/** The phones whose page is a phone's in any case: a foldable's is as wide as a small desktop's. */
const IDS = PHONE_IDS.filter((id) => DEVICE_PRESETS[id].width < DEVICE_PRESETS[id].height);
/** How long this phone takes to go before the page fades, and one picture to fade into the next (ms). */
const [GOES, FADES] = [190, 220];

const root = document.documentElement;
const pause = (ms: number): Promise<void> => new Promise((next) => setTimeout(next, ms));
const idle = (): Promise<void> => new Promise((next) => ("requestIdleCallback" in window ? requestIdleCallback(() => next(), { timeout: 2000 }) : setTimeout(next, 200)));

export function createDemoPhone(host: HTMLElement, show: (shown: Shown) => void, { frameSwitch = false }: DemoOptions): () => void {
  const life = new AbortController();
  const { signal } = life;
  const $ = (selector: string): HTMLElement => host.querySelector(selector) as HTMLElement;
  const frame = $("[data-phone-sim]");
  const [room, beside] = [ROOM, BESIDE].map((query) => matchMedia(query));

  let preset: PhoneId = "iphone-18-pro";
  /** Whether one wants the frame, and whether it is there. */
  let framed = true;
  let active = true;
  let seen = false;
  /** This browser draws no body, or its file didn't come: the light frame stays, which is a whole phone too. */
  let flat = false;
  let phone: WeightedPhone | null = null;
  let ring: ReturnType<typeof ringGrip> | null = null;

  /* ---------- what stands around it ---------- */
  const models = $(".dp-models");
  models.setAttribute("role", "group");
  models.setAttribute("aria-label", STAGE.phones);
  const mark = phoneTabs(models, IDS, (id) => {
    preset = id;
    choose();
  });
  const choose = (): void => {
    const { width, height } = resolvePhoneGeometry(preset, { finish: "burgundy" });
    for (const [name, value] of [["--pw", width], ["--ph", height], ["--edge", (width - DEVICE_PRESETS[preset].width) / 2]] as const) host.style.setProperty(name, `${value}px`);
    show({ preset });
    mark(preset);
  };
  const control = frameSwitch
    ? modelSwitch($(".dp-switch"), {
        label: STAGE.demo.frame,
        items: [
          { id: "on", label: STAGE.demo.on, element: model("hand") },
          { id: "off", label: STAGE.demo.off, element: model("hand sheet") },
        ],
        value: "on",
        onPick(id) {
          framed = id === "on";
          control?.set({ value: id as "on" });
          void follow();
        },
      })
    : null;
  const paint = (): void => show({ finish: (root.dataset.colour ?? "burgundy") as PhoneFinishId });

  /* ---------- the body ---------- */
  const drop = (): void => {
    ring?.destroy();
    phone?.destroy();
    ring = phone = null;
  };
  const isLight = (of: WeightedPhone): Promise<void> =>
    new Promise((done) => {
      if (of.state.weight === "light") return done();
      const leave = of.subscribe(({ weight }) => {
        if (weight !== "light") return;
        leave();
        done();
      });
    });
  /** The Mobile view is there, or on its way: the page's own phone is another one. */
  const away = (): boolean => root.dataset.view === "mobile" || root.dataset.moving !== undefined;

  let turn = 0;
  /** Brings the phone to what is wanted now. A newer wish takes over wherever this one is. */
  const follow = async (): Promise<void> => {
    const mine = ++turn;
    const old = (): boolean => mine !== turn || signal.aborted;
    host.toggleAttribute("data-away", away());
    if (away()) {
      await pause(GOES);
      if (!old()) drop();
      return;
    }
    const wanted = framed && room.matches;
    const solid = wanted && beside.matches && seen && !flat;
    host.dataset.frame = framed ? "on" : "off";
    if (phone !== null && !solid) {
      if (!beside.matches) drop();
      else {
        // First it turns to the front, then the body fades, and only then the frame goes.
        ring?.set({ disabled: true });
        phone.set({ weight: "light" });
        await isLight(phone);
        await pause(FADES);
        if (old()) return;
      }
    }
    if (active !== wanted) {
      active = wanted;
      await fade(() => show({ active: wanted }));
      if (old()) return;
    }
    if (!solid) return;
    if (phone === null) {
      const part = await loadPhone3D().catch(() => null);
      if (old()) return;
      const made = part?.attachPhone3D(frame, { pose: "angle", ring: true }) ?? null;
      if (made === null || made.state.webgl === "none") {
        made?.destroy();
        flat = true;
        return;
      }
      phone = made;
      ring = ringGrip(frame, phone, { label: STAGE.ring.label, words: STAGE.ring });
    } else {
      phone.set({ weight: "3d", pose: "angle" });
      ring?.set({ disabled: false });
    }
  };

  /* ---------- start ---------- */
  const view = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    view.disconnect();
    const loaded = document.readyState === "complete" ? Promise.resolve() : new Promise((done) => addEventListener("load", done, { once: true }));
    void loaded.then(idle).then(() => {
      seen = true;
      if (!signal.aborted) void follow();
    });
  });
  const watch = new MutationObserver((changes) => {
    if (changes.some(({ attributeName }) => attributeName === "data-colour")) paint();
    if (changes.some(({ attributeName }) => attributeName !== "data-colour")) void follow();
  });
  watch.observe(root, { attributeFilter: ["data-colour", "data-view", "data-moving"] });
  for (const query of [room, beside]) query.addEventListener("change", () => void follow(), { signal });
  // The other phone may be quicker than this one goes.
  addEventListener(BODY_COMES, drop, { signal });
  view.observe(frame);
  paint();
  choose();
  host.dataset.ready = "";
  void follow();

  return () => {
    life.abort();
    watch.disconnect();
    view.disconnect();
    drop();
    control?.destroy();
    models.replaceChildren();
  };
}

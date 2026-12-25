// The foldable page: a site in the phone, held in one of the four ways of ./ways.mjs or folded by hand. The phone is the site's
// own (../phone); on its glass the page lies where Safari has it, by the stylesheet, which `data-box` tells the shape.
import type { PhoneOrientation } from "@n-uf/phone-sim";
import type { Phone3D } from "@n-uf/phone-sim/3d";
import { STAGE } from "../../../lib/home.mjs";
import type { Control } from "../../../stage/parts";
import { startDemo } from "../phone/boot";
import { addressOf, EXAMPLE, EXAMPLE_PATH } from "./address.mjs";
import { boxAt, restAt, wayAt, WAYS, type WayId } from "./ways.mjs";

/** What our example says of itself (src/pages/examples/seven-walks.astro). */
interface Walks {
  /** The walk that is picked now. */
  readonly now: number;
  onpick: ((i: number) => void) | null;
  pick(i: number): void;
}
const walksOf = (frame: HTMLIFrameElement): Walks | undefined => (frame.contentWindow as (Window & { walks?: Walks }) | null)?.walks;

/** A site of somebody else's may run and be used, but it can't take the visitor away: no `allow-top-navigation`. */
const SANDBOX = "allow-scripts allow-same-origin allow-forms allow-popups";

export function startFoldable(host: HTMLElement, ask: HTMLFormElement, ruler: HTMLFormElement): void {
  const $ = <E extends HTMLElement = HTMLElement>(selector: string): E => host.querySelector(selector) as E;
  const frame = $("[data-phone-sim]");
  const ways = [...ruler.querySelectorAll<HTMLInputElement>('[name="way"]')];

  let phone: Phone3D | null = null;
  let arc: Control | null = null;
  let way: (typeof WAYS)[number] = WAYS[3];
  let fold = 180;
  /** Folded by hand it is looked at as before, until it is let go. */
  let byHand = false;

  /** Which width is chosen, and its row in the table of the text. */
  const mark = (): void => {
    for (const one of ways) one.checked = one.value === way.id;
    ruler.style.setProperty("--now", String(way.width));
    for (const row of document.querySelectorAll<HTMLTableRowElement>("article tr")) row.toggleAttribute("data-now", row.cells[0]?.textContent === way.label);
  };
  const demo = startDemo(host, (shown) => {
    for (const [name, value] of Object.entries(shown)) frame.setAttribute(name, String(value));
  }, {
    own: true,
    ownGrip: true,
    look: () => ({ ring: false, ...(!byHand && { pose: way.pose }) }),
    onPhone(next) {
      phone = next;
      arc?.set({ phone });
    },
  });
  const hold = (next: (typeof WAYS)[number], angle: number): void => {
    way = next;
    fold = angle;
    mark();
    demo.hold({ preset: "iphone-duo", orientation: way.orientation as PhoneOrientation, fold });
    // The arc folds the frame by itself, of which the demo's phone doesn't know: it may take this for no change at all.
    if (Number(frame.getAttribute("fold")) !== fold) frame.setAttribute("fold", String(fold));
  };

  /* ---------- the glass ---------- */
  const lay = (): void => void (host.dataset.box = boxAt(Number(frame.getAttribute("fold") ?? 180), frame.getAttribute("orientation") ?? "portrait"));
  // The 3D body gives the page its new shape a moment later, while nobody sees it; the light frame at once.
  frame.addEventListener("phone-sim-shape", lay);
  frame.addEventListener("phone-sim-change", () => frame.dataset.phoneSimWeight === "3d" || lay());

  /* ---------- how it is held ---------- */
  const wayOf = (id: string): (typeof WAYS)[number] => WAYS.find((one) => one.id === (id as WayId)) ?? WAYS[3];
  // A click, which the arrow keys make too: the one that is chosen flattens a phone that is half open.
  for (const one of ways) one.addEventListener("click", () => hold(wayOf(one.value), wayOf(one.value).fold));
  ruler.addEventListener("submit", (event) => event.preventDefault());
  void import("../../../stage/parts").then(({ foldArc }) => {
    arc = foldArc($('[data-phone-sim-control="fold"]'), frame, null, {
      label: STAGE.fold,
      onFold(degrees, done) {
        const near = wayAt(degrees, way.orientation);
        if (!done) {
          if (near === way) return;
          // The other display, which has another size, while it is still in the hand.
          byHand = true;
          const rested = fold;
          hold(near, degrees);
          fold = rested;
          byHand = false;
          return;
        }
        const to = restAt(degrees, fold);
        hold(wayAt(to, way.orientation), to);
        phone?.set({ pose: way.pose });
      },
    });
    arc.set({ phone });
  }).catch(() => {
    // Without it the four widths still hold the phone in every way but half open.
  });

  /* ---------- our example ---------- */
  const [ours, twin] = [$<HTMLIFrameElement>("[data-ours]"), $<HTMLIFrameElement>("[data-twin]")];
  /** Half open it is on both halves: what is picked on the one that can be used is picked on the other. */
  const pair = (): void => {
    const [one, other] = [walksOf(ours), walksOf(twin)];
    if (one === undefined) return;
    // The second one can wait until the first is there.
    if (twin.getAttribute("src") === null) twin.src = EXAMPLE_PATH;
    if (other === undefined) return;
    other.pick(one.now);
    one.onpick = (i) => other.pick(i);
  };
  for (const one of [ours, twin]) one.addEventListener("load", pair);
  pair(); // it may have been quicker than this script

  /* ---------- another site ---------- */
  /**
   * Each has a frame of its own, made for it and gone with it. So it is never there without its sandbox: a frame of the page
   * itself may come back from the browser's history with another site in it, before any script has run.
   */
  let theirs: HTMLIFrameElement | null = null;
  const show = (url: string | null, name: string): void => {
    theirs?.remove();
    theirs = null;
    host.toggleAttribute("data-foreign", url !== null);
    for (const where of host.querySelectorAll("[data-where]")) where.textContent = name;
    if (url !== null) {
      const next = document.createElement("iframe");
      next.setAttribute("sandbox", SANDBOX);
      next.title = `${name} in the phone`;
      next.dataset.theirs = "";
      next.src = url;
      // One that leads back to this site: it doesn't stand in itself.
      next.addEventListener("load", () => {
        try {
          if (next.contentWindow?.location.origin === location.origin && theirs === next) show(null, EXAMPLE);
        } catch {
          // It is another site, as it should be.
        }
      });
      ours.after((theirs = next));
    }
    phone?.set({}); // the time on the other half takes its new ink
  };

  const wrong = ask.querySelector("[data-wrong]") as HTMLElement;
  const field = ask.elements.namedItem("address") as HTMLInputElement;
  const mistaken = (error: string | undefined): void => {
    // Emptied in between, so that the same words are read out again.
    wrong.textContent = error ?? "";
    ask.toggleAttribute("data-mistaken", error !== undefined);
    field.setAttribute("aria-invalid", String(error !== undefined));
  };
  field.addEventListener("input", () => mistaken(undefined));
  ask.addEventListener("submit", (event) => {
    event.preventDefault();
    const asked = addressOf(field.value, ["phone-sim.n-uf.com", location.hostname]);
    mistaken(asked.error);
    if (asked.error === undefined) show(asked.url, asked.host);
  });

  // The browser may have kept another way.
  const kept = wayOf(String(new FormData(ruler).get("way")));
  hold(kept, kept.fold);
  lay();
}

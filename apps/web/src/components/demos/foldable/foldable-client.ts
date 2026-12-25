// The foldable page: a site in the phone, held in one of the four ways of ./ways.mjs or folded by hand. The phone is the site's
// own (../phone); on its glass the page lies where Safari has it, by the stylesheet, which `data-box` tells the shape.
import type { PhoneOrientation } from "@n-uf/phone-sim";
import type { Phone3D } from "@n-uf/phone-sim/3d";
import { STAGE } from "../../../lib/home.mjs";
import type { Control } from "../../../stage/parts";
import { startDemo } from "../phone/boot";
import { addressOf, EXAMPLE_PATH } from "./address.mjs";
import { boxAt, restAt, wayAt, WAYS, type WayId } from "./ways.mjs";

/** What our example says of itself (src/pages/examples/seven-walks.astro). */
interface Walks {
  onpick: ((i: number) => void) | null;
  pick(i: number): void;
}
const walksOf = (frame: HTMLIFrameElement): Walks | undefined => (frame.contentWindow as (Window & { walks?: Walks }) | null)?.walks;

/** A site of somebody else's may run and be used, but it can't take the visitor away: no `allow-top-navigation`. */
const SANDBOX = "allow-scripts allow-same-origin allow-forms allow-popups";

export function startFoldable(host: HTMLElement, ask: HTMLFormElement, ruler: HTMLFormElement): void {
  const $ = <E extends HTMLElement = HTMLElement>(selector: string): E => host.querySelector(selector) as E;
  const frame = $("[data-phone-sim]");
  const [site, twin] = [$<HTMLIFrameElement>("[data-site]"), $<HTMLIFrameElement>("[data-twin]")];
  const ways = [...ruler.querySelectorAll<HTMLInputElement>('[name="way"]')];

  let phone: Phone3D | null = null;
  let arc: Control | null = null;
  let way: (typeof WAYS)[number] = WAYS[3];
  let fold = 180;

  /** Which width is chosen, and its row in the table of the text. */
  const mark = (): void => {
    for (const one of ways) one.checked = one.value === way.id;
    ruler.style.setProperty("--now", String(way.width));
    for (const row of document.querySelectorAll<HTMLElement>("article tr")) row.toggleAttribute("data-now", row.cells[0]?.textContent === way.label);
  };
  const demo = startDemo(host, (shown) => {
    for (const [name, value] of Object.entries(shown)) frame.setAttribute(name, String(value));
  }, {
    own: true,
    ownGrip: true,
    look: () => ({ pose: way.pose, ring: false }),
    onPhone(next) {
      phone = next;
      arc?.set({ phone });
    },
  });
  const hold = (id: WayId, angle: number): void => {
    way = WAYS.find((one) => one.id === id) ?? way;
    fold = angle;
    mark();
    demo.hold({ preset: "iphone-duo", orientation: way.orientation as PhoneOrientation, fold });
  };

  /* ---------- the glass ---------- */
  const lay = (): void => void (host.dataset.box = boxAt(Number(frame.getAttribute("fold") ?? 180), frame.getAttribute("orientation") ?? "portrait"));
  // The 3D body gives the page its new shape a moment later, while nobody sees it; the light frame at once.
  frame.addEventListener("phone-sim-shape", lay);
  frame.addEventListener("phone-sim-change", () => frame.dataset.phoneSimWeight === "3d" || lay());

  /* ---------- how it is held ---------- */
  ruler.addEventListener("change", () => {
    const id = new FormData(ruler).get("way") as WayId;
    hold(id, WAYS.find((one) => one.id === id)?.fold ?? 180);
  });
  ruler.addEventListener("submit", (event) => event.preventDefault());
  void import("../../../stage/parts").then(({ foldArc }) => {
    arc = foldArc($('[data-phone-sim-control="fold"]'), frame, null, {
      label: STAGE.fold,
      onFold(degrees, done) {
        const near = wayAt(degrees, way.orientation);
        if (near !== way) {
          way = near;
          mark();
        }
        if (!done) return;
        const to = restAt(degrees, fold);
        hold(wayAt(to, way.orientation).id, to);
        phone?.set({ pose: way.pose });
      },
    });
    arc.set({ phone });
  });

  /* ---------- what is on the glass ---------- */
  /** Half open our example is on both halves: what is picked on one is picked on the other. */
  const pair = (): void => {
    const [one, other] = [walksOf(site), walksOf(twin)];
    if (one === undefined || other === undefined) return;
    one.onpick = (i) => other.pick(i);
    other.onpick = (i) => one.pick(i);
  };
  const come = (): void => {
    if (host.dataset.foreign !== undefined || walksOf(site) === undefined) return;
    // The second one can wait until the first is there.
    if (twin.getAttribute("src") === null) twin.src = EXAMPLE_PATH;
    pair();
  };
  site.addEventListener("load", come);
  twin.addEventListener("load", pair);
  come(); // it may have been quicker than this script

  const wrong = ask.querySelector("[data-wrong]") as HTMLElement;
  const field = ask.elements.namedItem("address") as HTMLInputElement;
  const mistaken = (error: string | undefined): void => {
    if (error !== undefined) wrong.textContent = error;
    ask.toggleAttribute("data-mistaken", error !== undefined);
    field.setAttribute("aria-invalid", String(error !== undefined));
  };
  field.addEventListener("input", () => mistaken(undefined));
  ask.addEventListener("submit", (event) => {
    event.preventDefault();
    const asked = addressOf(field.value, ["phone-sim.n-uf.com", location.hostname]);
    mistaken(asked.error);
    if (asked.error !== undefined) return;
    const foreign = asked.url !== null;
    host.toggleAttribute("data-foreign", foreign);
    site.toggleAttribute("sandbox", foreign);
    if (foreign) site.setAttribute("sandbox", SANDBOX);
    site.title = foreign ? `${asked.host} in the phone` : "Our example in the phone";
    // Not by `src`: then the browser's Back would first go through the sites that were shown here.
    site.contentWindow?.location.replace(asked.url ?? new URL(EXAMPLE_PATH, location.href).href);
    for (const where of host.querySelectorAll("[data-where]")) where.textContent = asked.host;
    phone?.set({}); // the time on the other half takes its new ink
  });

  // After a reload the browser may still have another site in the frame, and another way chosen.
  if (site.contentDocument === null) site.src = EXAMPLE_PATH;
  const kept = new FormData(ruler).get("way") as WayId;
  hold(kept, WAYS.find(({ id }) => id === kept)?.fold ?? 180);
  lay();
}

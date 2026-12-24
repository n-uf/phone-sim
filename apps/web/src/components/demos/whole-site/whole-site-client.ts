// The page in the phone, and the bridge to it. There is none on a small screen, so nothing is joined there.
import { connectPage, type PageBridge } from "@n-uf/phone-sim/bridge";
import { attachFinger } from "@n-uf/phone-sim/touch";
import { ROOM, startDemo } from "../phone/boot";
import { htmlSnippet, PLACES } from "./logic.mjs";

export function startWholeSite(host: HTMLElement, form: HTMLFormElement): void {
  const frame = host.querySelector("[data-phone-sim]") as HTMLElement;
  const iframe = host.querySelector("iframe") as HTMLIFrameElement;
  const lost = host.querySelector("[data-lost]") as HTMLElement;
  const [html, heard] = ["[data-html]", "[data-heard]"].map((of) => form.querySelector(of) as HTMLElement);
  const chosen = (name: string): string => String(new FormData(form).get(name));
  let bridge: PageBridge | null = null;

  const say = (words: string): void => void (heard.textContent = words);
  const write = (): void => {
    const root = bridge?.page?.document.documentElement;
    if (root !== undefined) html.textContent = htmlSnippet(root);
  };
  /** The status bar's ink goes by the page's ground, which changes with the theme. */
  const ground = (): void => {
    const page = bridge?.page;
    if (!page) return;
    const { backgroundColor, colorScheme } = page.getComputedStyle(page.document.documentElement);
    iframe.style.setProperty("--ground", backgroundColor);
    frame.setAttribute("surface", colorScheme.includes("light") ? "light" : "dark");
  };
  const demo = startDemo(host, (shown) => {
    for (const [name, value] of Object.entries(shown)) frame.setAttribute(name, String(value));
    // The site's colour, picked on another page or in the Mobile view.
    if (shown.finish !== undefined) bridge?.page?.sitePage?.finish(shown.finish);
  }, { own: true });

  const join = (): PageBridge =>
    connectPage(iframe, frame, {
      onPage(page) {
        const finger = attachFinger(page);
        if (page.sitePage !== undefined) page.sitePage.told = { theme: ground };
        lost.hidden = true;
        iframe.dataset.here = "";
        say(`onPage   ${page.location.pathname}`);
        // The bridge may say so before it is here.
        setTimeout(() => {
          ground();
          write();
        }, 0);
        return () => {
          finger.destroy();
          delete iframe.dataset.here;
        };
      },
      onLost() {
        delete iframe.dataset.here;
        frame.setAttribute("surface", "dark");
        lost.hidden = false;
        html.textContent = "bridge.page is null: there is no page to tell anything";
        say("onLost");
      },
      onLeave(url) {
        say(`onLeave  ${url}`);
        open(url, "_blank", "noopener");
      },
      onEscape: () => say("onEscape"),
    });
  const room = matchMedia(ROOM);
  const begin = (): void => {
    if (room.matches && document.documentElement.dataset.framed === undefined) bridge ??= join();
  };
  room.addEventListener("change", begin);
  begin();
  for (const type of ["phone-sim-change", "phone-sim-shape"]) frame.addEventListener(type, () => setTimeout(write, 60));
  new MutationObserver(() => setTimeout(ground, 60)).observe(document.documentElement, { attributeFilter: ["data-theme"] });

  const go = (id: string): void => void (iframe.src = PLACES.find((place) => place.id === id)?.address ?? PLACES[0].address);
  form.addEventListener("change", ({ target }) => {
    if ((target as HTMLInputElement).name === "place") go(chosen("place"));
    else demo.hold({ orientation: chosen("orientation") as "portrait" | "landscape" });
  });
  form.addEventListener("submit", (event) => event.preventDefault());
  lost.querySelector("button")?.addEventListener("click", () => {
    (form.querySelector('[value="docs"]') as HTMLInputElement).checked = true;
    go("docs");
  });
}

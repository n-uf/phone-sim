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
  const places = [...form.querySelectorAll<HTMLInputElement>('[name="place"]')];
  let bridge: PageBridge | null = null;

  const say = (words: string): void => {
    // What comes while the page loads was asked for by nobody, so it isn't read out. A moment later the place is one that is:
    // it has to be known as such before the next word comes.
    if (heard.textContent === "") setTimeout(() => (heard.ariaLive = "polite"), 0);
    heard.textContent = words;
  };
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
        const { pathname } = page.location;
        // One goes on by the links in it too: none of the choices is the page then, and each can be picked again.
        for (const place of places) place.checked = PLACES.find(({ id }) => id === place.value)?.address === pathname;
        say(`onPage   ${pathname}`);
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
        // The browser's Back leads here too: then no page is chosen, and each can be picked.
        for (const place of places) if (place.value !== "lost") place.checked = false;
        html.textContent = "bridge.page is null: there is no page to tell anything";
        say("onLost");
      },
      onEscape: () => say("onEscape"),
    });
  const room = matchMedia(ROOM);
  let near = false;
  const begin = (): void => {
    if (near && room.matches && document.documentElement.dataset.framed === undefined) bridge ??= join();
  };
  // The browser loads the page only when the phone comes near, and the bridge would call one that waits so long lost.
  const view = new IntersectionObserver((entries) => {
    near = (entries.at(-1) as IntersectionObserverEntry).isIntersecting;
    begin();
    if (bridge !== null) view.disconnect();
  }, { rootMargin: "100px" });
  view.observe(host.querySelector(".dp-view") as HTMLElement);
  room.addEventListener("change", begin);
  for (const type of ["phone-sim-change", "phone-sim-shape"]) frame.addEventListener(type, () => setTimeout(write, 60));
  new MutationObserver(() => setTimeout(ground, 60)).observe(document.documentElement, { attributeFilter: ["data-theme"] });

  const go = (id: string): void => void (iframe.src = PLACES.find((place) => place.id === id)?.address ?? PLACES[0].address);
  const hold = (): void => demo.hold({ orientation: chosen("orientation") as "portrait" | "landscape" });
  form.addEventListener("change", ({ target }) => ((target as HTMLInputElement).name === "place" ? go(chosen("place")) : hold()));
  form.addEventListener("submit", (event) => event.preventDefault());
  lost.querySelector("button")?.addEventListener("click", () => {
    (form.querySelector('[value="docs"]') as HTMLInputElement).checked = true;
    go("docs");
  });
  // The browser may have kept other choices.
  if (chosen("place") !== PLACES[0].id) go(chosen("place"));
  hold();
}

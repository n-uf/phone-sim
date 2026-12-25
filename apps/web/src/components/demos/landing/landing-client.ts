// The page about the landing page: the template stands in it whole, in a window as on a desktop, or in the site's own phone
// (../phone). The window doesn't scroll by itself, so nobody who scrolls this page gets caught in it: the line under it goes to
// the template's parts.
import { attachFinger, type Finger } from "@n-uf/phone-sim/touch";
import { connectPage } from "@n-uf/phone-sim/bridge";
import { startDemo } from "../phone/boot";
import { WIDE } from "./parts.mjs";

type Page = Window & typeof globalThis;

export function startLanding(host: HTMLElement, under: HTMLElement): void {
  const $ = <E extends HTMLElement = HTMLElement>(selector: string): E => host.querySelector(selector) as E;
  const [desk, hand, frame] = [$<HTMLIFrameElement>("[data-desk]"), $<HTMLIFrameElement>("[data-hand]"), $("[data-phone-sim]")];
  const line = under.querySelector("[data-parts]") as HTMLFormElement;
  const parts = [...line.querySelectorAll<HTMLInputElement>('[name="part"]')];
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  const inHand = (): boolean => host.dataset.view === "hand";
  const shown = (): Page | null => (inHand() ? hand : desk).contentWindow as Page | null;
  /** The template's parts, once it is there. */
  const partsOf = (page: Page | null): HTMLElement[] => {
    const document = page?.document;
    const end = document?.querySelector("footer");
    return document && end ? [...document.querySelectorAll<HTMLElement>("[data-app]"), end] : [];
  };

  let at = 0;
  /** Until when a scroll is the line's own, and says nothing new. */
  let goes = 0;
  const mark = (i: number): void => {
    at = i;
    for (const [n, one] of parts.entries()) one.checked = n === i;
    line.style.setProperty("--at", String(i));
  };
  const go = (i: number, behavior: ScrollBehavior = calm.matches ? "instant" : "smooth"): void => {
    mark(i);
    goes = performance.now() + (behavior === "smooth" ? 1100 : 100);
    const page = shown();
    const part = partsOf(page)[i];
    if (page === null || part === undefined) return;
    page.document.querySelector<HTMLElement>("[data-app-open] .close")?.click(); // the app lies over the parts
    // Not `scrollIntoView`: that would scroll this page too. A short part lies in the middle, where the template looks for it.
    const { top, height } = part.getBoundingClientRect();
    const room = i > 0 && i < parts.length - 1 ? Math.max(0, (page.innerHeight - height) / 2) : 0;
    page.scrollTo({ top: i === 0 ? 0 : page.scrollY + top - room, behavior });
  };
  line.addEventListener("submit", (event) => event.preventDefault());
  for (const [i, one] of parts.entries()) one.addEventListener("change", () => go(i));

  /** The line goes along when the template is scrolled in the phone, or by a link in it. */
  const follow = (page: Page): void => {
    page.addEventListener("scroll", () => {
      if (page !== shown() || performance.now() < goes) return;
      const i = partsOf(page).findLastIndex((part) => part.getBoundingClientRect().top < page.innerHeight / 2);
      if (i >= 0 && i !== at) mark(i);
    }, { passive: true });
  };
  let settled: Document | null = null;
  const settle = (): void => {
    const page = desk.contentWindow as Page | null;
    if (page === null || page.document === settled || partsOf(page).length === 0) return;
    settled = page.document;
    settled.documentElement.style.overflow = "hidden";
    follow(page);
    if (at > 0 && !inHand()) go(at, "instant");
  };
  desk.addEventListener("load", settle);
  settle(); // it may have been quicker than this script

  /* ---------- in the phone ---------- */
  let demo: ReturnType<typeof startDemo> | null = null;
  const take = (): void => {
    demo = startDemo(host, (now) => {
      for (const [name, value] of Object.entries(now)) frame.setAttribute(name, String(value));
    }, { own: true, ownGrip: true, look: () => ({ ring: false, pose: { yaw: -14, pitch: 5 } }) });
    connectPage(hand, frame, {
      onPage(page) {
        const finger: Finger = attachFinger(page as Page);
        follow(page as Page);
        go(at, "instant");
        return () => finger.destroy();
      },
    });
    hand.src = desk.src;
  };
  const views = [...under.querySelectorAll<HTMLInputElement>('[name="seen-on"]')];
  const see = (view: string): void => {
    for (const one of views) one.checked = one.value === view;
    host.dataset.view = view;
    if (view === "hand" && demo === null) take();
    else go(at, "instant");
  };
  for (const one of views) one.addEventListener("change", () => see(one.value));
  // A window that gets too small for the choice shows the template by itself again.
  const wide = matchMedia(WIDE);
  wide.addEventListener("change", () => {
    if (!wide.matches && inHand()) see("desk");
  });

  /* ---------- the command beside the heading ---------- */
  const copy = document.querySelector<HTMLButtonElement>("[data-copy-template]");
  let back: ReturnType<typeof setTimeout> | undefined;
  copy?.addEventListener("click", async () => {
    const text = copy.parentElement?.querySelector("code")?.textContent ?? "";
    // There is no clipboard on a page without https.
    const done = (await navigator.clipboard?.writeText(text).then(() => true, () => false)) ?? false;
    if (!done) return;
    copy.dataset.copied = "";
    copy.setAttribute("aria-label", "Copied");
    clearTimeout(back);
    back = setTimeout(() => {
      delete copy.dataset.copied;
      copy.removeAttribute("aria-label");
    }, 1600);
  });
}

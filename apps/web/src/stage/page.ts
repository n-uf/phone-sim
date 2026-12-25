// One page of the site as the other side sees it: the page around the phone and the one inside it are the same site, and
// this is what each tells and asks the other (`window.sitePage`). It also knows where in the page one is reading, in words
// that hold at every width: a part of the page, and how far one is on the way to the next.
import { KEYS, POCKET, WIDE } from "../lib/marks.mjs";

const root = document.documentElement;
/** In the phone: the site alone, without the stage. */
export const framed = root.dataset.framed !== undefined;
export const isHome = root.dataset.page === "home";
export const wide = matchMedia(WIDE);
export const pocket = matchMedia(POCKET);
export const still = matchMedia("(prefers-reduced-motion: reduce)");
/** Whether this page has a stage: beside its words, or, on the home page of a real phone, above them. */
export const staged = (): boolean => !framed && (wide.matches || (isHome && pocket.matches));
/** One column of words and nothing else: a low window, the narrow reading pages, or the phone on the stage. */
const alone = (): boolean => !staged();

export interface Spot {
  /** The part's name: `data-spot` on the home page, a heading's id on the others; `""` is the top. */
  readonly id: string;
  /** From 0, at its start, to 1, where the next one starts. */
  readonly part: number;
}

/** What the phone's page tells the page around it. */
export interface Told {
  finish(id: string): void;
  count(n: number): void;
  theme(): void;
  /** The mark on the back, and a wish to see it. */
  mark(text: string): void;
  over(): void;
  option(attribute: string, on: boolean): void;
}

export interface SitePage {
  readonly home: boolean;
  readonly dark: () => boolean;
  /** The other side's ears; empty while there is none. */
  told: Partial<Told>;
  spot(): Spot;
  exact(): Spot;
  lookAt(spot: Spot, glide?: boolean): void;
  finish(id: string): void;
  /** Only on the home page. */
  count?(n: number): void;
  counted?(): number;
  /** Shows the page to play with, or the whole page. */
  play?(on: boolean): void;
  /** Where the words of a part will stand once the whole page is shown, found without showing it. */
  wordsAt?(id: string): { readonly left: number; readonly right: number; readonly top: number } | null;
}

declare global {
  interface Window {
    sitePage?: SitePage;
  }
}

const head = (): number => document.querySelector<HTMLElement>(".site-head")?.offsetHeight ?? 0;
const parts = (): HTMLElement[] =>
  [...document.querySelectorAll<HTMLElement>(isHome ? "[data-spot]" : "main h1, main .prose :is(h2, h3)[id]")].filter((el) => el.getClientRects().length > 0);
const nameOf = (el: HTMLElement): string => (isHome ? (el.dataset.spot ?? "") : el.tagName === "H1" ? "" : el.id);

/** The part one is at. On the home page always a whole one: the words of a part fly together. */
export function spot(): Spot {
  const all = parts();
  if (!isHome || all.length === 0) return exact();
  // The one nearest to the eye: the window's middle beside the phone, a little under the header in one column.
  const eye = alone() ? 110 : innerHeight / 2;
  const far = (el: HTMLElement): number => {
    const { top, bottom } = el.getBoundingClientRect();
    return Math.abs((alone() ? top : (top + bottom) / 2) - eye);
  };
  return { id: nameOf(all.reduce((best, el) => (far(el) < far(best) ? el : best))), part: 0 };
}

/** The very line one is at, under the header: for the same page in another width, or loaded again. */
export function exact(): Spot {
  const all = parts();
  if (all.length === 0) return { id: "", part: 0 };
  if (scrollY < 2) return { id: nameOf(all[0]), part: 0 };
  const line = head() + 24;
  const tops = [...all.map((el) => el.getBoundingClientRect().top), root.getBoundingClientRect().bottom];
  const at = Math.max(0, tops.findLastIndex((top, i) => i < all.length && top <= line + 1)); // scrolling lands on whole px
  const part = (line - tops[at]) / Math.max(1, tops[at + 1] - tops[at]);
  return { id: nameOf(all[at]), part: Math.min(1, Math.max(0, part)) };
}

export function lookAt({ id, part }: Spot, glide = false): void {
  const all = parts();
  const at = Math.max(0, all.findIndex((el) => nameOf(el) === id));
  const el = all[at];
  let top = 0;
  if (el !== undefined && (at > 0 || part > 0)) {
    const box = el.getBoundingClientRect();
    const next = all[at + 1]?.getBoundingClientRect().top ?? root.getBoundingClientRect().bottom;
    if (!isHome || (alone() && part > 0)) top = box.top + (next - box.top) * part - head() - 24;
    else if (alone()) top = box.top - head() - 4;
    else top = box.top + Math.min(0, box.height - innerHeight) / 2;
    top += scrollY;
  }
  scrollTo({ top, behavior: glide && !still.matches ? "smooth" : "instant" });
}

/** The site in the colour of a finish, in every page of this tab from now on. */
export function setFinish(id: string): void {
  if (root.dataset.colour === id) return;
  // The transition is only there while it is wanted: a new page is in its colour at once.
  root.dataset.painting = "";
  root.dataset.colour = id;
  setTimeout(() => delete root.dataset.painting, 700);
  try {
    sessionStorage.setItem(KEYS.colour, id);
  } catch {
    // storage is off: the colour lasts until the page is left
  }
}

export const isDark = (): boolean => (root.dataset.theme === undefined ? matchMedia("(prefers-color-scheme: dark)").matches : root.dataset.theme === "dark");

window.sitePage ??= { home: isHome, dark: isDark, told: {}, spot, exact, lookAt, finish: setFinish };
export const here: SitePage = window.sitePage;

/*
 * When the phone is turned, folded or changed, its page gets another shape, and one stays at the line one was reading. Only
 * the reader's own hand, or the page around, takes one to another line: until then every change of layout is followed, also
 * one that comes late, as an example on the page that takes its new size slowly.
 */
if (framed) {
  /** The page's width, and the header, whose height follows the insets a moment later. */
  const shape = (): string => `${innerWidth} ${head()}`;
  let line = exact();
  let read = shape();
  let hand = true;
  const again = (): void => {
    if (!hand && root.dataset.play === undefined) lookAt(line);
  };
  const hold = (): void => {
    hand = false;
    read = shape();
    again();
  };
  here.lookAt = (to, glide) => {
    line = to;
    hand = false;
    read = shape();
    lookAt(to, glide);
  };
  for (const sign of ["pointerdown", "wheel", "keydown", "touchstart", "focusin"]) addEventListener(sign, () => (hand = true), { capture: true, passive: true });
  addEventListener("scroll", () => {
    if (hand && shape() === read) line = exact();
  }, { passive: true });
  addEventListener("resize", hold);
  const sizes = new ResizeObserver(() => (shape() === read ? again() : hold()));
  for (const el of [document.body, document.querySelector(".site-head")]) if (el !== null) sizes.observe(el);
}

import type { SwipeAxis } from "../core/types.js";
import { methodOf } from "./exclusions.js";

/** Per-document reference counts behind the `<html>` markers, so instances never clear each other's marks. */
interface Counts {
  swiping: number;
  overscrollX: number;
  overscrollY: number;
}

const documents = new WeakMap<Document, Counts>();
const surfaces = new WeakMap<Element, number>();

const countsOf = (doc: Document): Counts => {
  let counts = documents.get(doc);
  if (counts === undefined) {
    counts = { swiping: 0, overscrollX: 0, overscrollY: 0 };
    documents.set(doc, counts);
  }
  return counts;
};

function apply(doc: Document, counts: Counts): void {
  const root = doc.documentElement;
  if (root == null) return;
  if (counts.swiping > 0) root.setAttribute("data-phone-sim-swiping", "");
  else root.removeAttribute("data-phone-sim-swiping");
  const x = counts.overscrollX > 0;
  const y = counts.overscrollY > 0;
  const value = x && y ? "both" : x ? "x" : y ? "y" : null;
  if (value === null) root.removeAttribute("data-phone-sim-overscroll");
  else if (root.getAttribute("data-phone-sim-overscroll") !== value) root.setAttribute("data-phone-sim-overscroll", value);
}

/** A release function that runs once. */
const once = (run: () => void): (() => void) => {
  let done = false;
  return () => {
    if (done) return;
    done = true;
    run();
  };
};

/**
 * Marks `doc`'s `<html>` with `data-phone-sim-swiping` until the returned function is called. Reference-counted. Empty
 * while a swipe goes on; the reason it was given up for, from then until the button is up.
 */
export function holdSwiping(doc: Document): () => void {
  const counts = countsOf(doc);
  counts.swiping += 1;
  apply(doc, counts);
  return once(() => {
    counts.swiping -= 1;
    apply(doc, counts);
  });
}

/** Marks `surface` with `data-phone-sim-swipe` (its `cursor: grab`) until the returned function is called. Reference-counted. */
export function markSwipeSurface(surface: Element): () => void {
  surfaces.set(surface, (surfaces.get(surface) ?? 0) + 1);
  methodOf(surface, "setAttribute").call(surface, "data-phone-sim-swipe", "");
  return once(() => {
    const left = (surfaces.get(surface) ?? 1) - 1;
    surfaces.set(surface, left);
    if (left <= 0) methodOf(surface, "removeAttribute").call(surface, "data-phone-sim-swipe");
  });
}

/**
 * Stops the browser's overscroll along `axis` (default `"x"`: a trackpad's sideways swipe going back a page) by
 * setting `data-phone-sim-overscroll` on `doc`'s `<html>` (`styles.css` turns it into `overscroll-behavior`), until
 * the returned function is called. Reference-counted per document: the mark stays while any lock on that axis does.
 * Without a document (on a server) it does nothing.
 */
export function lockOverscroll(axis: SwipeAxis | "both" = "x", doc?: Document): () => void {
  const target: Document | undefined = doc ?? (globalThis as { document?: Document }).document;
  if (target == null) return () => {};
  const counts = countsOf(target);
  const x = axis === "x" || axis === "both";
  const y = axis === "y" || axis === "both";
  if (x) counts.overscrollX += 1;
  if (y) counts.overscrollY += 1;
  apply(target, counts);
  return once(() => {
    if (x) counts.overscrollX -= 1;
    if (y) counts.overscrollY -= 1;
    apply(target, counts);
  });
}

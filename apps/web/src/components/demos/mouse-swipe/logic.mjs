// Pure helpers of the mouse swipe demo (no DOM writes); tested by apps/web/scripts/demo-mouse-swipe.test.mjs.
import { DEFAULT_SWIPE_THRESHOLDS } from "@n-uf/phone-sim";

export const PAGE_TITLES = Object.freeze(["Today", "Compose", "Snippets"]);
export const PAGE_COUNT = PAGE_TITLES.length;

/** A mouse swipe shorter than this goes back: the frame's own rule, read from the library. */
export const MIN_COMMIT_PX = DEFAULT_SWIPE_THRESHOLDS.minCommitPx;

/**
 * The share of the page a swipe must cover to commit, where the main pointer is a mouse. The frame already cancels
 * drags under {@link MIN_COMMIT_PX}, so on a phone-wide page this makes every longer mouse swipe commit.
 */
export const MOUSE_COMMIT_FRACTION = 0.05;

/**
 * The pager's config. With a touch screen as the main pointer, fingers keep the paged swipe's own defaults.
 * @param {boolean} finePointer
 * @returns {{ commitFraction?: number }}
 */
export const pagerConfig = (finePointer) => (finePointer ? { commitFraction: MOUSE_COMMIT_FRACTION } : {});

/** @param {number} page zero-based */
export const clampPage = (page) => Math.min(PAGE_COUNT - 1, Math.max(0, Math.trunc(page) || 0));

/** @param {number} page zero-based */
export const pageLabel = (page) => `Page ${clampPage(page) + 1} of ${PAGE_COUNT}`;

/** Before the first press. */
export const FIRST = "Nothing yet. Drag the screen sideways.";
export const SWIPING = "A swipe…";

/** @typedef {"field" | "keep" | "scroller" | "code" | "button" | "plain"} PressKind */

/**
 * What a press went down on, as far as the line beside the phone cares.
 * @param {{ closest(selector: string): unknown } | null} target
 * @returns {PressKind}
 */
export function pressKind(target) {
  if (target === null) return "plain";
  if (target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return "field";
  if (target.closest("[data-swipe-keep]")) return "keep";
  if (target.closest("[data-demo-chips]")) return "scroller";
  if (target.closest("pre")) return "code";
  if (target.closest("button")) return "button";
  return "plain";
}

/**
 * The words for a press that never became a swipe. What keeps the press is named before any selection: a field's own
 * selection can outlive a later press that leaves it alone.
 * @param {{ kind: PressKind, selected: number, moved: boolean }} press
 */
export function describePress({ kind, selected, moved }) {
  if (kind === "field") return "The field keeps its own drag";
  if (kind === "keep") return "The slider keeps its own drag";
  if (kind === "scroller") return "The strip scrolls by itself";
  if (kind === "button" && !moved) return "A click on the button";
  if (selected > 0) return `${selected} ${selected === 1 ? "character" : "characters"} selected`;
  if (kind === "code") return "The code keeps its own drag";
  if (moved) return "Held or slanted: no swipe";
  return "A click";
}

/** @param {number} page zero-based: the page the swipe landed on */
export const describeCommit = (page) => `A swipe to page ${clampPage(page) + 1} of ${PAGE_COUNT}`;

/** @param {string} reason a mouse swipe's cancel reason */
export function describeCancel(reason) {
  if (reason === "short-drag") return `Under ${MIN_COMMIT_PX} px: it went back`;
  if (reason === "escape") return "Escape: it went back";
  return `Called off: ${reason.replace(/-/g, " ")}`;
}

/**
 * The words for a swipe the frame let through but the pager did not turn into a page.
 * @param {number} page zero-based: the current page
 * @param {-1 | 1} direction the sign of the travel; negative heads to the next page
 */
export function describeUnmoved(page, direction) {
  const atEnd = direction < 0 ? page >= PAGE_COUNT - 1 : page <= 0;
  return atEnd ? "A swipe, but no page that way" : "A swipe while the page settled";
}

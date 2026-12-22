import type { SwipeAxis } from "../core/types.js";

/**
 * Presses that start on these stay the browser's: dividers, tab lists, sliders, scrollbars, form fields, code and
 * editable text. Merged with a caller's `selector` unless `includeDefaults` is `false`.
 */
export const DEFAULT_EXCLUDE_SELECTOR =
  "[role='separator'], [role='tablist'], [role='slider'], [role='scrollbar'], input, textarea, select, pre, [contenteditable]:not([contenteditable='false'])";

/**
 * Attributes that keep a press native on an element and everything inside it. An empty value or `"both"` keeps both
 * axes; otherwise the value lists the axes kept (`"x"`, `"y"`, `"x y"`).
 */
export const DEFAULT_KEEP_ATTRIBUTES: readonly string[] = Object.freeze(["data-swipe-keep", "data-phone-sim-keep"]);

/** Which presses stay native instead of swiping. */
export interface MouseSwipeExclusions {
  /** More elements to leave alone, merged with {@link DEFAULT_EXCLUDE_SELECTOR} unless `includeDefaults` is `false`. */
  readonly selector?: string;
  /** Include {@link DEFAULT_EXCLUDE_SELECTOR}. Default `true`. */
  readonly includeDefaults?: boolean;
  /** Called per element from the pressed one up to (not including) the surface; `true` leaves the press alone. */
  readonly shouldExclude?: (element: Element, event: PointerEvent) => boolean;
  /** Axis-aware keep attributes. Default {@link DEFAULT_KEEP_ATTRIBUTES}. */
  readonly keepAttributes?: readonly string[];
  /** Leave presses on elements that scroll along the swipe's axis to them. Default `true`. */
  readonly excludeAxisScrollers?: boolean;
  /** Leave presses on a native scrollbar alone. Default `true`. */
  readonly excludeScrollbarGutters?: boolean;
}

/** Whether a node is an element, across documents and realms. */
export const isElement = (node: unknown): node is Element =>
  typeof node === "object" && node !== null && (node as { nodeType?: unknown }).nodeType === 1;

/** Whether a node is a shadow root (a document fragment with a host), across documents and realms. */
export const isShadowRoot = (node: unknown): node is ShadowRoot =>
  typeof node === "object" && node !== null && (node as { nodeType?: unknown }).nodeType === 11 && isElement((node as { host?: unknown }).host);

/**
 * `element`'s method `name`, to be called on it: its own, or its prototype's where a form's control of that name
 * shadows it (`<input name="matches">`).
 */
export function methodOf<
  K extends "addEventListener" | "getAttribute" | "getBoundingClientRect" | "hasPointerCapture" | "matches" | "removeAttribute" | "removeEventListener" | "setAttribute",
>(element: Element, name: K): Element[K] {
  return typeof element[name] === "function" ? element[name] : Element.prototype[name];
}

/** Whether a keep attribute's value keeps `axis`. */
export function keepsAxis(value: string | null, axis: SwipeAxis): boolean {
  if (value === null) return false;
  const tokens = value.trim().split(/\s+/).filter((token) => token.length > 0);
  return tokens.length === 0 || tokens.includes("both") || tokens.includes(axis);
}

/** The selector a press is checked against, or `""` for none. */
export function exclusionSelector(exclusions: MouseSwipeExclusions | undefined): string {
  const parts: string[] = [];
  if (exclusions?.includeDefaults !== false) parts.push(DEFAULT_EXCLUDE_SELECTOR);
  const own = exclusions?.selector?.trim();
  if (own) parts.push(own);
  return parts.join(", ");
}

const SCROLLABLE = /^(auto|scroll|overlay)$/;

/** Whether `element` scrolls along `axis`: it overflows that way and its overflow lets it scroll. */
function scrollsAlong(element: Element, axis: SwipeAxis, win: Window): boolean {
  const style = win.getComputedStyle(element);
  const overflow = axis === "x" ? style.overflowX : style.overflowY;
  if (!SCROLLABLE.test(overflow)) return false;
  return axis === "x" ? element.scrollWidth > element.clientWidth + 1 : element.scrollHeight > element.clientHeight + 1;
}

const px = (value: string): number => {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : 0;
};

/** The smallest gutter (layout px) that counts as a native scrollbar; less is rounding. */
const MIN_GUTTER = 2;

/**
 * Whether the screen point lies on `element`'s native scrollbar or a gutter kept for one, scale included. Each edge is
 * measured on its own from `clientLeft` / `clientTop` and the client box, so a scrollbar on the left (right-to-left
 * text) and `scrollbar-gutter: stable both-edges` count on both sides.
 */
export function inScrollbarGutter(element: Element, x: number, y: number, win: Window): boolean {
  const html = element as HTMLElement;
  if (!(html.clientWidth > 0) && !(html.clientHeight > 0)) return false;
  const rect = methodOf(element, "getBoundingClientRect").call(element);
  if (!(rect.width > 0) || !(rect.height > 0)) return false;
  if (x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) return false;
  const style = win.getComputedStyle(element);
  const bl = px(style.borderLeftWidth);
  const br = px(style.borderRightWidth);
  const bt = px(style.borderTopWidth);
  const bb = px(style.borderBottomWidth);
  const offsetWidth = typeof html.offsetWidth === "number" && html.offsetWidth > 0 ? html.offsetWidth : rect.width;
  const offsetHeight = typeof html.offsetHeight === "number" && html.offsetHeight > 0 ? html.offsetHeight : rect.height;
  const sx = rect.width / offsetWidth;
  const sy = rect.height / offsetHeight;
  // The client box's edges in layout px from the border box's top left; without `clientLeft` / `clientTop`, the border.
  const clientLeft = typeof html.clientLeft === "number" && Number.isFinite(html.clientLeft) ? html.clientLeft : bl;
  const clientTop = typeof html.clientTop === "number" && Number.isFinite(html.clientTop) ? html.clientTop : bt;
  if (html.clientWidth > 0) {
    const clientRight = clientLeft + html.clientWidth;
    const leftGutter = clientLeft - bl;
    if (leftGutter >= MIN_GUTTER && x >= rect.left + bl * sx && x < rect.left + clientLeft * sx) return true;
    const rightGutter = offsetWidth - br - clientRight;
    if (rightGutter >= MIN_GUTTER && x >= rect.left + clientRight * sx && x < rect.right - br * sx) return true;
  }
  if (html.clientHeight > 0) {
    const clientBottom = clientTop + html.clientHeight;
    const topGutter = clientTop - bt;
    if (topGutter >= MIN_GUTTER && y >= rect.top + bt * sy && y < rect.top + clientTop * sy) return true;
    const bottomGutter = offsetHeight - bb - clientBottom;
    if (bottomGutter >= MIN_GUTTER && y >= rect.top + clientBottom * sy && y < rect.bottom - bb * sy) return true;
  }
  return false;
}

/**
 * Whether a press stays native. `path` runs from the pressed node out to `surface` (included). Elements before the
 * surface are checked for keep attributes, the selector, `shouldExclude` and axis scrollers; every element, the
 * surface too, for a scrollbar under the press.
 */
export function isPressExcluded(
  path: ReadonlyArray<EventTarget>,
  surface: Element,
  axis: SwipeAxis,
  exclusions: MouseSwipeExclusions | undefined,
  event: PointerEvent,
  win: Window,
): boolean {
  const keep = exclusions?.keepAttributes ?? DEFAULT_KEEP_ATTRIBUTES;
  const selector = exclusionSelector(exclusions);
  const axisScrollers = exclusions?.excludeAxisScrollers !== false;
  for (const node of path) {
    if (node === surface) break;
    if (!isElement(node)) continue;
    for (const name of keep) if (keepsAxis(methodOf(node, "getAttribute").call(node, name), axis)) return true;
    if (selector !== "" && methodOf(node, "matches").call(node, selector)) return true;
    if (exclusions?.shouldExclude?.(node, event) === true) return true;
    if (axisScrollers && scrollsAlong(node, axis, win)) return true;
  }
  if (exclusions?.excludeScrollbarGutters !== false) {
    for (const node of path) {
      if (isElement(node) && inScrollbarGutter(node, event.clientX, event.clientY, win)) return true;
      if (node === surface) break;
    }
  }
  return false;
}

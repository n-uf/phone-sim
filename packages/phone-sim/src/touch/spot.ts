// The drawn fingertip, in place of the arrow. It is one element of the module's own beside the page's root, never inside
// the target, and the cursor rules sit in a constructed style sheet, so the page's markup and styles stay as they are.
//
// Themed by custom properties on the target: `--phone-sim-finger-size` (28px), `--phone-sim-finger-fill`,
// `--phone-sim-finger-edge`, `--phone-sim-finger-press` (the scale while pressed, 0.82) and `--phone-sim-finger-dot`, the
// colour of a dot at the very point that touches (none).

type Realm = Window & typeof globalThis;

/** What keeps the mouse a mouse: text to select and edit, menus, sliders and players. */
export const FIELDS =
  'input:not([type="checkbox"],[type="radio"],[type="button"],[type="submit"],[type="reset"],[type="image"],[type="file"],[type="color"]),textarea,select,[contenteditable]:not([contenteditable="false"]),audio[controls],video[controls]';
const WORKED = 'audio,video,input[type="range"]';
/** Of these, what has a focus ring also after a touch: what takes text, and a menu. */
export const RINGED = `:is(${FIELDS}):not(${WORKED})`;
export const FOCUSABLE = ':is(a[href],button,input,select,textarea,[tabindex],[contenteditable]):not(:disabled,[hidden],[type="hidden"])';

const MARK = "data-phone-sim-finger";
const CURSORS = `[${MARK}],[${MARK}] *{cursor:none!important}[${MARK}] :is(${FIELDS}),[${MARK}] [contenteditable] *{cursor:text!important}[${MARK}] :is(select,${WORKED}){cursor:default!important}`;

const LOOK: Readonly<Record<string, string>> = {
  position: "fixed",
  inset: "0 auto auto 0",
  margin: "0",
  padding: "0",
  border: "1px solid var(--phone-sim-finger-edge, rgb(255 255 255 / 75%))",
  "border-radius": "50%",
  "box-sizing": "border-box",
  width: "var(--phone-sim-finger-size, 28px)",
  height: "var(--phone-sim-finger-size, 28px)",
  background: "radial-gradient(circle, var(--phone-sim-finger-dot, transparent) 2px, transparent 2.5px), var(--phone-sim-finger-fill, rgb(70 74 88 / 38%))",
  "box-shadow": "0 1px 6px rgb(0 0 0 / 28%)",
  "pointer-events": "none",
  "z-index": "2147483647",
  opacity: "0",
};
const THEME = ["size", "fill", "edge", "press", "dot"].map((name) => `--phone-sim-finger-${name}`);
const MODAL = ":modal,:popover-open";

export interface Spot {
  /** The fingertip is at a point of the window, over `over`. */
  at(x: number, y: number, pressed: boolean, over: Element): void;
  hide(): void;
  destroy(): void;
}

export const NO_SPOT: Spot = { at() {}, hide() {}, destroy() {} };

export function makeSpot(target: Element, view: Realm): Spot {
  const doc = target.ownerDocument;
  const home = target.getRootNode() as Document | ShadowRoot;
  let tip: HTMLElement | null = null;
  let sheet: CSSStyleSheet | null = null;
  let shown = false;
  let layer: Element | null = null;

  const matches = (el: Element, selector: string): Element | null => {
    try {
      return el.closest(selector);
    } catch {
      return null;
    }
  };

  const make = (): HTMLElement => {
    const el = doc.createElement("phone-sim-finger");
    el.setAttribute("aria-hidden", "true");
    // In the top layer, so an open dialog does not cover it.
    if ("popover" in el) el.popover = "manual";
    for (const name in LOOK) el.style.setProperty(name, LOOK[name]!, "important");
    if (!view.matchMedia("(prefers-reduced-motion: reduce)").matches) el.style.transition = "opacity 120ms, scale 120ms";
    doc.documentElement.append(el);
    try {
      sheet = new view.CSSStyleSheet();
      sheet.replaceSync(CURSORS);
      home.adoptedStyleSheets = [...home.adoptedStyleSheets, sheet];
    } catch {
      // No constructed style sheets: the arrow stays beside the fingertip.
    }
    return el;
  };
  const raise = (): void => {
    if (tip?.isConnected !== true || typeof tip.showPopover !== "function") return;
    if (tip.matches(":popover-open")) tip.hidePopover();
    tip.showPopover();
  };

  const spot: Spot = {
    at(x, y, pressed, over) {
      tip ??= make();
      if (!tip.isConnected) doc.documentElement.append(tip);
      const top = matches(over, MODAL);
      if (!shown || top !== layer) raise();
      layer = top;
      if (!shown) {
        shown = true;
        target.setAttribute(MARK, "");
        const theme = view.getComputedStyle(target);
        for (const name of THEME) tip.style.setProperty(name, theme.getPropertyValue(name));
      }
      tip.style.translate = `calc(${x}px - 50%) calc(${y}px - 50%)`;
      tip.style.scale = pressed ? "var(--phone-sim-finger-press, 0.82)" : "1";
      tip.style.setProperty("opacity", !pressed && matches(over, FIELDS) !== null ? "0" : "1", "important");
    },
    hide() {
      if (!shown || tip === null) return;
      shown = false;
      tip.style.setProperty("opacity", "0", "important");
      target.removeAttribute(MARK);
    },
    destroy() {
      spot.hide();
      tip?.remove();
      tip = null;
      if (sheet !== null) home.adoptedStyleSheets = home.adoptedStyleSheets.filter((s) => s !== sheet);
      sheet = null;
    },
  };
  return spot;
}

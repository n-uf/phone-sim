// What is laid on the glass beside the page itself: copies of its wallpaper that hide a change of shape, and copies of
// the frame's chrome for a phone taken apart. And the change of shape: `3d.css` holds the frame's new layout back, and
// here it is held for as long as it takes and let through in one go.

/** Elements of ours carry this attribute; its value says what they are. */
export const OURS = "data-phone-sim-3d";
/** What the frame draws on the screen besides the page. */
const CHROME = ":is([data-phone-sim-status-bar], [data-phone-sim-home-indicator], [data-phone-sim-layer], [data-phone-sim-cutout])";

export const make = <K extends "div" | "canvas">(tag: K, name: string): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  el.setAttribute(OURS, name);
  return el;
};

/** The frame's changes of layout that are held back: `3d.css` gives them no duration, only a delay. */
const held = (frame: HTMLElement): Animation[] =>
  frame.getAnimations({ subtree: true }).filter(({ effect }) => {
    const { target } = effect as KeyframeEffect; // what is found by its element has both
    return effect?.getTiming().duration === 0 && (target === frame || target?.closest(CHROME));
  });

/** Holds the layout the frame has, however long the delay was. */
export const holdLayout = (frame: HTMLElement): void => held(frame).forEach((change) => change.pause());

/** Lets the frame take its new layout at once. One change may set off another: a padding follows its safe area. */
export function letLayout(frame: HTMLElement): void {
  for (let i = 0; i < 4; i++) for (const change of held(frame)) change.finish();
}

/** An element's own transitions; what a page animates it with is not ours. */
export const movesOf = (el: HTMLElement): Animation[] => el.getAnimations().filter((one) => one instanceof CSSTransition);

/** Resolves when they are over or taken back. */
export const ended = (el: HTMLElement): Promise<unknown> => Promise.allSettled(movesOf(el).map((one) => one.finished));

/** An empty copy of an element, with what the stylesheets and the 3D body need of its attributes. */
export function copyOf(el: HTMLElement, name: string): HTMLElement {
  const copy = make("div", name);
  for (const { name: attribute, value } of el.attributes) if (/^(data-phone-sim(?!-3d)|style)/.test(attribute)) copy.setAttribute(attribute, value);
  return copy;
}

/** The parts of the frame's chrome. */
export const chromeOf = (frame: HTMLElement): NodeListOf<HTMLElement> => frame.querySelectorAll<HTMLElement>(`:scope > ${CHROME}`);

const LOOK = ["background", "border-width", "box-sizing", "width", "height", "visibility"];

/** The one child that fills most of an element: the page in a frame, and what a page wraps itself in. */
const fillerOf = (el: HTMLElement): HTMLElement | undefined =>
  ([...el.children] as HTMLElement[]).find((child) => !child.matches(CHROME) && child.offsetWidth * child.offsetHeight > 0.4 * el.clientWidth * el.clientHeight);

/**
 * A sheet of a pane's wallpaper as it is now, with the cutout in its place: laid over the page it fades the content away
 * and leaves the rest as it was. The wallpaper is the background of the pane and of what fills it, down to the scroller.
 */
export function wallpaperOf(el: HTMLElement): HTMLElement {
  /** Gives `copy` the background, the box and the place of `from`. */
  const dress = (copy: HTMLElement, from: HTMLElement): HTMLElement => {
    const css = getComputedStyle(from);
    let [x, y] = [0, 0];
    for (let at: Element | null = from; at instanceof HTMLElement && at !== el; at = at.offsetParent) {
      x += at.offsetLeft;
      y += at.offsetTop;
    }
    copy.style.cssText += `;${LOOK.map((name) => `${name}:${css.getPropertyValue(name)};`).join("")}border-style:solid;border-color:transparent;position:absolute;margin:0;left:${x}px;top:${y}px`;
    return copy;
  };
  const paper = dress(copyOf(el, "paper"), el);
  for (let at = fillerOf(el); at !== undefined; at = getComputedStyle(at).overflowY === "visible" ? fillerOf(at) : undefined) paper.append(dress(document.createElement("div"), at));
  const cutout = el.querySelector<HTMLElement>("[data-phone-sim-cutout]");
  if (cutout !== null) paper.append(dress(cutout.cloneNode() as HTMLElement, cutout));
  return paper;
}

// The push: the page moves up with the keyboard, so that the field stays in sight, and down again when it goes. First what
// scrolls around the field does so, as little as needed; for what is left the phone shifts the whole page under its glass.
import { caretLine, type Field } from "./fields.js";

/** The slide of the keys in `keyboard.css`, which the push keeps to. */
const SLIDE = { duration: 420, easing: "cubic-bezier(0.2, 0.9, 0.25, 1)" };
/** The room between the field and the keys. */
const ABOVE = 26;
const PAN = "--phone-sim-pan";

export interface Push {
  /**
   * Brings the field between `high` and `low`, px from the top of the glass. `iframe` is the one its page is in, `null` for
   * a page that is the frame's children; `most` is how far the page may be shifted. `anew`: from where the page was before
   * any push, since it has another shape now; otherwise from where it is.
   */
  make(field: Field, iframe: HTMLElement | null, high: number, low: number, most: number, anew: boolean): void;
  /** Takes back what was pushed and nobody has scrolled since; of a page that has `gone` only the shift. */
  back(gone: boolean, done: () => void): void;
  /** Somebody else scrolls now. */
  yield(): void;
  /** Everything at once where it is on its way to: after `back()`, where it belongs. */
  end(): void;
}

/** What the push moves: a scroller, or the page under the glass. */
interface Moved {
  /** Where it goes back to, where it was put last, and the way it is on. */
  home: number;
  at: number;
  from: number;
  to: number;
}

const parentOf = (el: Element): Element | null => el.assignedSlot ?? el.parentElement ?? (el.getRootNode() as Partial<ShadowRoot>).host ?? null;
/** By the browser's own: a page may have put another `scrollTo` on its scroller, as React Native Web does. */
const scrollTo = (el: Element, top: number): void => Reflect.apply(Element.prototype.scrollTo, el, [{ top, behavior: "instant" }]);
const scrolls = (el: Element): boolean => {
  const { overflowY } = getComputedStyle(el);
  return el === el.ownerDocument.scrollingElement ? !/hidden|clip/.test(overflowY) : /auto|scroll/.test(overflowY) && el.scrollHeight > el.clientHeight;
};
const near = (a: number, b: number, by = 1): boolean => Math.abs(a - b) < by;

export function createPush(frame: HTMLElement, root: HTMLElement): Push {
  const pan: Moved = { home: 0, at: 0, from: 0, to: 0 };
  const scrollers = new Map<Element, Moved>();
  const oneOf = (el: Element): Moved => scrollers.get(el) as Moved;
  let raf = 0;
  let after = (): void => {};

  const setPan = (to: number): void => {
    pan.at = to;
    if (to > 0) frame.style.setProperty(PAN, `${to}px`);
    else frame.style.removeProperty(PAN);
  };
  /** Reads where the scrollers are. One that somebody else has scrolled since is at home there. */
  const read = (): void => {
    for (const [el, one] of scrollers) {
      const at = (one.from = el.scrollTop);
      if (!near(at, one.at, 2)) one.home = one.to = at;
      one.at = at;
    }
  };
  /** Everything goes to its `to`, by the clock and the curve of the keys' own slide. */
  const glide = (): void => {
    cancelAnimationFrame(raf);
    pan.from = pan.at;
    read();
    const clock = root.animate([], matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : SLIDE).effect;
    const step = (): void => {
      const t = clock?.getComputedTiming().progress ?? 1;
      const at = ({ from, to }: Moved): number => from + (to - from) * t;
      setPan(at(pan));
      for (const [el, one] of scrollers) {
        if (one.from === one.to) continue;
        scrollTo(el, at(one));
        one.at = el.scrollTop;
      }
      raf = t < 1 ? requestAnimationFrame(step) : 0;
      if (raf === 0) after();
    };
    step();
  };
  const stop = (): void => {
    scrollers.clear();
    after = () => {};
  };

  return {
    make(field, iframe, high, low, most, anew) {
      const doc = field.ownerDocument;
      /** An element's top on the glass by the layout alone: no scale and no turn of the phone is in it, nor the shift. */
      const layTop = (el: HTMLElement): number => {
        let top = el.offsetTop;
        for (let up = el.offsetParent as HTMLElement | null; up && up !== frame; up = up.offsetParent as HTMLElement | null) top += up.offsetTop + up.clientTop;
        for (let up = parentOf(el); up && up !== frame; up = parentOf(up)) top -= up.scrollTop;
        return top;
      };
      /** A height in the field's window as one on the glass. The window of an iframe has the glass's own px. */
      const onGlass = (y: number): number => {
        if (iframe) return layTop(iframe) + iframe.clientTop + y;
        const { top, height } = field.getBoundingClientRect();
        return layTop(field) + ((y - top) * field.offsetHeight) / height;
      };
      let shift = anew ? 0 : pan.to;
      /** How far the page still has to go up. */
      const missing = (): number => {
        const { top, bottom } = field.getBoundingClientRect();
        let ends = [top, bottom].map(onGlass);
        if (ends[1] - ends[0] > low - ABOVE - high) ends = caretLine(field, root).map(onGlass);
        const over = ends[0] - shift - high;
        return Math.min(over, Math.max(0, ends[1] - shift - low + ABOVE));
      };

      // Tried out in one go, which nobody sees: what a scroller makes of a wish, and whether it moves the field at all, is
      // the browser's to say. It begins where a glide under way would end.
      const chain: Element[] = [];
      for (let el = parentOf(field) ?? iframe; el && el !== frame; el = parentOf(el) ?? (el.ownerDocument === doc ? iframe : null)) {
        if (!scrolls(el)) continue;
        const at = el.scrollTop;
        chain.push(el);
        if (!scrollers.has(el)) scrollers.set(el, { home: at, at, from: at, to: at });
      }
      read();
      for (const el of chain) scrollTo(el, oneOf(el)[anew ? "home" : "to"]);
      let need = missing();
      if (need < 0 && shift > 0) {
        shift = Math.max(0, shift + need);
        need = missing();
      }
      let news = false;
      for (const el of chain) {
        const before = el.scrollTop;
        if (!near(need, 0)) {
          // A box in the page must not scroll the field out at its own top.
          const [inside, outside] = iframe ? [field, el].map((one) => one.getBoundingClientRect().top) : [field, el as HTMLElement].map(layTop);
          const room = el.ownerDocument === doc && el !== doc.scrollingElement ? inside - outside - el.clientTop : need;
          scrollTo(el, before + Math.min(need, Math.max(0, room)));
          const left = missing();
          if (Math.abs(left) < Math.abs(need)) need = left;
          else scrollTo(el, before); // it holds a fixed bar, which doesn't move with it
        }
        const one = oneOf(el);
        news ||= !near(one.to, el.scrollTop);
        one.to = el.scrollTop;
      }
      for (const el of chain) scrollTo(el, oneOf(el).from);
      // What no scroller could do.
      const to = Math.min(most, Math.max(0, near(need, 0) ? shift : shift + need));
      after = () => {}; // the keys may have been on their way out
      if (!news && near(to, pan.to)) return;
      pan.to = to;
      glide();
    },
    back(gone, done) {
      pan.to = 0;
      read();
      for (const one of scrollers.values()) one.to = gone ? one.at : one.home;
      after = () => {
        stop();
        done();
      };
      glide();
    },
    yield() {
      read();
      for (const one of scrollers.values()) one.to = one.from;
    },
    end() {
      cancelAnimationFrame(raf);
      read();
      for (const [el, { from, to }] of scrollers) if (from !== to) scrollTo(el, to);
      raf = pan.to = 0;
      setPan(0);
      after();
      stop();
    },
  };
}

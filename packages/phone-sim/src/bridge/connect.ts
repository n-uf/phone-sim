// `connectPage`: the phone, for a page in its `<iframe>`. Such a page hears nothing of the frame around it and gets 0 for
// `env(safe-area-inset-*)`, so both are written and sent into it. Only a page of the same origin lets that happen.

export type PageBridgeState = "loading" | "ready" | "foreign";

export interface PageBridgeOptions {
  /**
   * Called once for each document, when its DOM is ready and its module scripts have run, and again for one the browser
   * brought back. What it returns is called when that document goes. A page that is there already is given at once, before
   * `connectPage` returns.
   */
  readonly onPage?: (page: Window & typeof globalThis) => (() => void) | void;
  /**
   * Called when the state becomes `"foreign"`: an error page of the browser, a page of another origin, or none at all
   * within 10 s. One that comes later all the same is given to `onPage`.
   */
  readonly onLost?: () => void;
  /** Escape, pressed in the page, that neither the page nor an open keyboard used. */
  readonly onEscape?: (event: KeyboardEvent) => void;
  /** A clicked link to another origin, which is not loaded in the frame. Default: it opens in a new tab. */
  readonly onLeave?: (url: string) => void;
  /**
   * Keeps each page hidden until its `<html>` has `data-phone-sim-ready`, or for this many ms after its `load`. `true` is
   * 2500. Default: it shows as it loads.
   */
  readonly wait?: number | boolean;
}

export interface PageBridge {
  /** The framed window, once its DOM is ready; `null` while it loads and for a page of another origin. */
  readonly page: (Window & typeof globalThis) | null;
  /** `"foreign"`: there is no page the bridge can reach; see `onLost`. */
  readonly state: PageBridgeState;
  /** Takes everything back out of the page. May be called twice. */
  destroy(): void;
}

const ATTRIBUTES = ["orientation", "posture", "hinge"].map((name) => `data-phone-sim-${name}`);
const SIDES = ["top", "right", "bottom", "left"];
const PROPERTIES = [...SIDES.map((side) => `safe-${side}`), "fold"].map((name) => `--phone-sim-${name}`);
const EVENTS = ["change", "shape", "keyboard"].map((name) => `phone-sim-${name}`);
const WAIT = "data-phone-sim-wait";
const READY = "data-phone-sim-ready";
/** How often to look for the next document while one is on its way, and for how long at most (ms). */
const LOOK = 20;
const PATIENCE = 10_000;
/** What the browser itself closes on Escape, without a word to anybody. */
const CLOSES = ':is(dialog:modal,[popover=""]:popover-open,[popover="auto"]:popover-open)';

let bridges = 0;

/** Connects the page in `iframe` with the phone whose root is `frame`, until `destroy()`. */
export function connectPage(iframe: HTMLIFrameElement, frame: HTMLElement, options: PageBridgeOptions = {}): PageBridge {
  const { onPage, onLost, onEscape, onLeave } = options;
  const wait = options.wait === true ? 2500 : options.wait || 0;
  /** This bridge's own word among those the frame waits for. */
  const word = `bridge-${++bridges}`;
  const life = new AbortController();
  const { signal } = life;
  let state: PageBridgeState = "loading";
  let page: PageBridge["page"] = null;
  /** The last document found, also after it was left; its signal takes the listeners in it away. */
  let doc: Document | null = null;
  let inside = new AbortController();
  let end: (() => void) | void;
  let looking: ReturnType<typeof setTimeout> | undefined;
  /** The page there, when last looked at, was out of reach. */
  let closed = false;
  let patience: ReturnType<typeof setTimeout> | undefined;
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const rest = (): void => {
    clearTimeout(looking);
    clearTimeout(patience);
  };

  const active = (): boolean => frame.getAttribute("data-phone-sim") === "active";

  /** Hides the page, or shows it again; words of others stay. */
  const hold = (on: boolean): void => {
    clearTimeout(waiting);
    const words = new Set(frame.getAttribute(WAIT)?.match(/\S+/g));
    if (words.has(word) === on) return;
    if (on) words.add(word);
    else {
      words.delete(word);
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) iframe.animate?.({ opacity: [0, 1] }, 200);
    }
    if (words.size > 0) frame.setAttribute(WAIT, [...words].join(" "));
    else frame.removeAttribute(WAIT);
  };
  const release = (): void => hold(false);
  const hide = (): void => hold(wait > 0 && active());
  /** Shows the page if it says that it is ready. */
  const peek = (): void => {
    if (doc?.documentElement?.hasAttribute(READY)) release();
  };

  /** Writes what the root reflects onto the framed `<html>`, or takes it away. */
  const mirror = (): void => {
    const html = doc?.documentElement;
    if (html == null) return;
    const css = signal.aborted || !active() ? null : getComputedStyle(frame);
    for (const name of ATTRIBUTES) {
      const value = css && frame.getAttribute(name);
      if (value === null) html.removeAttribute(name);
      else html.setAttribute(name, value);
    }
    let news = false;
    for (const name of PROPERTIES) {
      const value = css?.getPropertyValue(name) ?? "";
      news ||= name.includes("safe") && html.style.getPropertyValue(name) !== value;
      html.style.setProperty(name, value);
    }
    if (news && measures) resized();
  };

  /** The page has an element that measures the safe area. */
  let measures = false;
  let telling = 0;
  /** The page hears what it does after a change of its size, with the next picture, unless it is left before. */
  const resized = (): void => {
    const here = page;
    here?.cancelAnimationFrame(telling);
    const turn: number = here?.requestAnimationFrame(() => {
      if (telling === turn) for (const at of [here, here.visualViewport]) at?.dispatchEvent(new here.Event("resize"));
    }) ?? 0;
    telling = turn;
  };
  /**
   * An app made with Expo or Flutter asks for the safe area by an element under the body whose own padding is `env()`, and
   * nobody who uses them can change that line. There the phone's insets stand in, and `env()` again once they are gone. So
   * it is left like that, and a page that comes back, or gets another bridge, has it already.
   */
  const measure = (): void => {
    let found = false;
    for (const { style } of (doc?.body?.children ?? []) as Iterable<Partial<HTMLElement>>) {
      for (const side of SIDES) {
        const name = `padding-${side}`;
        const value = style?.getPropertyValue(name) ?? "";
        const ours = `var(--phone-sim-safe-${side},`;
        measures ||= value.startsWith(ours);
        if (!value.startsWith("env(safe-area-inset-")) continue;
        style?.setProperty(name, `${ours}${value})`, style.getPropertyPriority(name));
        found = measures = true;
      }
    }
    if (found) resized();
  };
  const added = new MutationObserver(measure);

  /** The document at hand goes, or is no longer ours. */
  const leave = (): void => {
    const stop = end;
    end = undefined;
    page = null;
    telling = 0; // what was on its way is not told, and the next window counts its own
    added.disconnect();
    state = "loading";
    stop?.();
  };

  const enter = (): void => {
    if (page !== null || doc === null || signal.aborted) return;
    rest();
    state = "ready";
    const here = (page = doc.defaultView as Window & typeof globalThis);
    mirror();
    measure();
    if (measures) resized(); // the insets may have changed while it was away
    if (doc.body) added.observe(doc.body, { childList: true });
    peek();
    const stop = onPage?.(here);
    // It may have destroyed the bridge.
    if (page === here) end = stop;
    else stop?.();
  };

  const onKey = (event: KeyboardEvent): void => {
    // Held down it is still one press, and a word being composed keeps it.
    if (event.key !== "Escape" || event.repeat || event.isComposing || event.keyCode === 229 || !active()) return;
    if (frame.querySelector("[data-phone-sim-keyboard][data-open]") || doc?.querySelector(CLOSES)) return;
    setTimeout(() => {
      if (!event.defaultPrevented && !signal.aborted) onEscape?.(event);
    }, 0);
  };

  const onClick = (event: MouseEvent): void => {
    if (event.defaultPrevented || event.button > 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !active()) return;
    const link = event.composedPath().find((node) => (node as Element).matches?.("a, area")) as Element | undefined;
    const href = link?.getAttribute("href") ?? link?.getAttribute("xlink:href");
    const target = link?.getAttribute("target") ?? doc?.querySelector("base[target]")?.getAttribute("target");
    // One that names another place to open in does so. A `download` doesn't count: from another origin no browser takes it for
    // one, and the page would load in the frame.
    if (link === undefined || href == null || (target && target.toLowerCase() !== "_self")) return;
    let url: URL;
    try {
      url = new URL(href, link.baseURI);
    } catch {
      return; // no address, so the browser goes nowhere either
    }
    if (!/^https?:$/.test(url.protocol) || url.origin === page?.origin) return;
    event.preventDefault();
    if (onLeave) onLeave(url.href);
    else open(url.href, "_blank", "noopener");
  };

  /**
   * Firefox crashes as a whole when a page in an iframe has a view transition while something around it is turned and clipped
   * round, as the 3D body does it, also when that comes in the middle of one. So there it changes at once. Nothing tells of
   * the fault itself; the property is one that only Firefox has.
   */
  const GECKO = "mozInnerScreenX" in window;
  const skip = (fade: ViewTransition | null | undefined): void => {
    if (!fade || !GECKO || frame.getAttribute("data-phone-sim-weight") !== "3d") return;
    fade.ready.catch(() => {}); // else the page is told of an error
    fade.skipTransition();
  };

  /** A new document is there; its DOM may not be ready yet. */
  const take = (next: Document): void => {
    inside.abort();
    inside = new AbortController();
    measures = false;
    doc = next;
    const win = next.defaultView as Window;
    const here = { signal: inside.signal };
    win.addEventListener("pagehide", () => {
      leave();
      if (signal.aborted) return; // by the page's own end
      hide();
      seek(later); // an iframe that is being taken out is still there now
    }, { capture: true, ...here });
    win.addEventListener("pageshow", (event) => {
      if (!event.persisted) return;
      enter();
      release(); // it has loaded long ago, and says so no more
    }, here);
    win.addEventListener("keydown", onKey, { capture: true, ...here });
    win.addEventListener("click", onClick, here);
    // On its way to the next page; in that one it is too late.
    win.addEventListener("pageswap", (event) => skip(event.viewTransition), { capture: true, ...here });
    const start = next.startViewTransition;
    if (GECKO && start) {
      // The page's own call does all it did, without the pictures while they would crash the browser.
      const guarded: typeof start = (...change) => {
        const fade = start.apply(next, change);
        skip(fade);
        return fade;
      };
      next.startViewTransition = guarded;
      inside.signal.addEventListener("abort", () => {
        if (next.startViewTransition !== guarded) return; // somebody else's by now
        delete (next as Partial<Document>).startViewTransition;
        if (next.startViewTransition !== start) next.startViewTransition = start; // it was the page's own already
      });
    }
    if (wait > 0) {
      const ready = new MutationObserver(peek);
      ready.observe(next, { attributes: true, attributeFilter: [READY], subtree: true });
      inside.signal.addEventListener("abort", () => ready.disconnect());
    }
    // Parsed, a document is "interactive"; its module scripts run only after that, before DOMContentLoaded. The old
    // `timing` knows of that event for a `srcdoc` too.
    if (next.readyState === "complete" || (next.readyState === "interactive" && win.performance.timing.domContentLoadedEventEnd > 0)) return enter();
    next.addEventListener("DOMContentLoaded", enter, here);
    win.addEventListener("load", enter, here); // found while that event was on its way
  };
  /** There is no page to reach, and nothing to wait for behind a hidden one. */
  const lose = (): void => {
    rest();
    if (state === "foreign" || signal.aborted) return;
    state = "foreign";
    release();
    onLost?.();
  };

  /** Looks for a document that wasn't there before. An `<iframe>` is empty at first, and tells of itself only by `load`. */
  const look = (): boolean => {
    clearTimeout(looking);
    const next = iframe.contentDocument;
    closed = next === null;
    // WebKit takes the window away from an iframe whose address it refuses, so that isn't what tells of one that has left.
    if (!iframe.isConnected) {
      if (page !== null) leave();
      rest();
      release();
      return true;
    }
    if (next === null) {
      if (state === "ready") leave();
      inside.abort();
      doc = null;
      lose();
      return true;
    }
    if (next === doc || next.URL === "about:blank") return false;
    // The last page may have kept its own end to itself.
    if (page !== null) leave();
    state = "loading";
    if (!signal.aborted) take(next);
    return true;
  };
  const again = (): void => {
    if (!signal.aborted && !look()) later();
  };
  const later = (): void => {
    looking = setTimeout(again, LOOK);
  };
  /** Waits for a page, but not for ever: also one that was found may never be ready. After that only its own events tell. */
  const seek = (first = again): void => {
    clearTimeout(patience);
    patience = setTimeout(lose, PATIENCE);
    first();
  };

  iframe.addEventListener("load", () => {
    look();
    if (wait > 0 && !signal.aborted) waiting = setTimeout(release, wait);
  }, { signal });
  // The first address may be given later, and another one after a page was lost. An empty frame that has none is not waited for.
  const wish = (): void => {
    if (doc !== null || !(iframe.hasAttribute("src") || iframe.hasAttribute("srcdoc"))) return;
    state = "loading";
    // A page out of reach is still there: only the `load` of the next one tells that it isn't any more.
    seek(closed ? () => {} : again);
  };
  const watch = new MutationObserver(wish);
  watch.observe(iframe, { attributes: true, attributeFilter: ["src", "srcdoc"] });
  // The frame says nothing of its first drawing.
  const drawn = new MutationObserver(() => {
    mirror();
    if (!active()) release();
  });
  drawn.observe(frame, { attributes: true, attributeFilter: ["data-phone-sim"] });
  /**
   * The 3D body holds the frame's new insets back until the page can't be seen, on a slow computer for long. They are
   * followed for as long as they wait, and not for a time.
   */
  let raf = 0;
  const follow = (): void => {
    cancelAnimationFrame(raf);
    if (signal.aborted) return;
    if (frame.getAnimations().some((change) => (change as Partial<CSSTransition>).transitionProperty?.startsWith("--phone-sim-safe"))) raf = requestAnimationFrame(follow);
    else mirror();
  };
  for (const type of EVENTS) {
    frame.addEventListener(type, (event) => {
      if (event.target !== frame) return; // a phone in the phone has a bridge of its own
      skip(doc?.activeViewTransition); // the body may have come just now
      mirror();
      follow();
      if (page === null) return;
      doc?.documentElement.dispatchEvent(new page.CustomEvent(type, { bubbles: true, detail: (event as CustomEvent).detail }));
    }, { signal });
  }

  hide();
  wish();
  if ((doc as Document | null)?.readyState === "complete" && wait > 0) waiting = setTimeout(release, wait);

  return {
    get page() {
      return page;
    },
    get state() {
      return state;
    },
    destroy() {
      if (signal.aborted) return;
      life.abort();
      inside.abort();
      for (const one of [watch, drawn, added]) one.disconnect();
      rest();
      release();
      mirror();
      leave();
      doc = null;
    },
  };
}

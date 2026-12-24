// Stands in for `@n-uf/phone-sim/bridge` (see ../parts.ts): what a page of the same origin in the phone's iframe needs of
// the phone. Such a page hears nothing of the frame around it and gets 0 for `env(safe-area-inset-*)`.

export type PageBridgeState = "loading" | "ready" | "foreign";
type Realm = Window & typeof globalThis;

export interface PageBridgeOptions {
  /** Called once for each document, when its DOM is ready. What it returns is called when that document goes. */
  readonly onPage?: (page: Realm) => (() => void) | void;
  /** Escape, pressed in the page, that neither the page nor an open keyboard used. */
  readonly onEscape?: (event: KeyboardEvent) => void;
  /** A clicked link to another origin, which is not loaded in the frame. Default: it opens in a new tab. */
  readonly onLeave?: (url: string) => void;
}

export interface PageBridge {
  readonly page: Realm | null;
  readonly state: PageBridgeState;
  destroy(): void;
}

const EDGES = ["top", "right", "bottom", "left"].map((edge) => `--phone-sim-safe-${edge}`);
const ATTRIBUTES = ["orientation", "posture", "hinge"].map((name) => `data-phone-sim-${name}`);
/**
 * How often to look for the next document while one is on its way, for how long at most, and how long the frame may take to
 * a new shape (ms). A page that hasn't come by then is `"foreign"`; if it comes later all the same, `load` tells.
 */
const LOOK = 20;
const PATIENCE = 10_000;
const SETTLES = 1000;

export function connectPage(iframe: HTMLIFrameElement, frame: HTMLElement, { onPage, onEscape, onLeave }: PageBridgeOptions = {}): PageBridge {
  const life = new AbortController();
  const { signal } = life;
  let inside = new AbortController();
  let state: PageBridgeState = "loading";
  let page: Realm | null = null;
  let doc: Document | null = null;
  let end: (() => void) | void;
  let looking = 0;

  const mirror = (): void => {
    const html = doc?.documentElement;
    if (!html) return;
    const css = getComputedStyle(frame);
    for (const name of EDGES) html.style.setProperty(name, css.getPropertyValue(name));
    for (const name of ATTRIBUTES) {
      const value = frame.getAttribute(name);
      if (value === null) html.removeAttribute(name);
      else html.setAttribute(name, value);
    }
  };
  // In 3D the frame takes its new insets and box a moment after it says so, while the page can't be seen. It is followed for
  // that long, and `phone-sim-shape` says when they are another.
  let until = 0;
  let raf = 0;
  let shape = "";
  const shapeNow = (): string => {
    const css = getComputedStyle(frame);
    return [...EDGES.map((name) => css.getPropertyValue(name)), ...(frame.dataset.phoneSimWeight === "3d" ? [frame.offsetWidth, frame.offsetHeight] : [])].join();
  };
  const follow = (): void => {
    raf = 0;
    const next = shapeNow();
    if (next !== shape) {
      shape = next;
      mirror();
      frame.dispatchEvent(new CustomEvent("phone-sim-shape", { bubbles: true, detail: { width: frame.offsetWidth, height: frame.offsetHeight } }));
    }
    if (performance.now() < until || held()) raf = requestAnimationFrame(follow);
  };
  /** The body holds the frame's new shape back until the page is hidden, on a slow computer for longer than a moment. */
  const held = (): boolean => frame.getAnimations().some((change) => (change as CSSTransition).transitionProperty?.startsWith("--phone-sim-"));
  frame.addEventListener("phone-sim-change", () => {
    until = performance.now() + SETTLES;
    if (raf === 0) raf = requestAnimationFrame(follow);
  }, { signal });

  const leave = (): void => {
    const stop = end;
    end = undefined;
    page = null;
    state = "loading";
    stop?.();
  };
  const enter = (): void => {
    if (page !== null || doc === null || signal.aborted) return;
    clearTimeout(looking);
    state = "ready";
    page = doc.defaultView as Realm;
    shape = shapeNow();
    mirror();
    end = onPage?.(page);
  };

  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || event.repeat || event.isComposing || frame.querySelector("[data-phone-sim-keyboard][data-open]")) return;
    // Whether the page used the key is known when everybody in it has heard it.
    setTimeout(() => {
      if (!event.defaultPrevented && !signal.aborted) onEscape?.(event);
    }, 0);
  };
  const onClick = (event: MouseEvent): void => {
    if (event.defaultPrevented || event.button > 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.composedPath().find((node) => (node as Element).matches?.("a[href]")) as HTMLAnchorElement | undefined;
    if (link === undefined || (link.target && !/^_(self|parent|top)$/i.test(link.target))) return;
    if (!link.protocol.startsWith("http") || link.origin === page?.location.origin) return;
    event.preventDefault();
    if (onLeave) onLeave(link.href);
    else open(link.href, "_blank", "noopener");
  };

  const take = (next: Document): void => {
    inside.abort();
    inside = new AbortController();
    doc = next;
    const here = { signal: inside.signal };
    const win = next.defaultView as Window;
    win.addEventListener("pagehide", () => {
      leave();
      seek();
    }, here);
    win.addEventListener("pageshow", (event) => event.persisted && enter(), here);
    win.addEventListener("keydown", onKey, { capture: true, ...here });
    win.addEventListener("click", onClick, here);
    // A document is "interactive" once it is parsed, but its module scripts run only after that, before DOMContentLoaded: a
    // page found in between isn't ready yet.
    const [entry] = win.performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    if (next.readyState === "complete" || (next.readyState === "interactive" && entry?.domContentLoadedEventEnd > 0)) return enter();
    next.addEventListener("DOMContentLoaded", enter, here);
    win.addEventListener("load", enter, here);
  };
  /** An iframe is empty at first, and tells of a new document only by `load`, when all of it is there. */
  const look = (): boolean => {
    clearTimeout(looking);
    if (iframe.contentWindow === null) {
      if (page !== null) leave();
      return true;
    }
    const next = iframe.contentDocument;
    if (next === null) {
      if (state === "ready") leave();
      inside.abort();
      doc = null;
      state = "foreign";
      return true;
    }
    if (next === doc || next.URL === "about:blank") return false;
    take(next);
    return true;
  };
  const seek = (since = performance.now()): void => {
    if (signal.aborted || look()) return;
    if (performance.now() - since < PATIENCE) looking = window.setTimeout(seek, LOOK, since);
    else state = "foreign";
  };
  iframe.addEventListener("load", () => void look(), { signal });
  seek();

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
      clearTimeout(looking);
      cancelAnimationFrame(raf);
      leave();
      doc = null;
    },
  };
}

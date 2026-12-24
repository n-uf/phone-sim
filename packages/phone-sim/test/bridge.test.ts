// @vitest-environment happy-dom
// The bridge on stand-ins for framed windows, one document after another: what is told to the page and taken back, whose
// Escape it is, which links leave, and the words the frame waits for. Loading itself is the browser spec's.
import { Window as OtherWindow } from "happy-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectPage, type PageBridge, type PageBridgeOptions } from "../src/bridge.js";
import { definePhoneSimElement, type PhoneSimElement } from "../src/element.js";

definePhoneSimElement();

const open: PageBridge[] = [];
afterEach(() => {
  for (const bridge of open.splice(0)) bridge.destroy();
  document.body.innerHTML = "";
  vi.useRealTimers();
});

/** A framed page with a document that is ready. */
function framed(url = "https://phone.test/page", body = ""): Window & typeof globalThis {
  const win = new OtherWindow({ url });
  win.document.body.innerHTML = body;
  Object.defineProperty(win.document, "readyState", { value: "complete", configurable: true });
  return win as unknown as Window & typeof globalThis;
}

interface Scene {
  readonly phone: PhoneSimElement;
  readonly iframe: HTMLIFrameElement;
  readonly bridge: PageBridge;
  /** Shows another page, `null` for one of another origin. */
  show(page: (Window & typeof globalThis) | null): void;
}

function scene(page: (Window & typeof globalThis) | null, options: PageBridgeOptions = {}, wait = ""): Scene {
  document.body.innerHTML = `<phone-sim preset="iphone-18-pro" viewport-fit="cover" ${wait}></phone-sim>`;
  const phone = document.querySelector("phone-sim") as unknown as PhoneSimElement;
  const iframe = document.createElement("iframe");
  let now = page;
  Object.defineProperty(iframe, "contentWindow", { get: () => now ?? {} });
  Object.defineProperty(iframe, "contentDocument", { get: () => now?.document ?? null });
  iframe.setAttribute("srcdoc", "");
  phone.append(iframe);
  const bridge = connectPage(iframe, phone, options);
  open.push(bridge);
  return {
    phone,
    iframe,
    bridge,
    show(next) {
      const last = now;
      now = next;
      last?.dispatchEvent(new last.Event("pagehide"));
      iframe.dispatchEvent(new Event("load"));
    },
  };
}
const press = (page: Window & typeof globalThis, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new page.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, ...init });
  page.document.body.dispatchEvent(event);
  return event;
};
const names = (page: Window): string[] => [...page.document.documentElement.attributes].map(({ name }) => name).filter((name) => name.startsWith("data-phone-sim"));

describe("the page", () => {
  it("is given once per document and let go once", () => {
    const seen: string[] = [];
    const [one, two, three] = ["page", "two", "two"].map((name) => framed(`https://phone.test/${name}`));
    const { bridge, show } = scene(one, {
      onPage: (page) => {
        seen.push(page.location.pathname);
        return () => seen.push(`${page.location.pathname} gone`);
      },
    });
    expect([bridge.state, bridge.page === one]).toEqual(["ready", true]);
    show(two);
    show(three); // reloaded
    expect(seen).toEqual(["/page", "/page gone", "/two", "/two gone", "/two"]);
    bridge.destroy();
    bridge.destroy();
    expect(seen).toHaveLength(6);
    expect(bridge.page).toBeNull();
  });

  it("that keeps its own end to itself is let go when the next one is found", () => {
    const [one, two] = [framed(), framed("https://phone.test/two")];
    // Before any listener of the bridge's.
    one.addEventListener("pagehide", (event) => event.stopImmediatePropagation(), true);
    const seen: string[] = [];
    const { bridge, show } = scene(one, {
      onPage: (page) => {
        seen.push(page.location.pathname);
        return () => seen.push(`${page.location.pathname} gone`);
      },
    });
    show(two);
    expect([seen, bridge.state, bridge.page === two]).toEqual([["/page", "/page gone", "/two"], "ready", true]);
  });

  it("of another origin is foreign, and nothing throws", () => {
    const onPage = vi.fn();
    const { bridge, show } = scene(null, { onPage, wait: true });
    expect(bridge.state).toBe("foreign");
    show(framed());
    expect([bridge.state, onPage.mock.calls.length]).toEqual(["ready", 1]);
    show(null);
    expect([bridge.state, bridge.page]).toEqual(["foreign", null]);
  });

  it("that never comes is given up after 10 s, told once, and still taken when it comes later", () => {
    vi.useFakeTimers();
    const [onPage, onLost] = [vi.fn(), vi.fn()];
    const { bridge, phone, show } = scene(framed("about:blank"), { onPage, onLost, wait: true });
    vi.advanceTimersByTime(9900);
    expect([bridge.state, onLost.mock.calls.length, phone.hasAttribute("data-phone-sim-wait")]).toEqual(["loading", 0, true]);
    vi.advanceTimersByTime(200);
    expect([bridge.state, onLost.mock.calls.length, phone.hasAttribute("data-phone-sim-wait"), vi.getTimerCount()]).toEqual(["foreign", 1, false, 0]);
    vi.advanceTimersByTime(60_000);
    show(framed());
    expect([bridge.state, onPage.mock.calls.length, onLost.mock.calls.length]).toEqual(["ready", 1, 1]);
    show(null);
    show(null);
    expect([bridge.state, onLost.mock.calls.length]).toEqual(["foreign", 2]);
  });

  it("another address after a lost one is waited for, and lost again if it fails too", async () => {
    const [onPage, onLost] = [vi.fn(), vi.fn()];
    const { bridge, iframe, show } = scene(null, { onPage, onLost });
    const turn = () => new Promise((next) => setTimeout(next, 5));
    for (const lost of [1, 2]) {
      expect([bridge.state, onLost.mock.calls.length]).toEqual(["foreign", lost]);
      for (const address of ["a", "b"]) {
        // This test's browser would load it at once, and say so.
        iframe.dispatchEvent = () => true;
        iframe.setAttribute("srcdoc", address);
        await turn();
        delete (iframe as Partial<HTMLIFrameElement>).dispatchEvent;
        expect(bridge.state).toBe("loading");
      }
      show(null);
    }
    show(framed());
    expect([bridge.state, onPage.mock.calls.length, onLost.mock.calls.length]).toEqual(["ready", 1, 3]);
  });

  it("is not ready while its module scripts are still to run", () => {
    const page = framed();
    let state = "interactive";
    Object.defineProperty(page.document, "readyState", { get: () => state });
    let end = 0;
    Object.defineProperty(page.performance, "timing", { get: () => ({ domContentLoadedEventEnd: end }), configurable: true });
    const [onPage, onLost] = [vi.fn(), vi.fn()];
    vi.useFakeTimers();
    const { bridge } = scene(page, { onPage, onLost });
    expect([bridge.state, onPage.mock.calls.length]).toEqual(["loading", 0]);
    // One that never gets there is lost too.
    vi.advanceTimersByTime(10_001);
    expect([bridge.state, onLost.mock.calls.length, vi.getTimerCount()]).toEqual(["foreign", 1, 0]);
    end = 1;
    expect(scene(page).bridge.state).toBe("ready");
    page.document.dispatchEvent(new page.Event("DOMContentLoaded"));
    state = "complete";
    page.dispatchEvent(new page.Event("load"));
    expect([bridge.state, onPage.mock.calls.length]).toEqual(["ready", 1]);
  });

  it("may destroy the bridge from inside onPage", () => {
    const gone = vi.fn();
    const page = framed();
    const mine: { bridge?: PageBridge } = {};
    const { bridge, show } = scene(null, {
      onPage: () => {
        mine.bridge?.destroy();
        return gone;
      },
    });
    mine.bridge = bridge;
    show(page);
    expect(gone).toHaveBeenCalledTimes(1);
    expect(names(page)).toEqual([]);
  });
});

describe("the mirror", () => {
  it("writes what the root has, follows it, and takes it back", () => {
    const page = framed();
    const heard: string[] = [];
    for (const type of ["phone-sim-change", "phone-sim-shape", "phone-sim-keyboard"]) page.addEventListener(type, (event) => heard.push(`${type} ${JSON.stringify((event as CustomEvent).detail)}`));
    const { phone, bridge } = scene(page);
    const html = page.document.documentElement;
    expect(html.style.getPropertyValue("--phone-sim-safe-top")).toBe("62px");
    phone.setAttribute("orientation", "landscape");
    expect([html.getAttribute("data-phone-sim-orientation"), html.style.getPropertyValue("--phone-sim-safe-left")]).toEqual(["landscape", "62px"]);
    phone.dispatchEvent(new CustomEvent("phone-sim-keyboard", { bubbles: true, detail: { open: true, height: 9 } }));
    // A phone inside the phone speaks for itself.
    phone.firstElementChild?.dispatchEvent(new CustomEvent("phone-sim-keyboard", { bubbles: true, detail: { open: true, height: 1 } }));
    expect(heard).toHaveLength(2);
    expect(heard[1]).toBe('phone-sim-keyboard {"open":true,"height":9}');
    bridge.destroy();
    expect([names(page), html.style.length]).toEqual([[], 0]);
  });
});

describe("Escape", () => {
  it("is the page's, then an open keyboard's, then the site's; never a held or composing one", async () => {
    const page = framed();
    const onEscape = vi.fn();
    const { phone } = scene(page, { onEscape });
    const turn = () => new Promise((next) => setTimeout(next, 5));
    press(page);
    await turn();
    expect(onEscape).toHaveBeenCalledTimes(1);
    press(page, { repeat: true });
    press(page, { isComposing: true });
    const keys = document.createElement("div");
    keys.setAttribute("data-phone-sim-keyboard", "");
    keys.setAttribute("data-open", "");
    phone.append(keys);
    press(page);
    keys.remove();
    page.addEventListener("keydown", (event) => event.preventDefault());
    press(page);
    await turn();
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it("is nobody's while the frame is off", async () => {
    const page = framed();
    const onEscape = vi.fn();
    const { phone } = scene(page, { onEscape });
    phone.setAttribute("active", "false");
    press(page);
    await new Promise((next) => setTimeout(next, 5));
    expect(onEscape).not.toHaveBeenCalled();
  });
});

describe("links", () => {
  // `httpx:` is an app's own. A `download` from another origin is no download to a browser: it would load in the frame.
  const LINKS = `<a id="far" href="https://far.test/a">x</a><a id="self" target="_SELF" href="https://far.test/self"><b>x</b></a><a id="get" download href="https://far.test/get">x</a><a id="near" href="/b">x</a><a id="tab" target="_blank" href="https://far.test/a">x</a><a id="top" target="_top" href="https://far.test/top">x</a><a id="parent" target="_parent" href="https://far.test/parent">x</a><a id="app" href="httpx://far.test/a">x</a><a id="mail" href="mailto:a@b.test">x</a><a id="none">x</a><a id="bad" href="https://[">x</a>`;
  it("to another origin are told and not followed; all others are the browser's", () => {
    const page = framed("https://phone.test/page", LINKS);
    Object.defineProperty(page, "origin", { value: "https://phone.test" });
    const onLeave = vi.fn();
    scene(page, { onLeave });
    // The browser of this test must not follow any of them.
    const stopped: Record<string, boolean> = {};
    page.addEventListener("click", (event) => {
      stopped[((event.target as Element).closest("a") as Element).id] = event.defaultPrevented;
      event.preventDefault();
    });
    const click = (el: Element, init: MouseEventInit = {}): void => void el.dispatchEvent(new page.MouseEvent("click", { bubbles: true, cancelable: true, composed: true, ...init }));
    for (const el of page.document.querySelectorAll("a")) click(el.firstElementChild ?? el);
    expect(stopped).toEqual({ far: true, self: true, get: true, near: false, tab: false, top: false, parent: false, mail: false, app: false, none: false, bad: false });
    expect(onLeave.mock.calls).toEqual([["https://far.test/a"], ["https://far.test/self"], ["https://far.test/get"]]);
    click(page.document.getElementById("far") as Element, { metaKey: true });
    expect(onLeave).toHaveBeenCalledTimes(3);
  });
});

describe("a fade of the page's own", () => {
  /** A page that can fade, and what became of its fades. */
  const fading = () => {
    const page = framed();
    const skipped: string[] = [];
    /** As in a browser, one that is skipped rejects `ready`; an error nobody catches fails this file. */
    const fade = (name: string) => {
      let reject = (_: Error): void => {};
      const ready = new Promise<void>((_, no) => (reject = no));
      return { ready, skipTransition: () => (skipped.push(name), reject(new Error(name))) };
    };
    const start = vi.fn((change: () => void) => {
      change();
      return fade("script");
    });
    Object.defineProperty(Object.getPrototypeOf(page.document), "startViewTransition", { value: start, configurable: true, writable: true });
    const swap = (): void => {
      const event = new page.Event("pageswap");
      Object.defineProperty(event, "viewTransition", { value: fade("link") });
      page.dispatchEvent(event);
    };
    return { page, skipped, start, swap };
  };

  it("is skipped in Firefox while the phone has its 3D body, and nowhere else", () => {
    for (const [firefox, weight] of [[true, "3d"], [true, "light"], [false, "3d"]] as const) {
      if (firefox) vi.stubGlobal("mozInnerScreenX", 0);
      const { page, skipped, swap } = fading();
      const { phone } = scene(page);
      phone.setAttribute("data-phone-sim-weight", weight);
      const change = vi.fn();
      page.document.startViewTransition(change);
      swap();
      expect([firefox, weight, change.mock.calls.length, skipped]).toEqual([firefox, weight, 1, firefox && weight === "3d" ? ["script", "link"] : []]);
      vi.unstubAllGlobals();
    }
  });

  it("is the page's again after destroy()", () => {
    vi.stubGlobal("mozInnerScreenX", 0);
    const { page, start } = fading();
    const { bridge } = scene(page);
    expect(page.document.startViewTransition).not.toBe(start);
    bridge.destroy();
    expect([page.document.startViewTransition === (start as unknown), Object.hasOwn(page.document, "startViewTransition")]).toEqual([true, false]);
    vi.unstubAllGlobals();
  });
});

describe("waiting", () => {
  const words = (phone: Element): string | null => phone.getAttribute("data-phone-sim-wait");
  it("adds a word of its own and takes only that away", () => {
    vi.useFakeTimers();
    const { phone, bridge, iframe } = scene(framed(), { wait: 300 }, 'data-phone-sim-wait="other"');
    expect(words(phone)).toMatch(/^other bridge-\d+$/);
    iframe.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(290);
    expect(words(phone)).toMatch(/bridge/);
    vi.advanceTimersByTime(20);
    expect(words(phone)).toBe("other");
    phone.removeAttribute("data-phone-sim-wait");
    bridge.destroy();
    expect(words(phone)).toBeNull();
  });

  it("shows a page that the browser brings back, which says neither that it is ready nor that it loads", () => {
    const page = framed();
    const onPage = vi.fn();
    const { phone, bridge, iframe } = scene(page, { onPage, wait: true });
    iframe.dispatchEvent(new Event("load"));
    page.dispatchEvent(new page.Event("pagehide"));
    expect([bridge.state, words(phone)]).toEqual(["loading", expect.stringMatching(/bridge/)]);
    const shown = new page.Event("pageshow");
    Object.defineProperty(shown, "persisted", { value: true });
    page.dispatchEvent(shown);
    expect([bridge.state, onPage.mock.calls.length, words(phone)]).toEqual(["ready", 2, null]);
  });

  it("leaves nothing hidden and nothing to come when the page's own end destroys the bridge", () => {
    for (const next of ["another", "foreign", "none"]) {
      vi.useFakeTimers();
      const onLost = vi.fn();
      const onPage = vi.fn(() => () => mine.bridge?.destroy());
      const mine: { bridge?: PageBridge } = {};
      const page = framed();
      const { phone, bridge, iframe, show } = scene(page, { onPage, onLost, wait: true });
      mine.bridge = bridge;
      iframe.dispatchEvent(new Event("load"));
      if (next === "none") page.dispatchEvent(new page.Event("pagehide"));
      else {
        // One that stops its own `pagehide`: the bridge learns of it by the next page's load.
        page.addEventListener("pagehide", (event) => event.stopImmediatePropagation(), true);
        show(next === "another" ? framed() : null);
      }
      expect([next, words(phone), onPage.mock.calls.length]).toEqual([next, null, 1]);
      vi.advanceTimersByTime(30_000);
      expect([next, words(phone), onLost.mock.calls.length, vi.getTimerCount()]).toEqual([next, null, 0, 0]);
    }
  });

  it("not for a page that is ready, nor one of another origin, nor without being asked", () => {
    const ready = framed();
    ready.document.documentElement.setAttribute("data-phone-sim-ready", "");
    expect(words(scene(ready, { wait: true }).phone)).toBeNull();
    expect(words(scene(null, { wait: true }).phone)).toBeNull();
    expect(words(scene(framed()).phone)).toBeNull();
  });
});

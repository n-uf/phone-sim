// `attachKeyboard`: when the keyboard is there, how high it is, and what its keys do. It lies in the frame's own layer for
// later entries, on the glass in the light frame and in 3D, and never touches the page's markup.
import { focusedIn, takesText, wantsCapital, type Field } from "./fields.js";
import { drawKeys, kindOf, PAGES, WORDS, type KeyboardWords } from "./keys.js";
import { createPush } from "./push.js";
import { hushOwn, send, strike } from "./typing.js";

export interface PhoneKeyboardOptions {
  /**
   * `"pan"` (the default) moves the page up with the keys, so the field stays in sight: by scrolling it, and by
   * shifting it under the glass where that is not enough. `"none"` leaves it where it is.
   */
  readonly push?: "pan" | "none";
  /** Other words for the keys. */
  readonly words?: Partial<KeyboardWords>;
}

/** The `detail` of `phone-sim-keyboard`, which the frame fires (it bubbles) when the keyboard comes, goes or has a new height. */
export interface KeyboardState {
  readonly open: boolean;
  /** How much of the glass it covers, from the bottom of the page's part, in CSS px; 0 while it is away. */
  readonly height: number;
}

declare global {
  interface HTMLElementEventMap {
    "phone-sim-keyboard": CustomEvent<KeyboardState>;
  }
}

export interface PhoneKeyboard {
  /**
   * Opens for the fields of a page: a framed window of the same origin, or an element in the frame. Returns what ends it.
   * One page at a time: another one ends the last. A window is let go when its page is left, so watch the next one again.
   */
  watch(page: Window | HTMLElement): () => void;
  readonly state: KeyboardState;
  /** Puts it down and leaves the focus in the field; the next press in the field brings it back. */
  hide(): void;
  /** The keyboard's own element. */
  readonly root: HTMLElement;
  /** Takes everything back. May be called twice. */
  destroy(): void;
}

const HEIGHT = "--phone-sim-keyboard-height";

export function attachKeyboard(frame: HTMLElement, options: PhoneKeyboardOptions = {}): PhoneKeyboard {
  const words = { ...WORDS, ...options.words };
  const life = new AbortController();
  const root = document.createElement("div");
  const { dataset } = root;
  root.setAttribute("data-phone-sim-keyboard", "");
  root.setAttribute("data-phone-sim-keep", "");
  root.setAttribute("aria-hidden", "true");
  const push = createPush(frame, root);

  /** What is watched: the page's `<iframe>` or an element in the frame, and where its focus and the height are told. */
  let host: Element = frame;
  let iframe: HTMLElement | null = null;
  let scope: DocumentOrShadowRoot = document;
  let tells: HTMLElement = frame;
  /** Ends the watch there is; `null` while nothing is watched, and then nothing opens. */
  let unwatch: (() => void) | null = null;

  let state: KeyboardState = { open: false, height: 0 };
  /** The field the keys are for, and what lets go of it. */
  let field: Field | null = null;
  /**
   * The last one, whether it was edited since the page last heard a `change` of it, and whether that was from here: then the
   * browser's own is still due. Never what is in it, which may be a password.
   */
  let last: Field | null = null;
  let edited = false;
  let said = false;
  /** What listens for the browser's `change` in the last field. */
  let heeds = new AbortController();
  let letGo = (): void => {};
  /** The field the keyboard was put down for. */
  let rests: Element | null = null;
  /** The last press in the page was one of a real finger or pen: such a device brings its own keyboard. */
  let finger = false;
  let composing = false;
  let tapped = 0;

  const drawn = (): boolean => frame.getAttribute("data-phone-sim") === "active";
  /** A length the frame has or is on its way to: its own style says so before the layout does. */
  const px = (name: string): number => Number.parseFloat(frame.style.getPropertyValue(`--phone-sim-${name}`)) || 0;
  const tell = (open: boolean, height: number): void => {
    if (open === state.open && height === state.height) return;
    state = { open, height };
    frame.dispatchEvent(new CustomEvent("phone-sim-keyboard", { bubbles: true, detail: state }));
  };

  /** The box the last push was made for. */
  let box = "";
  /** Takes the height the glass has room for, and brings the field above it. */
  const fit = (glass = frame.clientHeight): void => {
    if (!field) return;
    const now = [glass, frame.clientWidth, host.clientWidth, host.clientHeight].join();
    const anew = now !== box;
    box = now;
    const bottom = px("beside-bottom");
    const band = px("safe-bottom") + px("pad-bottom") - bottom;
    const half = glass - px("beside-top") - bottom;
    // Four rows of 57 px and what is around them; before that is more than its share, or leaves less than 120 px, the rows get lower.
    const height = Math.round(Math.max(0, Math.min(238 + band, half * 0.47, half - 120)));
    root.style.cssText = `--_height:${height}px;--_band:${band}px`;
    tells.style.setProperty(HEIGHT, `${height}px`);
    // The page may go up until its own end lies on the keys, however near to that its field is.
    if (options.push !== "none") push.make(field, iframe, px("safe-top") + px("pad-top"), glass - bottom - height, height + bottom - px("pad-bottom"), anew);
    tell(true, height);
  };

  /* ---------- the keys ---------- */
  /** `""`, `"once"` or `"lock"`. */
  const shift = (next: string): void => void (dataset.caps = next);
  const draw = (page: string): void => {
    const { form, localName, type } = field as Field;
    // Not every browser has the property for it: WebKit on Linux hasn't.
    const word = /^(enter|done|go|next|previous|search|send)$/.exec((field as Field).getAttribute("enterkeyhint")?.toLowerCase() ?? "")?.[0] ?? (localName !== "input" ? "enter" : type === "search" ? type : form ? "go" : "done");
    drawKeys(root, page, dataset.kind ?? "", (dataset.enter = word === "enter" ? "return" : word), words);
  };
  const capital = (): void => shift(dataset.page === "letters" && wantsCapital(field as Field) ? "once" : "");
  /** The field's own keys, first page. */
  const dress = (): void => {
    const kind = kindOf(field as Field);
    const secret = String(field?.type === "password");
    if (dataset.kind === kind && dataset.secret === secret) return;
    dataset.kind = kind;
    dataset.secret = secret;
    draw(kind[0] === "#" ? "pad" : "letters");
    capital();
  };
  const change = (): void => {
    if (!field || !edited) return;
    edited = false;
    said = true;
    send(field, "Event", "change", { composed: false, cancelable: false });
  };
  const type = (name: string): void => {
    if (!field || composing) return;
    const { caps, page } = dataset;
    if (name === "shift") {
      const now = performance.now();
      shift(caps === "once" && now - tapped < 320 ? "lock" : caps ? "" : "once");
      tapped = now;
    } else if (name in PAGES) draw(name);
    else {
      const mine = field;
      strike(mine, caps && page === "letters" && !name[1] ? name.toUpperCase() : name, dataset.enter === "done", change);
      if (field !== mine) return; // the page has taken the focus away
      if (name === " " && page !== "pad") draw("letters");
      if (caps !== "lock") capital();
    }
  };

  /** The key under the pointer. */
  let down: HTMLElement | null = null;
  let again = 0;
  const isChar = (key: HTMLElement): boolean => /char|digit/.test(key.dataset.phoneSimKey ?? "");
  const light = (key: HTMLElement | null | undefined, on: boolean): void => {
    if (key && (dataset.secret === "false" || !isChar(key))) key.toggleAttribute("data-down", on);
  };
  const hold = (key: HTMLElement | null): void => {
    if (key === down) return;
    light(down, false);
    light((down = key), true);
  };
  /** How many presses have ended. */
  let lifted = 0;
  const lift = (types: boolean): void => {
    lifted += 1;
    clearTimeout(again);
    const name = down?.dataset.k;
    hold(null);
    if (types && name && name !== "back") type(name);
  };
  const erase = (next: number): void => {
    const mine = lifted;
    type("back");
    // The page may have ended the press when it heard of the key.
    if (mine === lifted) again = window.setTimeout(erase, next, 70);
  };
  const on = <K extends keyof HTMLElementEventMap>(name: K, run: (event: HTMLElementEventMap[K]) => void): void => root.addEventListener(name, run, { signal: life.signal });
  // The keys never take the focus from the field.
  on("mousedown", (event) => event.preventDefault());
  on("pointerdown", (event) => {
    const key = (event.target as Element).closest<HTMLElement>("[data-k]");
    if (!key || event.button > 0) return;
    // A second finger lets the first one's letter go.
    lift(true);
    if (!state.open) return; // that letter has put the keys away
    if (event.isTrusted) root.setPointerCapture(event.pointerId);
    hold(key);
    if (key.dataset.k === "back") erase(420);
  });
  on("pointermove", (event) => {
    if (!down || !isChar(down)) return;
    const under = (root.getRootNode() as Document).elementFromPoint(event.clientX, event.clientY);
    const key = root.contains(under) ? (under as Element).closest<HTMLElement>("[data-k]") : null;
    // Off the keyboard the finger holds none; on one that types nothing, the last one.
    if (key ? isChar(key) : !root.contains(under)) hold(key);
  });
  on("pointerup", () => lift(true));
  on("pointercancel", () => lift(false));

  /* ---------- opening and closing ---------- */
  /** `gone`: the page or the field is no longer there, so nothing is pushed back. */
  const close = (gone = false): void => {
    if (!state.open) return;
    lift(false);
    letGo();
    field = null;
    const told = tells;
    push.back(gone, () => told.style.removeProperty(HEIGHT));
    root.removeAttribute("data-open");
    tell(false, 0);
  };
  const hide = (): void => {
    rests = field;
    close();
  };
  /** The field may have gone, or become another kind. */
  const check = (): void => {
    if (!field?.isConnected || !takesText(field) || !field.getClientRects().length) close(true);
    else dress();
  };
  const open = (el: Field): void => {
    lift(false);
    letGo();
    field = last = el;
    if (el !== rests) {
      edited = said = false;
      heeds.abort();
      heeds = new AbortController();
      // The browser tells of a change when the field is left, and only within its shadow root. What came from here already, the
      // page doesn't hear again.
      el.getRootNode().addEventListener("change", (event) => {
        if (!event.isTrusted || event.target !== el) return;
        if (said && !edited) event.stopImmediatePropagation();
        edited = said = false;
      }, { capture: true, signal: heeds.signal });
    }
    rests = null;
    const ends = new AbortController();
    const changes = new MutationObserver(check);
    // Inside a shadow root the focus goes from field to field without a word to the page outside.
    for (let node = el.getRootNode() as ShadowRoot | undefined; node; node = node.host?.getRootNode() as ShadowRoot | undefined) {
      changes.observe(node, { subtree: true, childList: true, attributeFilter: ["disabled", "readonly", "type", "inputmode", "contenteditable"] });
      node.addEventListener("focusin", soon, { signal: ends.signal });
    }
    // A field that has left has no size, and one that grows needs more room. The frame glides to a new box: the push is made
    // for where it goes, and looked at again once it stands.
    let still = 0;
    const sizes = new ResizeObserver(() => {
      check();
      clearTimeout(still);
      still = window.setTimeout(fit, 100);
    });
    for (const one of [el, host, frame]) sizes.observe(one);
    letGo = () => {
      ends.abort();
      changes.disconnect();
      sizes.disconnect();
      clearTimeout(still);
    };
    frame.querySelector(":scope > [data-phone-sim-layer]")?.append(root);
    delete dataset.kind; // the next field may ask for other capitals and another word
    dress();
    fit();
    if (field !== el) return; // who heard that it opens has put it down
    void root.offsetHeight; // where it slides from
    root.setAttribute("data-open", "");
  };
  /** Looks where the focus is; `press`: somebody has just pressed there. */
  const look = (press = false): void => {
    const el = iframe || host.contains(scope.activeElement) ? focusedIn(scope) : null;
    if (!unwatch || !takesText(el) || finger ||!drawn() || !frame.contains(host) || !matchMedia("(any-pointer: fine)").matches) {
      rests = null;
      close();
    } else if (el !== field && (press || el !== rests)) open(el);
  };
  /** The focus is on its way: a moment later it has arrived. */
  const soon = (): void => void setTimeout(look, 0);

  const watch = (page: Window | HTMLElement): (() => void) => {
    const ends = new AbortController();
    const { signal } = ends;
    const drop = (gone = false): void => {
      if (signal.aborted || unwatch !== end) return;
      ends.abort();
      heeds.abort();
      unwatch = null;
      close(gone);
      if (unwatch) return; // who heard that it closed has begun another watch
      iframe = field = last = rests = null;
      scope = document;
      host = tells = frame;
    };
    const end = (): void => drop();
    let from: EventTarget = page;
    let view = window;
    try {
      const { document: doc } = page as Window;
      if (!life.signal.aborted) unwatch?.();
      // Who heard of that end may have destroyed the keyboard, or begun a watch of their own, which is then the last one.
      if (life.signal.aborted || unwatch) return end;
      iframe = doc ? ((page as Window).frameElement as HTMLElement | null) : null;
      host = iframe ?? (doc ? frame : (page as HTMLElement));
      if (iframe) view = page as Window & typeof globalThis;
      else from = host;
      scope = iframe ? doc : (host.getRootNode() as Document);
      tells = iframe ? doc.documentElement : frame;
    } catch {
      return end; // a page of another origin
    }
    push.end();
    unwatch = end;
    finger = composing = false;
    const hear = (name: string, run: (event: never) => void): void => from.addEventListener(name, run as (event: Event) => void, { capture: true, passive: true, signal });
    hear("focusin", () => look());
    hear("focusout", soon);
    hear("pointerdown", (event: PointerEvent) => {
      if (!event.isTrusted) return;
      push.yield();
      // `./touch` relabels the mouse's own events; the browser's word is under it.
      finger = Reflect.get(view.PointerEvent.prototype, "pointerType", event) !== "mouse";
    });
    hear("click", (event: Event) => event.composedPath().includes(focusedIn(scope) as Element) && look(true));
    hear("wheel", push.yield);
    hear("input", (event: Event) => {
      if (event.composedPath()[0] === last) edited = true;
      fit();
    });
    hear("compositionstart", () => (composing = true));
    hear("compositionend", () => (composing = false));
    hear("keydown", (event: KeyboardEvent) => {
      const { isTrusted, key } = event;
      if (isTrusted) finger = false;
      if (/^(Page|Home|End|ArrowUp|ArrowDown)/.test(key)) push.yield();
      if (!state.open || event.isComposing || event.keyCode === 229) return;
      if (key === "Escape") {
        // The page first: whether it used the key is known when everybody has heard it. Held down it is one press.
        if (!event.repeat) {
          setTimeout(() => {
            if (event.defaultPrevented || signal.aborted) return;
            event.preventDefault();
            hide();
          }, 0);
        }
      } else if (isTrusted && !event.ctrlKey && !event.metaKey) {
        // The real key lights the one on the glass.
        const name = key === "Backspace" ? "back" : key.toLowerCase();
        const lit = root.querySelector<HTMLElement>(`[data-k="${CSS.escape(name)}"]`);
        light(lit, true);
        setTimeout(() => lit !== down && light(lit, false), 130);
      }
    });
    view.addEventListener("beforeinput", hushOwn, { capture: true, signal });
    if (iframe) view.addEventListener("pagehide", () => drop(true), { capture: true, signal });
    look();
    return end;
  };

  for (const name of ["phone-sim-change", "phone-sim-shape"]) {
    frame.addEventListener(name, (event) => {
      if (event.target !== frame) return;
      if (!drawn()) close(true);
      else if (!state.open) soon();
      else {
        const { height, weight } = (event as CustomEvent<{ readonly height: number; readonly weight?: string }>).detail;
        // In 3D the page takes its new shape a moment later: `phone-sim-shape` says when, and the box itself.
        if (weight !== "3d") fit(height - 2 * px("bezel"));
      }
    }, { signal: life.signal });
  }

  return {
    watch,
    get state() {
      return state;
    },
    hide,
    root,
    destroy() {
      life.abort();
      unwatch?.();
      push.end();
      root.remove();
    },
  };
}

// Stands in for `@n-uf/phone-sim/keyboard` (see ../parts.ts): the phone's on-screen keyboard over a framed page, and the
// push it gives the page. It lies in the frame's own layer for later entries, so it turns with the phone and never touches
// the page's markup. A key types where the caret is, through the browser's own editing.
import { addStyle } from "../style";
import css from "./keyboard.css?inline";

addStyle(css);

export interface KeyboardState {
  readonly open: boolean;
  /** How much of the glass it covers, from the bottom, in CSS px; 0 while it is away. */
  readonly height: number;
}
export interface PhoneKeyboard {
  /** Opens for the fields of a framed window of the same origin. Returns what ends it. */
  watch(page: Window): () => void;
  readonly state: KeyboardState;
  /** Puts it down and leaves the focus in the field; the next press in the field brings it back. */
  hide(): void;
  readonly root: HTMLElement;
  destroy(): void;
}

type Field = HTMLInputElement | HTMLTextAreaElement;
type Page = "letters" | "numbers" | "symbols" | "pad";
const ROWS: Readonly<Record<Page, readonly string[]>> = {
  letters: ["qwertyuiop", "asdfghjkl", "zxcvbnm"],
  numbers: ["1234567890", "-/:;()$&@\"", ".,?!'"],
  symbols: ["[]{}#%^*+=", "_\\|~<>€£¥•", ".,?!'"],
  pad: ["123", "456", "789"],
};
/** The first page of a field's `inputmode` or type, and the extra keys beside the space bar. */
const TEXT: readonly [Page, string] = ["letters", ""];
const KINDS: Readonly<Record<string, readonly [Page, string] | undefined>> = { email: ["letters", "@."], url: ["letters", "/."], numeric: ["pad", ""], decimal: ["pad", "."], number: ["pad", "."], tel: ["pad", "+"] };
const WORDS: Readonly<Record<string, string | undefined>> = { enter: "return", done: "done", go: "go", next: "next", previous: "previous", search: "search", send: "send" };
const TYPES = /^(text|search|email|url|tel|password|number)$/;
const ICONS = {
  shift: '<svg viewBox="0 0 24 24"><path d="M12 4 4 12.5h4.4V19h7.2v-6.5H20z"/></svg>',
  back: '<svg viewBox="0 0 28 24"><path d="M9.5 5H24a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9.5L2.5 12z"/><path d="m13.5 9 6 6m0-6-6 6"/></svg>',
};
const HEIGHT = "--phone-sim-keyboard-height";
const TIME = 420;
const ease = (t: number): number => 1 - (1 - t) ** 3.2;

const takesText = (el: Element | null): el is Field =>
  el !== null && (el.matches("textarea") || (el.matches("input") && TYPES.test((el as HTMLInputElement).type))) && !el.matches("[readonly], :disabled, [inputmode='none']");

export function attachKeyboard(frame: HTMLElement): PhoneKeyboard {
  const life = new AbortController();
  const root = document.createElement("div");
  root.setAttribute("data-phone-sim-keyboard", "");
  root.setAttribute("data-phone-sim-keep", "");
  root.setAttribute("aria-hidden", "true");
  frame.querySelector("[data-phone-sim-layer]")?.append(root);

  let state: KeyboardState = { open: false, height: 0 };
  let view: (Window & typeof globalThis) | null = null;
  let field: Field | null = null;
  let kind = TEXT;
  let page: Page = "letters";
  let shift = false;
  let lock = false;
  let tapped = 0;
  let unwatch = (): void => {};
  const tell = (open: boolean, height: number): void => {
    state = { open, height };
    frame.dispatchEvent(new CustomEvent("phone-sim-keyboard", { bubbles: true, detail: state }));
  };

  /* ---------- the keys ---------- */
  const safe = (text: string): string => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const key = (k: string, face: string, role = ""): string => `<button type="button" tabindex="-1" data-k="${safe(k)}" class="${role}">${face}</button>`;
  const draw = (): void => {
    if (field === null) return;
    const chars = (text: string): string => [...text].map((c) => key(c, safe(shift && page === "letters" ? c.toUpperCase() : c), "char")).join("");
    const row = (keys: string, role = ""): string => `<div class="${role}">${keys}</div>`;
    const word = WORDS[field.enterKeyHint] ?? (field.type === "search" ? "search" : field.matches("textarea") ? "return" : "done");
    const [first, second, third] = ROWS[page];
    root.dataset.page = page;
    root.dataset.caps = lock ? "lock" : shift ? "once" : "";
    root.innerHTML = `${
      page === "pad"
        ? `${ROWS.pad.map((r) => row(chars(r))).join("")}${row(`${kind[1] ? key(kind[1], kind[1], "fn") : key("done", word, "fn")}${key("0", "0", "char")}${key("back", ICONS.back, "fn")}`)}`
        : `${row(chars(first))}${row(chars(second), page === "letters" ? "in" : "")}${row(
            `${page === "letters" ? key("shift", ICONS.shift, "fn side") : key(page === "numbers" ? "symbols" : "numbers", page === "numbers" ? "#+=" : "123", "fn side")}<span>${chars(third)}</span>${key("back", ICONS.back, "fn side")}`,
          )}${row(`${key(page === "letters" ? "numbers" : "letters", page === "letters" ? "123" : "ABC", "fn low")}${[...kind[1]].map((c) => key(c, c, "fn one")).join("")}${key(" ", "space", "space")}${key("done", word, "fn low go")}`)}`
    }<i></i>`;
  };
  /** New keys only once the tap that asked for them is over: a key that leaves the page under the finger takes the focus along. */
  const redraw = (): void => void setTimeout(() => state.open && draw(), 0);

  /* ---------- typing ---------- */
  const strike = (name: string, type: "keydown" | "keyup"): boolean =>
    view === null || field === null || field.dispatchEvent(new view.KeyboardEvent(type, { key: name, bubbles: true, cancelable: true, composed: true }));
  const type = (k: string): void => {
    if (field === null || view === null) return;
    if (k === "shift") {
      const now = performance.now();
      if (shift && !lock && now - tapped < 320) lock = true;
      else {
        shift = !shift;
        lock = false;
      }
      tapped = now;
      return redraw();
    }
    if (k in ROWS) {
      page = k as Page;
      return redraw();
    }
    if (k === "done") return enter();
    const erases = k === "back";
    const text = shift && page === "letters" ? k.toUpperCase() : k;
    const name = erases ? "Backspace" : text;
    if (strike(name, "keydown")) view.document.execCommand(erases ? "delete" : "insertText", false, erases ? undefined : text);
    strike(name, "keyup");
    if (shift && !lock && !erases) {
      shift = false;
      redraw();
    }
    if (k === " " && page !== "letters" && page !== "pad") {
      page = "letters";
      redraw();
    }
  };
  const enter = (): void => {
    if (!strike("Enter", "keydown") || field === null) return;
    if (field.matches("textarea")) return void view?.document.execCommand("insertLineBreak");
    const { form } = field;
    field.blur();
    form?.requestSubmit();
  };

  // The keys never take the focus from the field. A letter is typed when the finger lifts, and may slide to its neighbour.
  let down: HTMLElement | null = null;
  let again = 0;
  const hold = (el: HTMLElement | null): void => {
    if (el === down) return;
    down?.removeAttribute("data-down");
    down = el;
    down?.setAttribute("data-down", "");
  };
  const lift = (typed: boolean): void => {
    clearTimeout(again);
    const k = down?.dataset.k;
    hold(null);
    if (typed && k !== undefined && k !== "back") type(k);
  };
  const erase = (next: number): void => {
    type("back");
    again = window.setTimeout(erase, next, 70);
  };
  const on = <K extends keyof HTMLElementEventMap>(name: K, run: (event: HTMLElementEventMap[K]) => void): void => root.addEventListener(name, run, { signal: life.signal });
  on("mousedown", (event) => event.preventDefault());
  on("pointerdown", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-k]");
    if (el === null || event.button > 0) return;
    hold(el);
    if (el.dataset.k === "back") erase(420);
  });
  on("pointermove", (event) => {
    if (down === null || !down.matches(".char")) return;
    const el = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>(".char") ?? null;
    if (el !== null && root.contains(el)) hold(el);
  });
  on("pointerup", () => lift(true));
  on("pointercancel", () => lift(false));

  /* ---------- the push: the page moves up with the keyboard, so the field stays in sight, and back when it goes ---------- */
  let push = 0;
  let moved: { from: number; to: number } | null = null;
  const glide = (to: number, done = (): void => {}): void => {
    const el = view?.document.scrollingElement;
    if (!el || view === null) return done();
    cancelAnimationFrame(push);
    const from = el.scrollTop;
    const start = performance.now();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || Math.abs(to - from) < 1) {
      el.scrollTo({ top: to, behavior: "instant" });
      return done();
    }
    const step = (now: number): void => {
      const t = Math.min(1, (now - start) / TIME);
      el.scrollTo({ top: from + (to - from) * ease(t), behavior: "instant" });
      if (t < 1) push = requestAnimationFrame(step);
      else done();
    };
    push = requestAnimationFrame(step);
  };
  const makeRoom = (): void => {
    const el = view?.document.scrollingElement;
    if (!field || !el || view === null) return;
    const html = view.document.documentElement;
    const height = root.offsetHeight;
    const box = field.getBoundingClientRect();
    const safeTop = Number.parseFloat(view.getComputedStyle(html).getPropertyValue("--phone-sim-safe-top")) || 0;
    moved ??= { from: el.scrollTop, to: 0 };
    // The room under the page is there at once, out of sight; what one sees is the scroll.
    html.style.setProperty(HEIGHT, `${height}px`);
    const over = box.bottom + 26 - (view.innerHeight - height);
    const most = box.top - safeTop - 60; // above the keys, but never under what stays at the top
    moved.to = Math.max(0, el.scrollTop + (over > 0 ? Math.min(over, Math.max(0, most)) : Math.min(0, most)));
    glide(moved.to);
    tell(true, height);
  };
  const giveBack = (): void => {
    const el = view?.document.scrollingElement;
    if (!el || view === null) return;
    const html = view.document.documentElement;
    const was = moved;
    moved = null;
    // Only as far as it was pushed; who has scrolled on since stays where they are, if that place still exists.
    const end = Math.max(0, el.scrollHeight - view.innerHeight - (Number.parseFloat(html.style.getPropertyValue(HEIGHT)) || 0));
    glide(was !== null && Math.abs(el.scrollTop - was.to) < 2 ? was.from : Math.min(el.scrollTop, end), () => html.style.removeProperty(HEIGHT));
  };

  /* ---------- opening and closing ---------- */
  const open = (el: Field): void => {
    const same = field === el && state.open;
    field = el;
    kind = KINDS[el.inputMode] ?? KINDS[el.type] ?? TEXT;
    if (!same) {
      page = kind[0];
      lock = false;
      shift = page === "letters" && el.value === "" && !/^(off|none)$/.test(el.getAttribute("autocapitalize") ?? "") && !/^(email|url|password)$/.test(el.type);
      draw();
    }
    root.setAttribute("data-open", "");
    state = { ...state, open: true };
    requestAnimationFrame(makeRoom);
  };
  const close = (): void => {
    if (!state.open) return;
    lift(false);
    field = null;
    root.removeAttribute("data-open");
    giveBack();
    tell(false, 0);
  };

  frame.addEventListener("phone-sim-shape", () => state.open && requestAnimationFrame(makeRoom), { signal: life.signal });

  return {
    watch(next) {
      unwatch();
      const ends = new AbortController();
      const { signal } = ends;
      view = next as Window & typeof globalThis;
      const doc = view.document;
      const { PointerEvent: Pointer } = view;
      /** A real finger or pen brings a keyboard of its own. */
      let finger = false;
      doc.addEventListener("pointerdown", (event) => {
        // The mouse as a finger relabels the browser's own events; the browser's word is under it.
        if (event.isTrusted) finger = Reflect.get(Pointer.prototype, "pointerType", event) !== "mouse";
      }, { capture: true, signal });
      const look = (): void => {
        const el = doc.activeElement;
        if (takesText(el) && !finger && matchMedia("(any-pointer: fine)").matches) open(el);
        else close();
      };
      doc.addEventListener("focusin", look, { signal });
      doc.addEventListener("focusout", () => setTimeout(() => !takesText(doc.activeElement) && close(), 0), { signal });
      doc.addEventListener("click", (event) => event.target === doc.activeElement && !state.open && look(), { signal });
      view.addEventListener("keydown", (event) => {
        if (!event.isTrusted) return;
        finger = false;
        if (!state.open) return;
        if (event.key === "Escape") {
          setTimeout(() => {
            if (!event.defaultPrevented) close();
          }, 0);
          return;
        }
        // A key of the real keyboard lights up the one on the glass.
        const name = { Backspace: "back", Enter: "done" }[event.key] ?? event.key.toLowerCase();
        const lit = [...root.querySelectorAll<HTMLElement>("[data-k]")].find((el) => el.dataset.k === name);
        lit?.setAttribute("data-down", "");
        setTimeout(() => lit?.removeAttribute("data-down"), 130);
      }, { capture: true, signal });
      const end = (): void => {
        if (signal.aborted) return;
        ends.abort();
        cancelAnimationFrame(push);
        moved = null;
        if (state.open) {
          lift(false);
          field = null;
          root.removeAttribute("data-open");
          tell(false, 0);
        }
        view = null;
      };
      unwatch = end;
      look();
      return end;
    },
    get state() {
      return state;
    },
    hide: close,
    root,
    destroy() {
      unwatch();
      life.abort();
      root.remove();
    },
  };
}

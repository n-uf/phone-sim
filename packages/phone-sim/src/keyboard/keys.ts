// The keys: which ones a field gets, and their elements. `keyboard.css` gives them their sizes and looks.
import type { Field } from "./fields.js";

/** Every word on the keys. */
export interface KeyboardWords {
  readonly return: string;
  readonly done: string;
  readonly go: string;
  readonly next: string;
  readonly previous: string;
  readonly search: string;
  readonly send: string;
  readonly space: string;
  /** The keys that change the page of keys. */
  readonly letters: string;
  readonly numbers: string;
  readonly symbols: string;
}

export const WORDS: Partial<KeyboardWords> = { letters: "ABC", numbers: "123", symbols: "#+=" };

/** The rows of a page of keys, then the key before the third row and the one before the space bar. */
export const PAGES: Readonly<Record<string, readonly string[]>> = {
  letters: ["qwertyuiop", "asdfghjkl", "zxcvbnm", "shift", "numbers"],
  numbers: ["1234567890", "-/:;()$&@\"", ".,?!'", "symbols", "letters"],
  symbols: ["[]{}#%^*+=", "_\\|~<>€£¥•", ".,?!'", "numbers", "letters"],
  pad: ["123", "456", "789"],
};

/** The keys that a field adds, by `inputmode` or type: with a "#" before them to the pad, otherwise to the letters. */
const KINDS: Readonly<Record<string, string>> = { text: "", email: "@.", url: "/.", numeric: "#", decimal: "#.", tel: "#+", number: "#-." };
export const kindOf = ({ inputMode, type }: Field): string => KINDS[inputMode] ?? KINDS[type ?? ""] ?? "";

/** What is drawn on a key instead of a word. */
const ICONS: Readonly<Record<string, string>> = { shift: "M14 4 6 12.5h4.4V19h7.2v-6.5H22z", back: "M9.5 5H24a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9.5L2.5 12zm4 4 6 6m0-6-6 6" };

/** Puts a page of keys into `root`. A key's name is in `data-k`, what kind of part each is in `data-phone-sim-key`. */
export function drawKeys(root: HTMLElement, page: string, kind: string, enter: string, words: Partial<KeyboardWords>): void {
  const make = (is: string, ...inside: (Node | string)[]): HTMLElement => {
    const el = document.createElement("span");
    el.dataset.phoneSimKey = is;
    el.append(...inside);
    return el;
  };
  const key = (name: string, is: string): HTMLElement => {
    const word = name === "enter" ? enter : name === " " ? "space" : name;
    const cap = make("cap", words[word as keyof KeyboardWords] ?? word);
    if (ICONS[name]) cap.innerHTML = `<svg viewBox="0 0 28 24"><path d="${ICONS[name]}"/></svg>`;
    const el = make(is, cap);
    el.dataset.k = name;
    return el;
  };
  const chars = (text: string, is: string): HTMLElement[] => [...text].map((c) => key(c, is));
  const [first, second, third, side, low] = PAGES[page];
  const back = key("back", "fn side");
  root.dataset.page = page;
  root.replaceChildren(
    ...(low
      ? [
          make("row", ...chars(first, "char")),
          make("row in", ...chars(second, "char")),
          make("row", key(side, "fn side"), make("mid", ...chars(third, "char")), back),
          make("row", key(low, "fn low"), ...chars(kind, "fn one"), key(" ", "space"), key("enter", "fn low go")),
        ]
      : [
          ...[first, second, third].map((row) => make("row", ...chars(row, "digit"))),
          make("row", make("pads", ...(kind === "#" ? [key("enter", "fn")] : chars(kind.slice(1), "fn"))), key("0", "digit"), back),
        ]),
    make("home"),
  );
}

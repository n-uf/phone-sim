// @vitest-environment happy-dom
// The keyboard's parts that need no layout: which fields take text, which keys and capitals they get, what a key does to a
// field and what the page hears of it, and an end that leaves nothing. The rest is the browser spec's.
import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { definePhoneSimElement } from "../src/element.js";
import { attachKeyboard } from "../src/keyboard.js";
import { takesText, wantsCapital, type Field } from "../src/keyboard/fields.js";
import { drawKeys, kindOf, PAGES, WORDS } from "../src/keyboard/keys.js";
import { strike } from "../src/keyboard/typing.js";

definePhoneSimElement();

const field = (html: string): Field => {
  document.body.innerHTML = html;
  const el = document.body.querySelector("input, textarea, [contenteditable]") as Field;
  el.focus();
  return el;
};
let refuse: (() => boolean) | undefined;
beforeEach(() => {
  refuse = (document as Partial<Document>).execCommand as typeof refuse;
  document.execCommand = () => false;
});
afterEach(() => {
  document.execCommand = refuse as Document["execCommand"];
  document.body.innerHTML = "";
});

describe("fields", () => {
  it("that take text, and those that don't", () => {
    for (const type of ["text", "search", "email", "url", "tel", "password", "number"]) expect(takesText(field(`<input type="${type}">`))).toBe(true);
    expect(takesText(field("<textarea></textarea>"))).toBe(true);
    for (const type of ["checkbox", "range", "date", "color", "file", "submit"]) expect(takesText(field(`<input type="${type}">`))).toBe(false);
    for (const says of ["readonly", "disabled"]) expect(takesText(field(`<input ${says}>`))).toBe(false);
    expect([takesText(null), takesText(document.body)]).toEqual([false, false]);
  });

  it("want a capital by autocapitalize", () => {
    const wants = (attributes: string, value: string): boolean => {
      const el = field(`<form autocapitalize="off"></form><input ${attributes}>`);
      el.value = value;
      if (el.type === "text") el.selectionStart = el.selectionEnd = value.length;
      return wantsCapital(el);
    };
    expect(["", "a", "a b ", "One. ", "One! \n", "3.5"].map((value) => wants("", value))).toEqual([true, false, false, true, true, false]);
    expect(["", "a", "a "].map((value) => wants('autocapitalize="words"', value))).toEqual([true, false, true]);
    expect(wants('autocapitalize="characters"', "ab")).toBe(true);
    expect([wants('autocapitalize="off"', ""), wants('autocapitalize="none"', ""), wants('type="email"', ""), wants('type="password"', "")]).toEqual([false, false, false, false]);
  });
});

describe("keys", () => {
  const drawn = (page: string, kind: string): string[][] => {
    const root = document.createElement("div");
    drawKeys(root, page, kind, "go", { ...WORDS, go: "Los" });
    return [...root.children].slice(0, 4).map((row) => [...row.querySelectorAll<HTMLElement>("[data-k]")].map((key) => key.dataset.k as string));
  };

  it("fit the field: inputmode first, then the type", () => {
    const kind = (attributes: string): string => kindOf({ inputMode: "", type: "text", ...JSON.parse(attributes) });
    expect([kind("{}"), kind('{"type":"email"}'), kind('{"type":"email","inputMode":"numeric"}'), kind('{"type":"number"}'), kind('{"inputMode":"decimal"}')]).toEqual(["", "@.", "#", "#-.", "#."]);
    expect(drawn("letters", "@.")[3]).toEqual(["numbers", "@", ".", " ", "enter"]);
    expect(drawn("pad", "#")[3]).toEqual(["enter", "0", "back"]);
    expect(drawn("pad", "#-.")[3]).toEqual(["-", ".", "0", "back"]);
  });

  it("every page is reached by a key, none twice on a page", () => {
    const reached = new Set(["letters", "pad"]);
    for (const page of ["letters", "numbers", "symbols"]) {
      const keys = drawn(page, "").flat();
      expect(new Set(keys).size).toBe(keys.length);
      for (const key of keys) if (key in PAGES) reached.add(key);
    }
    expect([...reached].sort()).toEqual(["letters", "numbers", "pad", "symbols"]);
  });
});

describe("typing", () => {
  const listen = (el: Element): string[] => {
    const heard: string[] = [];
    for (const type of ["keydown", "beforeinput", "input", "keyup"]) el.addEventListener(type, () => heard.push(type));
    return heard;
  };

  it("where the browser refuses, any run of keys leaves the text it should, and the page hears all of it", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom("a", "B", "7", " ", "€", "back"), { maxLength: 24 }), fc.constantFrom(undefined, 0, 3), (keys, most) => {
        const el = field(`<input ${most === undefined ? "" : `maxlength="${most}"`}>`);
        const heard = listen(el);
        let want = "";
        let changes = 0;
        for (const key of keys) {
          const next = key === "back" ? want.slice(0, -1) : want.length < (most ?? 99) ? want + key : want;
          if (next !== want) changes += 1;
          want = next;
          strike(el, key, false, "");
        }
        expect(el.value).toBe(want);
        const count = (type: string): number => heard.filter((one) => one === type).length;
        expect([count("keydown"), count("beforeinput"), count("keyup"), count("input")]).toEqual([keys.length, keys.length, keys.length, changes]);
      }),
      { numRuns: 60 },
    );
  });

  it("puts a letter where the caret is, over what is selected", () => {
    const el = field('<input value="abcd">');
    el.selectionStart = 1;
    el.selectionEnd = 3;
    strike(el, "x", false, "");
    expect(el.value).toBe("axd");
  });

  it("stops where the page says so", () => {
    for (const type of ["keydown", "beforeinput"]) {
      const el = field("<input>");
      const heard = listen(el);
      el.addEventListener(type, (event) => event.preventDefault());
      strike(el, "x", false, "");
      expect([type, el.value, heard.includes("input")]).toEqual([type, "", false]);
      expect(heard.at(-1)).toBe("keyup");
    }
  });

  it("Enter sends a form by its button; without one only from its one line", () => {
    const send = (inside: string, leaves = false): string => {
      const el = field(`<form>${inside}</form>`);
      let says = "";
      const form = el.form as HTMLFormElement;
      form.requestSubmit = (by) => void (says += by ? "" : "form ");
      form.addEventListener("click", () => (says += "button "));
      form.addEventListener("submit", (event) => event.preventDefault());
      el.addEventListener("change", () => (says += "change "));
      el.addEventListener("blur", () => (says += "left"));
      el.value = "new";
      strike(el, "enter", leaves, "");
      return says.trim();
    };
    expect(send("<input><button>Go</button>")).toBe("change button");
    expect(send("<input><button>Go</button>", true)).toBe("change button left");
    expect(send("<input><input><button disabled>Go</button>")).toBe("left");
    expect(send("<input><input type=checkbox readonly><input type=hidden>")).toMatch(/^change/);
    expect(send("<input>")).toBe("change form");
    expect(send("<input><input>")).toBe("left");
  });
});

describe("attachKeyboard", () => {
  it("leaves nothing, twice, and gives a harmless end for a page of another origin", () => {
    document.body.innerHTML = "<phone-sim><main><input></main></phone-sim>";
    const phone = document.querySelector("phone-sim") as HTMLElement;
    const before = phone.outerHTML;
    const keyboard = attachKeyboard(phone);
    const foreign = new Proxy({}, { get: () => { throw new DOMException("foreign", "SecurityError"); } });
    keyboard.watch(foreign as Window)();
    const end = keyboard.watch(phone.querySelector("main") as HTMLElement);
    end();
    end();
    keyboard.destroy();
    keyboard.destroy();
    expect(phone.outerHTML).toBe(before);
    expect(keyboard.state).toEqual({ open: false, height: 0 });
  });

  it("hears nothing on the window while no page is watched", () => {
    const add = vi.spyOn(window, "addEventListener");
    document.body.innerHTML = "<phone-sim></phone-sim>";
    attachKeyboard(document.querySelector("phone-sim") as HTMLElement).destroy();
    expect(add).not.toHaveBeenCalled();
    add.mockRestore();
  });
});

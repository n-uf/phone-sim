// @vitest-environment happy-dom
// The keyboard's life, pressed key by key: that it is gone when it has been let go of, whatever still waits or a page does
// in the middle of a press, that a password is never written anywhere, and what a form hears of Enter and of a change.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { definePhoneSimElement } from "../src/element.js";
import { attachKeyboard, type PhoneKeyboard } from "../src/keyboard.js";
import { caretLine, type Field } from "../src/keyboard/fields.js";

definePhoneSimElement();

let command: Document["execCommand"];
beforeEach(() => {
  vi.useFakeTimers();
  // A computer with a mouse, whose movements are over at once.
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({ matches: query.includes("any-pointer") }) as MediaQueryList);
  Element.prototype.animate = () => ({ effect: null }) as unknown as Animation;
  command = document.execCommand;
  document.execCommand = () => false;
});
afterEach(() => {
  document.body.innerHTML = "";
  document.execCommand = command;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

interface Stage {
  readonly phone: HTMLElement;
  readonly main: HTMLElement;
  readonly field: Field;
  readonly keyboard: PhoneKeyboard;
  readonly end: () => void;
  readonly heard: string[];
}
/** A page as the frame's children, with the focus in its first field. */
function stage(html: string): Stage {
  document.body.innerHTML = `<phone-sim preset="iphone-18-pro"><main>${html}</main></phone-sim>`;
  const phone = document.querySelector("phone-sim") as HTMLElement;
  const main = phone.querySelector("main") as HTMLElement;
  const field = main.querySelector("input, textarea") as Field;
  const heard: string[] = [];
  for (const type of ["change", "submit"]) main.addEventListener(type, () => heard.push(type));
  field.addEventListener("blur", () => heard.push("blur"));
  main.addEventListener("submit", (event) => event.preventDefault());
  const keyboard = attachKeyboard(phone);
  field.focus();
  const end = keyboard.watch(main);
  return { phone, main, field, keyboard, end, heard };
}
const send = (keyboard: PhoneKeyboard, type: string, key: string): void => {
  const el = keyboard.root.querySelector(`[data-k="${key}"]`) ?? keyboard.root;
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0 }));
};
const press = (keyboard: PhoneKeyboard, ...keys: string[]): void => {
  for (const key of keys) for (const type of ["pointerdown", "pointerup"]) send(keyboard, type, key);
};
const turn = (phone: HTMLElement, to: string): void => {
  phone.setAttribute("orientation", to);
  vi.advanceTimersByTime(500);
};

describe("let go of, it stays away", () => {
  it("after its watch has ended, whatever the frame does", () => {
    const { phone, field, keyboard, end } = stage("<input>");
    expect(keyboard.state.open).toBe(true);
    end();
    expect([keyboard.state.open, document.activeElement === field]).toEqual([false, true]);
    turn(phone, "landscape");
    expect(keyboard.state.open).toBe(false);
    keyboard.watch(document.querySelector("main") as HTMLElement);
    expect(keyboard.state.open).toBe(true);
  });

  it("after destroy(), with a look at the focus still to come", () => {
    for (const wait of ["the focus", "the frame"]) {
      const { phone, field, keyboard } = stage("<input>");
      if (wait === "the focus") {
        field.blur();
        field.focus();
      } else {
        phone.setAttribute("active", "false");
        phone.setAttribute("active", "true");
      }
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      keyboard.destroy();
      vi.advanceTimersByTime(500);
      expect([wait, keyboard.state.open, phone.querySelector("[data-phone-sim-keyboard]")]).toEqual([wait, false, null]);
    }
  });

  it("the end of a page of another origin ends no other watch", () => {
    const { keyboard } = stage("<input>");
    const foreign = new Proxy({}, { get: () => { throw new DOMException("foreign", "SecurityError"); } });
    keyboard.watch(foreign as Window)();
    expect(keyboard.state.open).toBe(true);
  });

  it("destroyed by the event that ends the last watch, while the next one begins", () => {
    const { phone, main, keyboard } = stage("<input>");
    phone.addEventListener("phone-sim-keyboard", () => keyboard.destroy(), { once: true });
    keyboard.watch(main)();
    expect([keyboard.state.open, keyboard.root.isConnected]).toEqual([false, false]);
    keyboard.watch(main);
    turn(phone, "landscape");
    expect([keyboard.state.open, keyboard.root.isConnected, vi.getTimerCount()]).toEqual([false, false, 0]);
  });

  it("a watch begun by that event is the last one, and stays", () => {
    const { phone, main, field, keyboard } = stage("<input><section><input></section>");
    const section = main.querySelector("section") as HTMLElement;
    phone.addEventListener("phone-sim-keyboard", () => keyboard.watch(section), { once: true });
    const end = keyboard.watch(main);
    expect([document.activeElement === field, keyboard.state.open]).toEqual([true, false]);
    section.querySelector("input")?.focus();
    expect(keyboard.state.open).toBe(true);
    end();
    expect(keyboard.state.open).toBe(true);
  });

  it("an Escape that was still to come doesn't put down the keys of the next page", () => {
    const { main, field, keyboard } = stage("<input>");
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    keyboard.watch(main);
    vi.advanceTimersByTime(10);
    expect(keyboard.state.open).toBe(true);
  });

  it("put down by the very event that says it opens", () => {
    document.body.innerHTML = "<phone-sim><main><input></main></phone-sim>";
    const phone = document.querySelector("phone-sim") as HTMLElement;
    const keyboard = attachKeyboard(phone);
    phone.addEventListener("phone-sim-keyboard", () => keyboard.hide(), { once: true });
    phone.querySelector("input")?.focus();
    keyboard.watch(phone.querySelector("main") as HTMLElement);
    expect([keyboard.state.open, keyboard.root.hasAttribute("data-open")]).toEqual([false, false]);
  });
});

describe("a delete that is held down", () => {
  it("goes on while it is held, and no longer", () => {
    const { field, keyboard } = stage('<input value="abcdefgh">');
    send(keyboard, "pointerdown", "back");
    vi.advanceTimersByTime(420 + 70 * 2 + 5);
    expect(field.value).toBe("abcd");
    send(keyboard, "pointerup", "back");
    vi.advanceTimersByTime(1000);
    expect([field.value, vi.getTimerCount()]).toEqual(["abcd", 0]);
  });

  it("ends when the page destroys the keyboard, ends the watch or puts it down in the middle", () => {
    for (const act of ["destroy", "end", "hide"] as const) {
      const { field, keyboard, end } = stage('<input value="abcdefgh">');
      const presses = vi.fn();
      field.addEventListener("keydown", presses);
      field.addEventListener("input", () => (act === "end" ? end() : keyboard[act]()), { once: true });
      send(keyboard, "pointerdown", "back");
      vi.advanceTimersByTime(2000);
      expect([act, field.value, presses.mock.calls.length, vi.getTimerCount()]).toEqual([act, "abcdefg", 1, 0]);
      keyboard.destroy();
    }
  });
});

describe("what a key does to the page in the middle of a press", () => {
  it("a second finger on delete finds no keyboard, when the first one's letter has destroyed it", () => {
    const { field, keyboard } = stage("<input>");
    field.addEventListener("input", () => keyboard.destroy(), { once: true });
    send(keyboard, "pointerdown", "a");
    send(keyboard, "pointerdown", "back");
    vi.advanceTimersByTime(2000);
    expect([field.value, vi.getTimerCount()]).toEqual(["A", 0]);
  });

  it("a space that leads to a field for numbers leaves that one its numbers", () => {
    const { main, field, keyboard } = stage('<input><input type="number">');
    press(keyboard, "numbers");
    field.addEventListener("input", () => (main.lastElementChild as HTMLElement).focus());
    press(keyboard, " ");
    expect([(document.activeElement as HTMLInputElement).type, keyboard.root.dataset.page]).toEqual(["number", "pad"]);
  });
});

describe("what is typed", () => {
  it("as a password is not even read, from the first key to the end", () => {
    document.body.innerHTML = '<phone-sim><main><form novalidate><input type="password"><button>Go</button></form></main></phone-sim>';
    const phone = document.querySelector("phone-sim") as HTMLElement;
    const field = phone.querySelector("input") as HTMLInputElement;
    phone.addEventListener("submit", (event) => event.preventDefault());
    document.execCommand = () => {
      field.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
      return true;
    };
    const reads = vi.fn(() => "secret");
    Object.defineProperty(field, "value", { get: reads });
    const heard = vi.fn();
    field.addEventListener("change", heard);
    const keyboard = attachKeyboard(phone);
    field.focus();
    keyboard.watch(phone.querySelector("main") as HTMLElement);
    press(keyboard, "a", "b", "enter");
    const change = new Event("change", { bubbles: true });
    Object.defineProperty(change, "isTrusted", { value: true });
    field.dispatchEvent(change);
    keyboard.destroy();
    expect([heard.mock.calls.length, reads.mock.calls.length]).toEqual([1, 0]);
  });

  it("in a field of one line never goes into an element to be measured", async () => {
    vi.useRealTimers();
    for (const type of ["password", "text", "search"]) {
      const { field, keyboard } = stage(`<input type="${type}" value="secret">`);
      const written: string[] = [];
      const watch = new MutationObserver((changes) => changes.forEach(({ addedNodes }) => addedNodes.forEach((node) => written.push(node.textContent ?? ""))));
      watch.observe(document, { childList: true, subtree: true, characterData: true });
      caretLine(field, keyboard.root);
      await new Promise((next) => setTimeout(next, 5));
      watch.disconnect();
      expect([type, written]).toEqual([type, []]);
      keyboard.destroy();
    }
  });

  it("over what is selected in a full address field, which doesn't tell of its selection", () => {
    const { field, keyboard } = stage('<input type="email" maxlength="3" value="abc">');
    expect(field.selectionStart).toBeNull();
    const typed = vi.fn(() => true);
    document.execCommand = typed;
    press(keyboard, "x");
    // Whether it fits is for the browser to say.
    expect(typed).toHaveBeenCalledWith("insertText", false, "x");
    document.execCommand = () => false;
    press(keyboard, "x");
    expect(field.value).toBe("abc");
  });

  it("by the field's own means takes the place of what is selected in an address too", () => {
    // Its document tells what the field doesn't.
    for (const [selected, key, left] of [["abc", "x", "x"], ["b", "x", "axc"], ["b", "back", "ac"], ["", "back", "ab"], ["not in it", "x", "abc"]]) {
      const { field, keyboard } = stage('<input type="email" maxlength="3" value="abc">');
      vi.spyOn(document, "getSelection").mockReturnValue({ toString: () => selected } as Selection);
      press(keyboard, key);
      expect([selected, key, field.value]).toEqual([selected, key, left]);
      keyboard.destroy();
    }
  });

  it("not into a field that the page closes in the middle of the key", () => {
    for (const type of ["keydown", "beforeinput"]) {
      for (const close of ["readOnly", "disabled"] as const) {
        const { field, keyboard } = stage("<input>");
        const typed = vi.fn(() => false);
        document.execCommand = typed;
        field.addEventListener(type, () => (field as HTMLInputElement)[close] = true);
        press(keyboard, "x");
        expect([type, close, field.value, typed.mock.calls.length]).toEqual([type, close, "", 0]);
        keyboard.destroy();
      }
    }
  });
});

describe("a form", () => {
  it("of one line is sent by Enter, whatever else is in it that takes no line of text", () => {
    const others = ["checkbox", "radio", "range", "color", "file", "hidden", "reset", "button"].map((type) => `<input type="${type}">`).join("");
    expect(stage(`<form><input>${others}</form>`)).toSatisfy(({ keyboard, heard }: Stage) => {
      press(keyboard, "enter");
      return heard.join() === "submit";
    });
    for (const other of ["text", "email", "date", "time"]) {
      const { keyboard, heard } = stage(`<form><input><input type="${other}"></form>`);
      press(keyboard, "enter");
      expect([other, heard]).toEqual([other, ["blur"]]);
    }
  });

  it("hears once of each change: not at a second Enter, and not from the browser again when the field is left", () => {
    const { field, keyboard, heard } = stage("<form><input><button>Go</button></form>");
    press(keyboard, "a", "enter", "enter");
    expect(heard).toEqual(["change", "submit", "submit"]);
    // What the browser says of the same text when the field is left; this one doesn't.
    const leave = (): void => {
      const change = new Event("change", { bubbles: true });
      Object.defineProperty(change, "isTrusted", { value: true });
      field.dispatchEvent(change);
    };
    leave();
    expect(heard).toHaveLength(3);
    leave();
    expect(heard.at(-1)).toBe("change");
    press(keyboard, "b", "enter");
    expect(heard.slice(-2)).toEqual(["change", "submit"]);
    press(keyboard, "c");
    leave();
    expect(heard.at(-1)).toBe("change");
  });

  it("hears of the same text again after it has been emptied", () => {
    const { main, field, keyboard, heard } = stage("<form><input><button>Go</button></form>");
    main.addEventListener("submit", () => (field.form as HTMLFormElement).reset());
    for (const time of [1, 2]) {
      press(keyboard, "a", "b", "enter");
      expect([time, heard]).toEqual([time, Array.from({ length: time }, () => ["change", "submit"]).flat()]);
      expect(field.value).toBe("");
    }
  });

  it("in a shadow root hears once too, also when the keys have been put down before, and nobody outside does", () => {
    const { main, keyboard } = stage("<x-form></x-form><input>");
    const root = (main.querySelector("x-form") as HTMLElement).attachShadow({ mode: "open" });
    root.innerHTML = "<form><input><button>Go</button></form>";
    const inner = root.querySelector("input") as HTMLInputElement;
    root.addEventListener("submit", (event) => event.preventDefault());
    const [near, far] = [vi.fn(), vi.fn()];
    inner.addEventListener("change", near);
    main.addEventListener("change", far, true);
    inner.focus();
    press(keyboard, "a", "enter");
    expect([inner.value, near.mock.calls.length]).toEqual(["A", 1]);
    keyboard.hide();
    // As the browser's own: it stays in the root.
    const change = new Event("change", { bubbles: true });
    Object.defineProperty(change, "isTrusted", { value: true });
    inner.dispatchEvent(change);
    expect([near.mock.calls.length, far.mock.calls.length]).toEqual([1, 0]);
  });
});

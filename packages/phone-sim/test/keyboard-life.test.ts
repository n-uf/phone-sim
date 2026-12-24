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

describe("what is typed", () => {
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
});

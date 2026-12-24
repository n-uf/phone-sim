// Typing into a field as its page hears it from a browser: `keydown`, one `beforeinput` the page can cancel, `input`,
// `keyup`. The text goes in by the browser's own editing, so the selection, `maxlength` and undo are the browser's.
import { focusedIn, type Field } from "./fields.js";

const send = (el: Element, kind: "Event" | "InputEvent" | "KeyboardEvent", type: string, init?: EventInit & Record<string, unknown>): boolean => {
  const view = el.ownerDocument.defaultView as Window & typeof globalThis;
  return el.dispatchEvent(new view[kind](type, { bubbles: true, composed: true, cancelable: type !== "input", ...init }));
};

/** While a command runs. WebKit tells of it by a `beforeinput` of its own, which the page has already had from us. */
let running = false;
export const hushOwn = (event: Event): void => {
  if (running && event.isTrusted) event.stopImmediatePropagation();
};

/** Puts `text` in at the caret, or takes the letter before it away. */
function edit(field: Field, inputType: string, text = ""): void {
  const { maxLength = -1, ownerDocument: doc, value } = field;
  const says = { inputType, data: inputType === "insertText" ? text : null };
  if (!send(field, "InputEvent", "beforeinput", says) || focusedIn(doc) !== field) return;
  // Fields for numbers and addresses don't tell where their caret is: there it is taken to be at the end.
  const long = value?.length ?? 0;
  let start = field.selectionStart ?? long;
  const end = field.selectionEnd ?? long;
  if (text && maxLength >= 0 && long - end + start >= maxLength) return;
  running = true;
  const done = doc.execCommand(inputType.startsWith("delete") ? "delete" : inputType, false, text);
  running = false;
  if (done || value === undefined) return;
  // The browser refuses: by the field's own means, without undo.
  if (text === "" && start === end && start-- === 0) return;
  try {
    field.setRangeText?.(text, start, end, "end");
  } catch {
    // Past what a framework has put over the field's own `value`, or it would not hear of the change.
    Reflect.set(Object.getPrototypeOf(field), "value", value.slice(0, start) + text + value.slice(end), field);
  }
  send(field, "InputEvent", "input", says);
}

/** Enter: a new line, or the form of a field of one line is sent as a browser does. `was`: what the field held at first. */
function enter(field: Field, leaves: boolean, was: string | undefined): void {
  const { form, localName, value } = field;
  if (localName !== "input") return value === undefined ? edit(field, "insertParagraph") : edit(field, "insertLineBreak", "\n");
  const parts = [...(form?.elements ?? [])] as HTMLInputElement[];
  const button = parts.find(({ type }) => type === "submit");
  // Without a button a form is only sent from its one and only line.
  const sends = button ? !button.disabled : form && parts.filter((el) => el.localName === "input" && el.readOnly === false && el.type !== "hidden").length === 1;
  if (sends) {
    if (value !== was) send(field, "Event", "change");
    if (button) button.click();
    else form?.requestSubmit();
  }
  if (leaves || !sends) field.blur();
}

/** Presses a key and lets it go: a character, `"back"` or `"enter"`. It does what it does unless the page prevents that. */
export function strike(field: Field, name: string, leaves: boolean, was: string | undefined): void {
  const doc = field.ownerDocument;
  const upper = name.toUpperCase();
  const [key, code, keyCode] =
    name === "back" ? ["Backspace", "Backspace", 8]
    : name === "enter" ? ["Enter", "Enter", 13]
    : name === " " ? [name, "Space", 32]
    : /^[A-Z\d]$/.test(upper) ? [name, (name > "9" ? "Key" : "Digit") + upper, upper.charCodeAt(0)]
    : [name, "", 0];
  const init = { key, code, keyCode, which: keyCode };
  if (send(field, "KeyboardEvent", "keydown", init)) {
    if (name === "enter") enter(field, leaves, was);
    else if (name === "back") edit(field, "deleteContentBackward");
    else edit(field, "insertText", name);
  }
  send(focusedIn(doc) ?? field, "KeyboardEvent", "keyup", init);
}

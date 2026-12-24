// What a field is: whether it takes text, whether it wants a capital, and where its caret is.

/** An editable element: `<input>`, `<textarea>`, or an editing host, which has nothing but what every element has. */
export type Field = HTMLElement & Partial<Pick<HTMLInputElement, "form" | "maxLength" | "readOnly" | "selectionEnd" | "selectionStart" | "setRangeText" | "type" | "value">>;

const TYPES = /^(textarea|text|search|email|url|tel|password|number)$/;

/** Whether an element takes text now, and wants the phone's keys for it. */
export const takesText = (el: Element | null): el is Field =>
  !!el && !el.matches(":disabled") && (el as Field).inputMode !== "none" && ((el as Field).isContentEditable || ((el as Field).readOnly === false && TYPES.test((el as Field).type ?? "")));

/** The element that has the focus in a document or a shadow root, through the open shadow roots in it. */
export const focusedIn = (scope: DocumentOrShadowRoot): Element | null => {
  const el = scope.activeElement;
  return (el?.shadowRoot && focusedIn(el.shadowRoot)) || el;
};

const caretIn = (field: Field): Range | undefined => {
  // Chromium has the selection of a shadow root on the root itself.
  const selection = (field.getRootNode() as Partial<Document>).getSelection?.() ?? field.ownerDocument.getSelection();
  return selection?.rangeCount ? selection.getRangeAt(0) : undefined;
};

/** The text before the caret. A field that doesn't tell where that is has it at the end, an empty paragraph has none. */
const textBefore = (field: Field): string => {
  const caret = caretIn(field);
  return field.value?.slice(0, field.selectionStart ?? undefined) ?? (caret?.startContainer as Text | undefined)?.data?.slice(0, caret?.startOffset) ?? "";
};

/** Whether the next letter is a capital, by `autocapitalize`: by default the first one of a sentence. */
export const wantsCapital = (field: Field): boolean => {
  const asked = field.getAttribute("autocapitalize") ?? field.form?.getAttribute("autocapitalize") ?? "";
  if (/^(off|none)$/.test(asked) || /^(email|url|password)$/.test(field.type ?? "")) return false;
  return (asked === "characters" ? /$/ : asked === "words" ? /(^|\s)$/ : /(^|[.!?]\s+|\n)$/).test(textBefore(field));
};

/**
 * The top and the bottom of the caret's line, in the px of the field's window. `room` is where a copy can be laid out. A
 * field of one line is its own line, and what is in it, a password too, is copied nowhere.
 */
export function caretLine(field: Field, room: Element): readonly [number, number] {
  const box = field.getBoundingClientRect();
  let line: { readonly top: number; readonly bottom: number } = box;
  const caret = field.value === undefined ? caretIn(field) : undefined;
  if (field.localName === "textarea") {
    // It doesn't tell. The same text, as wide and in the same type, does.
    const { font, letterSpacing, lineHeight, padding, whiteSpace } = getComputedStyle(field);
    const copy = room.appendChild(document.createElement("div"));
    copy.style.cssText = `position:absolute;visibility:hidden;box-sizing:border-box;overflow-wrap:break-word;width:${field.clientWidth}px;font:${font};letter-spacing:${letterSpacing};line-height:${lineHeight};padding:${padding};white-space:${whiteSpace}`;
    copy.textContent = textBefore(field);
    const mark = copy.appendChild(document.createElement("span"));
    mark.textContent = "|";
    const top = box.top + field.clientTop + mark.offsetTop - field.scrollTop;
    line = { top, bottom: top + mark.offsetHeight };
    copy.remove();
  } else if (caret) {
    // Without a letter beside it a caret has no box; its paragraph has.
    const { startContainer: node, startOffset } = caret;
    const near = node.childNodes[startOffset] ?? node;
    line = caret.getClientRects()[0] ?? ((near as Element).getBoundingClientRect ? (near as Element) : near.parentElement)?.getBoundingClientRect() ?? box;
  }
  return [Math.max(box.top, line.top), Math.min(box.bottom, line.bottom)];
}

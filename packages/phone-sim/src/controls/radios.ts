// A group of small models of which one is in use: radio buttons with one tab stop. The posture picker and the switch.
import { html, live, say, wayOf, type Control } from "./dom.js";

/** `Id` follows from the ids a piece is made with, and with it what `onPick` gets. `set()` may bring others, so it takes any. */
export interface Choice<Id extends string = string> {
  readonly id: Id;
  /** The word under the model. */
  readonly label: string;
  /** Can't be used now: dimmed in its place. */
  readonly disabled?: boolean;
  /** A model of the page's own instead of the one drawn here, about 4.6 by 3 em. */
  readonly element?: Element;
}

export interface ChoiceOptions<Item extends Choice> {
  readonly items: readonly Item[];
  /** The id of the one in use, or `null` for none. */
  readonly value: string | null;
  /** Called with the one that was picked, also when it is in use already. */
  readonly onPick: (id: Item["id"]) => void;
  /** Names the group. Without it, name the host. */
  readonly label?: string;
}

/**
 * A model: its kind, how many sheets it is made of, and its angles as custom properties. controls.css draws it. Without
 * sheets it is an empty room, for one of the page's own.
 */
export type Look = readonly [kind: string, sheets: number, style: string];

/** `look` says how an item is drawn. The buttons stay while that stays the same. */
export function radios<Item extends Choice, Options extends ChoiceOptions<Item>>(host: HTMLElement, kind: string, options: Options, parts: readonly Element[], look: (item: Item, all: readonly Item[]) => Look): Control<Options> {
  /** The looks the buttons were made for, in words. */
  let drawn = "";
  let buttons: HTMLElement[] = [];
  const draw = (): void => {
    const { items, value, label } = now();
    const used = items.findIndex(({ id }) => id === value);
    const stop = used < 0 ? items.findIndex(({ disabled }) => !disabled) : used;
    const looks = items.map((item) => look(item, items));
    if (drawn !== (drawn = looks.join("|"))) {
      const held = buttons.some((button) => button.matches(":focus"));
      for (const old of buttons) old.remove();
      buttons = looks.map(([name, sheets, style]) => {
        const button = html(`<button type="button" role="radio"><span data-phone-sim-part="${sheets && "model"} ${name}" aria-hidden="true"><span>${"<i></i>".repeat(sheets)}</span></span><span></span></button>`);
        (button.firstChild?.firstChild as HTMLElement).style.cssText = style;
        return button;
      });
      host.prepend(...buttons);
      // The focus stays in the group, on the one in use.
      if (held) buttons[stop]?.focus({ preventScroll: true });
    }
    buttons.forEach((button, i) => {
      const { label: word, disabled = false, element } = items[i];
      const [model, name] = button.children;
      if (element && element.parentNode !== model) model.replaceChildren(element);
      say(button, { checked: i === used, disabled }, name, word);
      button.tabIndex = i === stop ? 0 : -1;
    });
    if (label) say(host, { label });
  };
  const { on, now, control } = live(host, kind, parts, options, draw, () => {
    for (const button of buttons) button.remove();
    host.removeAttribute("role");
    if (now().label) host.removeAttribute("aria-label");
  });
  host.setAttribute("role", "radiogroup");
  const at = ({ target }: Event): number => buttons.indexOf((target as Element).closest("button") as HTMLElement);
  const pick = (i: number): void => {
    const item = now().items[i];
    if (!item || item.disabled) return;
    control.set({ value: item.id } as Partial<Options>);
    now().onPick(item.id);
  };
  on(host, "click", (event) => pick(at(event)));
  on(host, "keydown", (event) => {
    let i = at(event);
    let way = wayOf(event);
    if (i < 0 || !way) return;
    event.preventDefault();
    // Down goes to the next one, where a slider's goes to less; so does left where one reads from the right.
    if (/Up|Down/.test(event.key) || getComputedStyle(host).direction === "rtl") way = -way;
    const { items } = now();
    do i = (i + way + items.length) % items.length;
    while (items[i].disabled && i !== at(event));
    buttons[i].focus();
    pick(i);
  });
  control.set({});
  return control;
}

// The form on the glass, and the keyboard of the library over it.
import { attachKeyboard, type PhoneKeyboard } from "@n-uf/phone-sim/keyboard";
import { startDemo } from "../phone/boot";
import { FIELDS, fieldSnippet, keyboardSnippet } from "./fields.mjs";

export function startKeyboard(host: HTMLElement, choices: HTMLElement): void {
  const frame = host.querySelector("[data-phone-sim]") as HTMLElement;
  const form = host.querySelector("[data-form]") as HTMLFormElement;
  const said = host.querySelector("[data-said]") as HTMLElement;
  const snippet = choices.querySelector("[data-snippet]") as HTMLElement;
  const words = [...choices.querySelectorAll<HTMLButtonElement>("[data-field]")];

  const pushes = (): boolean => choices.querySelector<HTMLInputElement>('[value="pan"]')?.checked ?? true;
  let keyboard: PhoneKeyboard | null = null;
  /** Only a phone has one: where the form stands alone nobody would see the keys, and it would be pushed out of its card. */
  let framed = false;
  const attach = (): void => {
    keyboard?.destroy();
    keyboard = framed ? attachKeyboard(frame, { push: pushes() ? "pan" : "none" }) : null;
    keyboard?.watch(form);
  };
  startDemo(host, (shown) => {
    for (const [name, value] of Object.entries(shown)) frame.setAttribute(name, String(value));
    if (shown.active === undefined || shown.active === framed) return;
    framed = shown.active;
    attach();
  }, { own: true });

  const fieldOf = (id = ""): HTMLElement | null => form.querySelector(`[name="${id}"]`);
  let last = FIELDS[0];
  /** Which field has the focus, and the last one's markup. */
  const write = (): void => {
    const now = FIELDS.find(({ id }) => fieldOf(id) === document.activeElement);
    last = now ?? last;
    for (const word of words) word.setAttribute("aria-pressed", String(word.dataset.field === now?.id));
    snippet.textContent = `${keyboardSnippet(pushes())}\n\n${fieldSnippet(last)}`;
  };
  for (const type of ["focusin", "focusout"]) form.addEventListener(type, () => setTimeout(write, 0));
  for (const word of words) word.addEventListener("click", () => fieldOf(word.dataset.field)?.focus({ preventScroll: true }));
  choices.addEventListener("change", () => {
    attach();
    write();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    said.textContent = "Nothing is sent: this is a demo.";
  });
  form.addEventListener("input", () => (said.textContent = ""));
  write(); // the browser may have kept another choice
}

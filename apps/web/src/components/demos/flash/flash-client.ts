// The phone from every side, and the light on its back.
import type { Phone3D, Phone3DOptions, PhonePose } from "@n-uf/phone-sim/3d";
import { createLight } from "../../../stage/light";
import { still } from "../../../stage/page";
import { startDemo } from "../phone/boot";
import { setSnippet } from "./logic.mjs";

export function startFlash(host: HTMLElement, form: HTMLFormElement): void {
  const frame = host.querySelector("[data-phone-sim]") as HTMLElement;
  const lamp = host.querySelector("[data-light]") as HTMLButtonElement;
  const snippet = form.querySelector("[data-snippet]") as HTMLElement;
  const chosen = () => Object.fromEntries(new FormData(form)) as { pose: string; torch: string };
  const pick = (name: string, value: string): HTMLInputElement => {
    const one = form.querySelector(`[name="${name}"][value="${value}"]`) as HTMLInputElement;
    one.checked = true;
    return one;
  };

  let phone: Phone3D | null = null;
  let bright = 0;
  // What is chosen is a wish: the light follows it as fast as is safe, and the lamp on the glass goes by the light.
  const light = createLight((brightness) => {
    bright = brightness;
    phone?.set({ torch: brightness });
  }, () => still.matches);
  const look = (): Phone3DOptions => ({ pose: chosen().pose as PhonePose, torch: bright });
  startDemo(host, (shown) => {
    for (const [name, value] of Object.entries(shown)) frame.setAttribute(name, String(value));
  }, {
    own: true,
    look,
    onPhone(next) {
      phone = next;
      // One that is made anew begins in the dark, and lights up like any other.
      light.end();
      bright = 0;
      if (phone === null) lamp.style.removeProperty("--light");
      else {
        phone.subscribe(({ torch }) => lamp.style.setProperty("--light", torch.toFixed(3)));
        light.set(Number(chosen().torch));
      }
    },
    onFlat() {
      lamp.disabled = true;
      form.hidden = true;
      (document.querySelector("[data-no-3d]") as HTMLElement).hidden = false;
    },
  });

  /** `turn`: to the pose, which is asked for again after a hand has turned the phone. */
  const apply = (turn: boolean): void => {
    if (turn) phone?.set(look());
    if (phone !== null) light.set(Number(chosen().torch));
    snippet.textContent = setSnippet(chosen());
    lamp.setAttribute("aria-pressed", String(chosen().torch !== "0"));
  };
  const toggle = (): HTMLInputElement => pick("torch", chosen().torch === "0" ? "1" : "0");
  // A key that is held is one press.
  const once = (event: KeyboardEvent): void => {
    if (event.repeat && /^(Arrow|Enter$| $)/.test(event.key)) event.preventDefault();
  };
  form.addEventListener("keydown", once);
  lamp.addEventListener("keydown", once);
  form.addEventListener("change", ({ target }) => apply((target as HTMLInputElement).name === "pose"));
  form.addEventListener("submit", (event) => event.preventDefault());
  // From the front one doesn't see the light, so the phone shows its back when it goes on. The focus goes to the choice
  // that says the same: nobody sees the lamp then.
  lamp.addEventListener("click", () => {
    const choice = toggle();
    if (choice.value !== "0") {
      pick("pose", "back");
      if (lamp.matches(":focus")) choice.focus({ preventScroll: true });
    }
    apply(true);
  });
  frame.addEventListener("phone-sim-tap", ({ detail }) => {
    if (detail.part !== "torch") return;
    toggle();
    apply(false);
  });
  apply(false);
}

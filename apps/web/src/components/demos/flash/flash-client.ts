// The phone from every side, and the light on its back.
import type { Phone3D, Phone3DOptions, PhonePose } from "@n-uf/phone-sim/3d";
import { startDemo } from "../phone/boot";
import { setSnippet } from "./logic.mjs";

export function startFlash(host: HTMLElement, form: HTMLFormElement): void {
  const frame = host.querySelector("[data-phone-sim]") as HTMLElement;
  const lamp = host.querySelector("[data-light]") as HTMLElement;
  const snippet = form.querySelector("[data-snippet]") as HTMLElement;
  const chosen = () => Object.fromEntries(new FormData(form)) as { pose: string; torch: string };
  const pick = (name: string, value: string): void => {
    (form.querySelector(`[name="${name}"][value="${value}"]`) as HTMLInputElement).checked = true;
  };
  const look = (): Phone3DOptions => ({ pose: chosen().pose as PhonePose, torch: Number(chosen().torch) });

  let phone: Phone3D | null = null;
  startDemo(host, (shown) => {
    for (const [name, value] of Object.entries(shown)) frame.setAttribute(name, String(value));
  }, { own: true, look, onPhone: (next) => (phone = next) });

  /** `turn`: to the pose, which is asked for again after a hand has turned the phone. */
  const apply = (turn: boolean): void => {
    const { pose, torch } = look();
    phone?.set(turn ? { pose, torch } : { torch });
    snippet.textContent = setSnippet(chosen());
    lamp.setAttribute("aria-pressed", String(chosen().torch !== "0"));
  };
  const toggle = (): void => pick("torch", chosen().torch === "0" ? "1" : "0");
  form.addEventListener("change", ({ target }) => apply((target as HTMLInputElement).name === "pose"));
  form.addEventListener("submit", (event) => event.preventDefault());
  // From the front one doesn't see the light, so the phone shows its back when it goes on.
  lamp.addEventListener("click", () => {
    toggle();
    if (chosen().torch !== "0") pick("pose", "back");
    apply(true);
  });
  frame.addEventListener("phone-sim-tap", ({ detail }) => {
    if (detail.part !== "torch") return;
    toggle();
    apply(false);
  });
}

// The preset playground's client side: the controls set <phone-sim>'s properties and attributes, live. The element
// never moves its children, so what was typed and counted inside the frame stays.
import "@n-uf/phone-sim/element/register";
import type { DevicePresetId } from "@n-uf/phone-sim";
import type { PhoneSimElement } from "@n-uf/phone-sim/element";
import { THEMES, THEME_VAR_NAMES, elementSnippet, homeIndicatorValue, readPlaygroundState, type PlaygroundState } from "./logic.mjs";

const find = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T => {
  const element = root.querySelector<T>(selector);
  if (element === null) throw new Error(`preset playground: ${selector} is missing`);
  return element;
};

/** Changes that redraw the frame at once (chrome added or removed): they fade in. Sizes and colours transition in CSS. */
const REDRAWS: ReadonlyArray<keyof PlaygroundState> = ["preset", "orientation", "statusBar", "homeIndicator", "active"];

function initPlayground(root: HTMLElement): void {
  const phone = find<PhoneSimElement>(root, "phone-sim");
  const stage = find(root, "[data-demo-stage]");
  const controls = find<HTMLFormElement>(root, "[data-demo-controls]");
  const snippet = find(root, "[data-demo-snippet]");
  const count = find(root, "[data-demo-count]");

  let state: PlaygroundState | null = null;
  const apply = (): void => {
    const data = new FormData(controls);
    const next = readPlaygroundState((name) => data.get(name));
    const redraw = state !== null && REDRAWS.some((key) => state?.[key] !== next[key]);
    state = next;

    phone.preset = next.preset as DevicePresetId;
    phone.orientation = next.orientation;
    phone.surface = next.surface;
    phone.fit = next.fit;
    phone.statusBar = next.statusBar ? "auto" : false;
    phone.homeIndicator = homeIndicatorValue(next.homeIndicator);
    phone.active = next.active;

    stage.dataset.surface = next.surface;
    stage.dataset.fit = next.fit;
    const vars: Readonly<Record<string, string>> = THEMES[next.theme].vars;
    for (const name of THEME_VAR_NAMES) {
      const value = vars[name];
      if (value === undefined) stage.style.removeProperty(name);
      else stage.style.setProperty(name, value);
    }
    snippet.textContent = elementSnippet(next);

    if (redraw && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      phone.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
    }
  };
  controls.addEventListener("change", apply);
  controls.addEventListener("submit", (event) => event.preventDefault());

  let value = 0;
  const step = (by: number): void => {
    value = Math.max(0, value + by);
    count.textContent = String(value);
  };
  find(root, "[data-demo-minus]").addEventListener("click", () => step(-1));
  find(root, "[data-demo-plus]").addEventListener("click", () => step(1));

  apply();
}

/** Starts every preset playground on the page, once. */
export function initPresetPlaygrounds(): void {
  for (const root of document.querySelectorAll<HTMLElement>('[data-demo="preset-playground"]')) {
    if (root.hasAttribute("data-ready")) continue;
    initPlayground(root);
    root.setAttribute("data-ready", "");
  }
}

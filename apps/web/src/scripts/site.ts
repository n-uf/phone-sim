// Every page: the Light/Dark toggles, the copy buttons, where a reader who left the phone goes on, and the two switches,
// which bring the stage. The saved theme is applied before the first paint by components/ThemeBoot.astro.
import { KEYS } from "../lib/marks.mjs";
import { framed, here, isDark, isHome, still, wide, type Spot } from "../stage/page";

const THEME = "phone-sim-theme";
const root = document.documentElement;

const toggles = [...document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]")];
const report = (): void => {
  const dark = isDark();
  for (const toggle of toggles) toggle.setAttribute("aria-label", dark ? "Theme: dark" : "Theme: light");
  here.told.theme?.();
};
report();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", report);
// another tab, or the page in the phone, changed it; ThemeBoot applies it, this keeps the buttons true
window.addEventListener("storage", () => window.setTimeout(report));

for (const toggle of toggles) {
  toggle.addEventListener("click", () => {
    const next = isDark() ? "light" : "dark";
    const apply = (): void => {
      root.dataset.theme = next;
      report();
    };
    if (still.matches || typeof document.startViewTransition !== "function") apply();
    else document.startViewTransition(apply);
    try {
      localStorage.setItem(THEME, next);
    } catch {
      // storage is off: the choice lasts until the page is left
    }
  });
}

/* Copy buttons: one per highlighted block, plus any button that carries its text in `data-copy`. */
for (const pre of document.querySelectorAll<HTMLElement>("pre.astro-code")) {
  const box = document.createElement("div");
  box.className = "code-box";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "copy";
  button.textContent = "Copy";
  button.dataset.copy = pre.textContent ?? "";
  pre.replaceWith(box);
  box.append(pre, button);
}
document.addEventListener("click", (event) => {
  const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button[data-copy]") : null;
  if (button === null) return;
  if (navigator.clipboard?.writeText === undefined) return;
  void navigator.clipboard.writeText(button.dataset.copy ?? "").then(
    () => {
      button.textContent = "Copied";
      button.dataset.copied = "";
      window.setTimeout(() => {
        button.textContent = "Copy";
        button.removeAttribute("data-copied");
      }, 1600);
    },
    () => {
      // the browser refused the clipboard: the text can still be selected
    },
  );
});

if (!framed) {
  /* Out of the phone: go on where one was reading. */
  if (root.dataset.arriving !== undefined) {
    let spot: Spot | undefined;
    try {
      spot = (JSON.parse(sessionStorage.getItem(KEYS.place) ?? "null") as { spot?: Spot } | null)?.spot;
      sessionStorage.removeItem(KEYS.place);
    } catch {
      // nothing is kept: the page starts at its top
    }
    if (spot !== undefined) here.lookAt(spot);
    root.removeAttribute("data-arriving");
    root.dataset.arrived = "";
    setTimeout(() => root.removeAttribute("data-arrived"), 400);
  }

  /* The switches and the stage, where there is room for them, and never before the first paint. */
  const painted = new Promise<void>((done) => {
    // The browser says when words were first on the screen; one that doesn't, or a page in a hidden tab, isn't waited for long.
    if (PerformanceObserver.supportedEntryTypes?.includes("paint")) {
      new PerformanceObserver((list, watch) => {
        if (list.getEntriesByName("first-contentful-paint").length === 0) return;
        watch.disconnect();
        done();
      }).observe({ type: "paint", buffered: true });
    }
    setTimeout(done, 1500);
  });
  const start = (): void => {
    if (!wide.matches) return;
    wide.removeEventListener("change", start);
    void painted.then(() => import("../stage/switches")).then(({ startSwitches }) => startSwitches(isHome || root.dataset.view === "mobile"));
  };
  wide.addEventListener("change", start);
  start();
}

// The header's Light/Dark toggle and the copy buttons. The saved theme is applied before the first paint by
// components/ThemeBoot.astro.
export {};

const KEY = "phone-sim-theme";
const root = document.documentElement;
const still = window.matchMedia("(prefers-reduced-motion: reduce)");
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
const isDark = (): boolean => (root.dataset.theme === undefined ? systemDark.matches : root.dataset.theme === "dark");

const toggle = document.querySelector<HTMLButtonElement>("[data-theme-toggle]");
const report = (): void => {
  const dark = isDark();
  toggle?.setAttribute("aria-pressed", String(dark));
  toggle?.setAttribute("aria-label", dark ? "Dark theme" : "Light theme");
};
report();
systemDark.addEventListener("change", report);
// another tab changed it; ThemeBoot applies it, this keeps the button true
window.addEventListener("storage", () => window.setTimeout(report));

toggle?.addEventListener("click", () => {
  const next = isDark() ? "light" : "dark";
  const apply = (): void => {
    root.dataset.theme = next;
    report();
  };
  if (still.matches || typeof document.startViewTransition !== "function") apply();
  else document.startViewTransition(apply);
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // storage is off: the choice lasts until the page is left
  }
});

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
        delete button.dataset.copied;
      }, 1600);
    },
    () => {
      // the browser refused the clipboard: the text can still be selected
    },
  );
});

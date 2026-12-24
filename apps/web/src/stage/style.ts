const added = new Set<string>();

/**
 * Adds a stylesheet that came with a script (`import css from "./x.css?inline"`), once, after every other one of the page.
 * Styles that a script imports in the usual way would be written into every page, also those that never run it.
 */
export function addStyle(css: string): void {
  if (added.has(css)) return;
  added.add(css);
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
}

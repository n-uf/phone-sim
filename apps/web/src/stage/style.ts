/**
 * Adds a stylesheet that came with a script (`import css from "./x.css?inline"`), after every other one of the page. Styles
 * that a script imports in the usual way would be written into every page, also those that never run it.
 */
export function addStyle(css: string): void {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
}

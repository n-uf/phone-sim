// Pure helpers of the whole-site page's demo; tested by scripts/demo-whole-site.test.mjs.

/** The pages one can put in the phone. The last is of no origin at all, as a browser's own error page is. */
export const PLACES = Object.freeze([
  Object.freeze({ id: "docs", label: "Docs", address: "/docs/" }),
  Object.freeze({ id: "uses", label: "Use cases", address: "/use-cases/" }),
  Object.freeze({ id: "lost", label: "One out of reach", address: "data:text/html,<title>Out of reach</title>" }),
]);

export const EDGES = Object.freeze(["top", "right", "bottom", "left"]);

/**
 * What the framed page's `<html>` has from the phone, as markup.
 * @param {{ getAttribute(name: string): string | null, style: { getPropertyValue(name: string): string } }} html
 */
export function htmlSnippet(html) {
  const orientation = html.getAttribute("data-phone-sim-orientation") ?? "";
  const style = EDGES.map((edge) => `--phone-sim-safe-${edge}: ${html.style.getPropertyValue(`--phone-sim-safe-${edge}`).trim() || "0px"}`);
  return `<html\n  data-phone-sim-orientation="${orientation}"\n  style="${style.join(";\n         ")}"\n>`;
}

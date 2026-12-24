// The frame's chrome as a comparable string: the root's `data-phone-sim*` attributes and `--phone-sim-*` custom
// properties, then each chrome child with all its attributes, text and SVG. Consumer content, comments, whitespace and
// the root's tag (`div` or `phone-sim`) are left out, so every renderer's markup compares with every other's.
import { Window } from "happy-dom";
import { HEADER_ATTRS, HOME_INDICATOR_ATTRS, STATUS_BAR_ATTRS, SYSTEM_LAYER_ATTRS, resolvePhoneView, statusBarHtml, styleVarsToString, type PhoneSimOptions } from "../../src/internal/view.js";

const CHROME = ["data-phone-sim-status-bar", "data-phone-sim-header", "data-phone-sim-home-indicator", "data-phone-sim-layer", "data-phone-sim-cutout"];
/** Marks the client side puts on the root, which no renderer draws. */
const CLIENT_MARKS = ["data-phone-sim-swipe", "data-phone-sim-motion", "data-phone-sim-drawn", "data-phone-sim-moved", "data-phone-sim-undressed", "data-phone-sim-reshaped"];

const sortedAttrs = (el: Element, keep: (name: string) => boolean): string =>
  Array.from(el.attributes)
    .filter((a) => keep(a.name) && a.name !== "slot")
    .map((a) => `${a.name}=${JSON.stringify(a.value)}`)
    .sort()
    .join(" ");

function node(el: Element): string {
  const children: string[] = [];
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === 1) children.push(node(child as Element));
    else if (child.nodeType === 3 && (child.textContent ?? "").trim() !== "") children.push(JSON.stringify((child.textContent ?? "").trim()));
  }
  // The header's content is the consumer's.
  const inner = el.hasAttribute("data-phone-sim-header") ? "…" : children.join("");
  return `<${el.tagName.toLowerCase()} ${sortedAttrs(el, () => true)}>${inner}</>`;
}

/** The chrome structure of the first frame root in `html`. */
export function frameStructure(html: string): string {
  const win = new Window();
  win.document.body.innerHTML = html;
  const root = win.document.querySelector("[data-phone-sim]");
  if (root === null) throw new Error(`no frame root in: ${html.slice(0, 200)}`);
  return rootStructure(root as unknown as Element);
}

/** The same for a live element. */
export function rootStructure(root: Element): string {
  const style = (root.getAttribute("style") ?? "")
    .split(";")
    .map((part) => part.trim().replace(/\s*:\s*/, ":"))
    .filter((part) => part.startsWith("--phone-sim-") && !part.startsWith("--phone-sim-scale"))
    .sort()
    .join(";");
  // `<phone-sim>` never detaches a `slot="header"` child: while inactive, styles.css hides it instead.
  const inactive = root.getAttribute("data-phone-sim") === "inactive";
  const chrome = Array.from(root.children)
    .filter((child) => CHROME.some((name) => child.hasAttribute(name)))
    .filter((child) => !(inactive && child.getAttribute("slot") === "header"))
    .map(node)
    .join("");
  return `ROOT ${sortedAttrs(root, (name) => name.startsWith("data-phone-sim") && !CLIENT_MARKS.includes(name))} {${style}} ${chrome}`;
}

const attrs = (a: Readonly<Record<string, string>>): string =>
  Object.entries(a)
    .map(([k, v]) => ` ${k}="${v}"`)
    .join("");

/** The structure every renderer must produce for `options` (and a header when `header` is true). */
export function expectedStructure(options: PhoneSimOptions, header = false): string {
  const view = resolvePhoneView(options);
  const style = styleVarsToString(view.styleVars);
  let html = `<div${attrs(view.rootAttrs)}${style ? ` style="${style}"` : ""}>`;
  if (view.cutout !== null) html += `<div${attrs(STATUS_BAR_ATTRS)}>${statusBarHtml(view)}</div>`;
  if (view.cutout !== null && header) html += `<div${attrs(HEADER_ATTRS)}>h</div>`;
  html += `<p>content</p>`;
  if (view.cutout !== null) html += [HOME_INDICATOR_ATTRS, SYSTEM_LAYER_ATTRS, view.cutout].map((part) => `<div${attrs(part)}></div>`).join("");
  return frameStructure(`${html}</div>`);
}

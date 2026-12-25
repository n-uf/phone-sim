// The frame's chrome as plain data, so every renderer draws the same elements, attributes and SVG paths. Internal:
// renderers import it by relative path; it is not part of the public entry.
import type { PhoneGeometry } from "./geometry.js";
import { PHONE_ICONS, type PhoneIcon } from "./icons.js";

/** An element of the chrome: tag, attributes in order, children. */
export interface ChromeNode {
  readonly tag: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly children: ReadonlyArray<ChromeNode | string>;
}

export const SVG_NS = "http://www.w3.org/2000/svg";

/** Attributes of the status bar element. */
export const STATUS_BAR_ATTRS: Readonly<Record<string, string>> = Object.freeze({
  "data-phone-sim-status-bar": "",
  "data-phone-sim-keep": "",
  "aria-hidden": "true",
});

/** Attributes of the header wrapper. */
export const HEADER_ATTRS: Readonly<Record<string, string>> = Object.freeze({
  "data-phone-sim-header": "",
  "data-phone-sim-keep": "",
});

/** Attributes of the home indicator element. */
export const HOME_INDICATOR_ATTRS: Readonly<Record<string, string>> = Object.freeze({
  "data-phone-sim-home-indicator": "",
  "data-phone-sim-keep": "",
  "aria-hidden": "true",
});

function icon(name: string, data: PhoneIcon): ChromeNode {
  return {
    tag: "svg",
    attrs: {
      "data-phone-sim-icon": name,
      width: String(data.width),
      height: String(data.height),
      viewBox: data.viewBox,
      focusable: "false",
      ...data.attrs,
    },
    children: data.shapes.map((shape) => ({ tag: shape.tag, attrs: shape.attrs, children: [] })),
  };
}

/** The empty layer above the page and the bars, under the cutout, where later entries draw. */
export const SYSTEM_LAYER_ATTRS: Readonly<Record<string, string>> = Object.freeze({
  "data-phone-sim-layer": "system",
  "data-phone-sim-keep": "",
});

/** Attributes of the cutout element, by the kind drawn. It is always there; `"none"` is not seen. */
export const cutoutAttrs = (geometry: PhoneGeometry): Readonly<Record<string, string>> => ({
  "data-phone-sim-cutout": geometry.cutout?.kind ?? "none",
  "data-phone-sim-keep": "",
  "aria-hidden": "true",
});

/** The status bar's children: the time and the indicators. styles.css hides them while the bar is off. */
export function statusBarChildren(time: string): readonly ChromeNode[] {
  return [
    { tag: "span", attrs: { "data-phone-sim-time": "" }, children: [time] },
    {
      tag: "span",
      attrs: { "data-phone-sim-indicators": "" },
      children: [icon("signal", PHONE_ICONS.signal), icon("wifi", PHONE_ICONS.wifi), icon("battery", PHONE_ICONS.battery), icon("ring", PHONE_ICONS.ring)],
    },
  ];
}

const escapeText = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (text: string): string => escapeText(text).replace(/"/g, "&quot;");

/**
 * Chrome nodes as HTML, written the way a browser serializes them (double quotes, explicit end tags), so a client can
 * compare a server-rendered status bar's `innerHTML` with its own and keep it when they match.
 */
export function renderChromeHtml(nodes: ReadonlyArray<ChromeNode | string>): string {
  let html = "";
  for (const node of nodes) {
    if (typeof node === "string") {
      html += escapeText(node);
      continue;
    }
    let attrs = "";
    for (const [name, value] of Object.entries(node.attrs)) attrs += ` ${name}="${escapeAttr(value)}"`;
    html += `<${node.tag}${attrs}>${renderChromeHtml(node.children)}</${node.tag}>`;
  }
  return html;
}

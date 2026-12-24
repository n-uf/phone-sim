// The name "phone-sim" never breaks after its hyphen: in running text it is `<no-break>phone-sim</no-break>`, which
// src/styles/site.css keeps on one line. The hyphen stays the plain one, for whoever copies the name or looks for it. It is
// put in where a text still is a text: Markdown pages by {@link keepName}, questions and takeaways by inlineHtml (./jsonld.mjs),
// and what a page takes from a string by src/components/Named.astro. Never in finished HTML.
import { NAME } from "./site.mjs";

/** The name alone: no address, no file, and not the package's `@n-uf/phone-sim`. */
const ALONE = /(?<![\w@/.=?#-])(phone-sim)(?![\w/&=-]|\.\w)/;

/** A text cut into the name, each time it stands alone, and what is between. @param {string} text @returns {string[]} */
export const nameParts = (text) => text.split(ALONE).filter((part) => part !== "");

/** The step for Markdown pages, a plugin of the processor in astro.config.mjs. Code is no running text. */
export const keepName = {
  name: "keep-name",
  /** @param {any} node @param {any} context */
  text(node, context) {
    const parts = nameParts(node.value);
    if (!parts.includes(NAME)) return;
    for (let above = context.parent(node); above !== undefined; above = context.parent(above)) if (above.tagName === "code" || above.tagName === "pre") return;
    context.replaceNode(
      node,
      parts.map((value) => (value === NAME ? { type: "element", tagName: "no-break", properties: {}, children: [{ type: "text", value }] } : { type: "text", value })),
    );
  },
};

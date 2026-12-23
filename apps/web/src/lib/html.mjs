// Small changes to the HTML of a rendered markdown body. Plain JS with no Astro imports, so the tests run it with node.

/** Links to another host open in a new tab. `site` is this site's origin. */
export function externalLinks(/** @type {string} */ html, /** @type {string} */ site) {
  return html.replace(/<a\b([^>]*?\shref="(https?:\/\/[^"]*)"[^>]*)>/gi, (tag, attrs, href) =>
    new URL(href.replace(/&amp;/g, "&")).origin === site || /\starget=/i.test(attrs) ? tag : `<a${attrs} target="_blank" rel="noopener">`,
  );
}

/** Each h2 and h3 with an id links to itself. A heading that already holds a link is left alone. */
export const headingLinks = (/** @type {string} */ html) =>
  html.replace(/<(h[23])\b([^>]*?\sid="([^"]+)"[^>]*)>([\s\S]*?)<\/\1>/gi, (tag, name, attrs, id, inner) =>
    /<a\b/i.test(inner) ? tag : `<${name}${attrs}><a href="#${id}">${inner}</a></${name}>`,
  );

/** A wide table scrolls in its own box, not the page. */
export const scrollTables = (/** @type {string} */ html) =>
  html.replace(/<table\b[\s\S]*?<\/table>/gi, (table) => `<div class="table-wrap" tabindex="0" role="region" aria-label="Table">${table}</div>`);

/** All of the above: what a page's body needs before it is shown. */
export const pageHtml = (/** @type {string} */ html, /** @type {string} */ site) => scrollTables(headingLinks(externalLinks(html, site)));

/** The first paragraph, and what follows it. @returns {[string, string]} */
export function splitLead(/** @type {string} */ html) {
  const at = /^\s*<p\b/i.test(html) ? html.indexOf("</p>") + 4 : 0;
  return [html.slice(0, at), html.slice(at)];
}

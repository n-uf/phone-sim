// Structured data (JSON-LD). The Organization node is the one every n-uf site uses. Plain JS with no Astro imports.
import { nameParts } from "./name.mjs";
import { NAME, OG_IMAGE, PACKAGE, REPO, SITE } from "./site.mjs";

const context = "https://schema.org";

export const ORG_ID = "https://n-uf.com/#org";
export const WEBSITE_ID = `${SITE}/#website`;
const orgRef = { "@id": ORG_ID };

export const organization = {
  "@context": context,
  "@type": "Organization",
  "@id": ORG_ID,
  name: "n-uf",
  url: "https://n-uf.com",
  sameAs: ["https://github.com/n-uf"],
};

export const website = {
  "@context": context,
  "@type": "WebSite",
  "@id": WEBSITE_ID,
  name: NAME,
  url: `${SITE}/`,
  publisher: orgRef,
};

export const sourceCode = (/** @type {string} */ description) => ({
  "@context": context,
  "@type": "SoftwareSourceCode",
  "@id": `${SITE}/#code`,
  name: PACKAGE,
  description,
  url: `${SITE}/`,
  codeRepository: REPO,
  license: "https://spdx.org/licenses/MIT",
  author: orgRef,
});

const abs = (/** @type {string} */ path) => new URL(path, SITE).href;
const day = (/** @type {Date} */ date) => date.toISOString().slice(0, 10);

/** Text for JSON-LD from the same string the page shows: no <code> tags, plain spaces and hyphens. */
export const plainText = (/** @type {string} */ text) =>
  text.replace(/<\/?code>/gi, "").replace(/\u00a0/g, " ").replace(/\u2011/g, "-");

const escaped = (/** @type {string} */ text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The same string as page HTML: everything escaped, except <code>; the site's name outside of code stays on one line. */
export const inlineHtml = (/** @type {string} */ text) =>
  text
    .split(/<code>([\s\S]*?)<\/code>/i)
    .map((part, i) => (i % 2 === 1 ? `<code>${escaped(part)}</code>` : nameParts(part).map((one) => (one === NAME ? `<no-break>${one}</no-break>` : escaped(one))).join("")))
    .join("");

/**
 * An answer as page HTML, with a sentence after its first one that leads to a guide. Only the page has that sentence.
 * @param {string} text @param {{ href: string, label: string, rest: string }} [guide]
 */
export function answerHtml(text, guide) {
  if (guide === undefined) return inlineHtml(text);
  const end = text.indexOf(". ") + 1;
  return `${inlineHtml(text.slice(0, end))} <a href="${guide.href}">${inlineHtml(guide.label)}</a>${inlineHtml(guide.rest)}${inlineHtml(text.slice(end))}`;
}

export const webPage = ({ path, name, description, type = "WebPage" }) => ({
  "@context": context,
  "@type": type,
  "@id": `${abs(path)}#webpage`,
  url: abs(path),
  name,
  description,
  inLanguage: "en",
  isPartOf: { "@id": WEBSITE_ID },
  author: orgRef,
  publisher: orgRef,
});

export const article = ({ path, headline, description, published, updated, image = OG_IMAGE }) => ({
  "@context": context,
  "@type": "Article",
  "@id": `${abs(path)}#article`,
  headline,
  description,
  image: abs(image),
  datePublished: day(published),
  dateModified: day(updated),
  inLanguage: "en",
  isPartOf: { "@id": WEBSITE_ID },
  author: orgRef,
  publisher: orgRef,
  mainEntityOfPage: abs(path),
});

export const breadcrumbs = (/** @type {{ name: string, path: string }[]} */ items) => ({
  "@context": context,
  "@type": "BreadcrumbList",
  itemListElement: items.map((crumb, i) => ({ "@type": "ListItem", position: i + 1, name: crumb.name, item: abs(crumb.path) })),
});

/** @param {{ q: string, a: string }[]} faq the array the page shows */
export const faqPage = (faq) => ({
  "@context": context,
  "@type": "FAQPage",
  mainEntity: faq.map(({ q, a }) => ({
    "@type": "Question",
    name: plainText(q),
    acceptedAnswer: { "@type": "Answer", text: plainText(a) },
  })),
});

/** JSON for a <script> element: no string in it can close the tag. */
export const scriptJson = (/** @type {object} */ node) => JSON.stringify(node).replace(/</g, "\\u003c");

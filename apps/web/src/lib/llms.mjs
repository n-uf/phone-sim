// The text of /llms.txt: a summary for AI tools, then every live page with its address and a line about it. The
// summary, pages and sections come in as arguments; a section with no page is left out.

/**
 * @typedef {{ path: string, title: string, description: string }} LlmsPage
 * @param {object} options
 * @param {string} options.site the site's origin (no trailing slash)
 * @param {string} options.name
 * @param {string} options.summary
 * @param {LlmsPage[]} options.pages the fixed pages
 * @param {{ heading: string, index: LlmsPage, pages: LlmsPage[] }[]} [options.sections] the content sections
 */
export function llmsTxt({ site, name, summary, pages, sections = [] }) {
  const line = (/** @type {LlmsPage} */ p) => `- [${p.title}](${site}${p.path}): ${p.description}`;
  const out = [`# ${name}`, "", `> ${summary}`, "", "## Pages", "", ...pages.map(line)];
  for (const section of sections) {
    if (section.pages.length === 0) continue;
    out.push("", `## ${section.heading}`, "", line(section.index), ...section.pages.map(line));
  }
  return out.join("\n") + "\n";
}

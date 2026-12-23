// The site's fixed facts, shared by the Astro pages, the config, llms.txt and the build checks. Plain JS with no Astro
// imports, so the tests run it with node.
//
// TEMPORARY WORDING: the descriptions are lifted from the repository README. The titles, headings and section paths
// wait for the approved keyword plan and HTML sketch.

export const SITE = "https://phone-sim.n-uf.com";
export const NAME = "phone-sim";
export const PACKAGE = "@n-uf/phone-sim";
export const REPO = "https://github.com/n-uf/phone-sim";

/** 120 to 155 characters, plain README wording. */
export const DESCRIPTION =
  "A phone frame for web pages, and mouse drags that swipe as a finger does. One package, zero dependencies, for vanilla DOM, React, Vue, Svelte and Astro.";

/**
 * The content sections: the folder under src/content (also the URL segment) and the collection name. Each description
 * is its list page's, so 120 to 155 characters.
 */
export const SECTIONS = [
  {
    dir: "blog",
    collection: "blog",
    title: "Blog",
    description: "Articles about phone-sim: a phone frame for web pages, with device presets and desktop mouse drags that swipe as a finger does.",
  },
  {
    dir: "use-cases",
    collection: "useCases",
    title: "Use cases",
    description: "Use cases for phone-sim: a phone frame for web pages, with device presets and desktop mouse drags that swipe as a finger does.",
  },
];

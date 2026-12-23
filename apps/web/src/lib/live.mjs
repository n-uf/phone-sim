// The one rule for what is live, used wherever a page can appear: routes, sitemap, lists, related links, llms.txt and
// nav. Plain JS with no Astro imports, so the config, the build checks and the tests run it too.

/** A page is live unless its front matter says `draft: true`. */
export const isLive = (/** @type {{ data: { draft?: boolean } }} */ entry) => entry.data.draft !== true;

/**
 * Does this build render drafts (with `noindex` and a "Scheduled for" badge)? Dev and Vercel previews do; production
 * and a plain local `astro build` do not.
 * @param {{ dev?: boolean, vercelEnv?: string }} env
 */
export const showsDrafts = ({ dev = false, vercelEnv } = {}) => dev || vercelEnv === "preview";

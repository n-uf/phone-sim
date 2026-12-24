// @ts-check
import { fileURLToPath } from "node:url";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import svelte from "@astrojs/svelte";
import vue from "@astrojs/vue";
import { defineConfig } from "astro/config";
import { clientChosen } from "./src/lib/client-chosen.mjs";
import { CODE_THEMES } from "./src/lib/code-theme.mjs";
import { buildLastmod, draftUrls, lastmodSerialize } from "./src/lib/lastmod.mjs";
import { partAddress } from "./src/lib/part-address.mjs";
import { SITE } from "./src/lib/site.mjs";
import { librarySizes } from "./src/lib/sizes.mjs";

const root = fileURLToPath(new URL(".", import.meta.url));
// lastmod comes from the `updated` date of live content only: a build time is not a change date
const lastmod = buildLastmod({ site: SITE, root });
// drafts are built in dev and previews; they stay out of the sitemap there too
const drafts = draftUrls({ site: SITE, root });

export default defineConfig({
  site: SITE,
  trailingSlash: "always",
  integrations: [
    react(),
    vue(),
    svelte(),
    clientChosen(),
    // the pages under /examples/ are shown inside the demos' iframes, not found by search
    sitemap({ filter: (page) => !drafts.has(page) && !page.startsWith(`${SITE}/examples/`), serialize: lastmodSerialize(lastmod) }),
  ],
  // straight quotes stay as written, and code carries the colours of both themes (src/styles/site.css picks one)
  markdown: {
    smartypants: false,
    shikiConfig: { themes: CODE_THEMES, defaultColor: false },
  },
  // the sizes the pages state are measured, never typed
  vite: { plugins: [librarySizes(), partAddress()] },
  build: { inlineStylesheets: "always" },
  devToolbar: { enabled: false },
});

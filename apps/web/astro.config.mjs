// @ts-check
import { fileURLToPath } from "node:url";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import svelte from "@astrojs/svelte";
import vue from "@astrojs/vue";
import { defineConfig } from "astro/config";
import { buildLastmod, draftUrls, lastmodSerialize } from "./src/lib/lastmod.mjs";
import { SITE } from "./src/lib/site.mjs";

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
    sitemap({ filter: (page) => !drafts.has(page), serialize: lastmodSerialize(lastmod) }),
  ],
  build: { inlineStylesheets: "always" },
  devToolbar: { enabled: false },
});

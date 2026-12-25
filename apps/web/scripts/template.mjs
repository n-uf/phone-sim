#!/usr/bin/env node
// Builds the landing page of templates/app-landing-page into public/examples/app-landing-page/, where the use case of that name
// shows it. Runs before `astro build` and `astro dev` (see package.json); what it writes is not in Git.
//
// The page is built from its source with this repository's phone-sim, and the app in it is taken as it lies in the template:
// that one is an Expo build, which takes minutes and hundreds of megabytes (`npm run app` there). Such a build has its own
// address in it, `/app`, and here it lies in a folder.
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { TEMPLATE_PATH } from "../src/components/demos/landing/parts.mjs";
import { GUARD } from "../src/lib/guard.mjs";
import { OG_IMAGE } from "../src/lib/site.mjs";

const web = fileURLToPath(new URL("..", import.meta.url));
const template = fileURLToPath(new URL("../../../templates/app-landing-page", import.meta.url));

/** `text` of the app's build, which lies in `folder` now: `/examples/x/` in place of `/`. @param {string} text @param {string} folder */
export const moved = (text, folder) => text.replaceAll('"/app/', `"${folder}app/`);

/** An example is not to be found by search, and one that is shared has the site's picture. It is a page of this site, too: see GUARD. @param {string} html */
export const asExample = (html) =>
  html.replace("<head>", `<head>\n    <script>${GUARD}</script>\n    <meta name="robots" content="noindex" />${["og:image", "twitter:image"].map((name) => `\n    <meta ${name.startsWith("og") ? "property" : "name"}="${name}" content="${OG_IMAGE}" />`).join("")}`);

/** `astro dev` doesn't look for the page in a folder of public/, as every host does; for astro.config.mjs. */
export const templateInDev = {
  name: "template-in-dev",
  configureServer(/** @type {import("vite").ViteDevServer} */ server) {
    server.middlewares.use((request, _response, next) => {
      const [path] = (request.url ?? "").split("?");
      if (path === TEMPLATE_PATH || path === `${TEMPLATE_PATH}app/`) request.url = `${path}index.html`;
      next();
    });
  },
};

export async function buildTemplate(out = join(web, "public", TEMPLATE_PATH)) {
  rmSync(out, { recursive: true, force: true });
  await build({
    root: template,
    configFile: join(template, "vite.config.js"),
    logLevel: "warn",
    build: { outDir: out, emptyOutDir: true },
    plugins: [
      {
        name: "this-repository",
        enforce: "pre",
        // The template asks for the published package, which isn't installed there.
        resolveId(id) {
          return id.startsWith("@n-uf/phone-sim") ? this.resolve(id, join(web, "package.json"), { skipSelf: true }) : null;
        },
      },
    ],
  });
  for (const name of readdirSync(join(out, "app"), { recursive: true, encoding: "utf8" })) {
    if (!/\.(js|html)$/.test(name)) continue;
    const file = join(out, "app", name);
    writeFileSync(file, moved(readFileSync(file, "utf8"), TEMPLATE_PATH));
  }
  for (const name of ["index.html", "privacy/index.html", "app/index.html"]) writeFileSync(join(out, name), asExample(readFileSync(join(out, name), "utf8")));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildTemplate();

import { fileURLToPath } from "node:url";

const page = (/** @type {string} */ path) => fileURLToPath(new URL(path, import.meta.url));

/**
 * `/app/` is the app, here as on any web host: Vite would answer with this page instead. The phone asks for the folder and not for
 * `index.html` in it, which a router such as Expo Router would take for a path of the app.
 * @param {{ middlewares: { use(run: (request: { url?: string }, response: unknown, next: () => void) => void): unknown } }} server
 */
const appFolder = (server) =>
  void server.middlewares.use((request, _response, next) => {
    request.url = request.url?.replace(/\/app\/(?=\?|$)/, "/app/index.html");
    next();
  });

/** @type {import("vite").UserConfig} */
export default {
  // The page may lie in any folder of a site. The app may not: see "In a folder" in README.md.
  base: "./",
  build: { rolldownOptions: { input: [page("index.html"), page("privacy/index.html")] } },
  plugins: [{ name: "app-folder", configureServer: appFolder, configurePreviewServer: appFolder }],
};

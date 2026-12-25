import { fileURLToPath } from "node:url";

const page = (/** @type {string} */ path) => fileURLToPath(new URL(path, import.meta.url));

/** @type {import("vite").UserConfig} */
export default {
  // The page may lie in any folder of a site. The app may not: see "In a folder" in README.md.
  base: "./",
  build: { rolldownOptions: { input: [page("index.html"), page("privacy/index.html")] } },
};

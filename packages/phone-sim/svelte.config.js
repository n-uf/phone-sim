import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

// TypeScript in components is stripped when packaging, so the published `.svelte` files are plain JavaScript.
export default {
  preprocess: vitePreprocess({ script: true }),
};

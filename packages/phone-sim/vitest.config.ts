import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

// Three projects: the core and DOM tests (node or happy-dom per file), and Svelte compiled for the client and for the
// server. Framework tests import the built dist/, so run `pnpm build` first. Astro has its own config
// (vitest.astro.config.ts).
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
          exclude: ["test/svelte.*.test.ts", "test/astro.*.test.ts"],
          globalSetup: ["test/helpers/require-dist.ts"],
        },
      },
      {
        plugins: [svelte()],
        resolve: { conditions: ["browser"] },
        test: {
          name: "svelte-client",
          include: ["test/svelte.client.test.ts"],
          environment: "happy-dom",
          globalSetup: ["test/helpers/require-dist.ts"],
        },
      },
      {
        plugins: [svelte()],
        test: {
          name: "svelte-ssr",
          include: ["test/svelte.ssr.test.ts"],
          environment: "node",
          globalSetup: ["test/helpers/require-dist.ts"],
        },
      },
    ],
  },
});

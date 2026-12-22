import { getViteConfig } from "astro/config";

// The Astro components, rendered with Astro's container from the built package (run `pnpm build` first).
export default getViteConfig({
  test: {
    name: "astro",
    include: ["test/astro.*.test.ts"],
    globalSetup: ["test/helpers/require-dist.ts"],
  },
});

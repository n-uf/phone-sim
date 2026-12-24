import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "**/.astro/**", "**/.svelte-kit/**", "**/*.svelte", "**/*.astro"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx,mts}"],
    languageOptions: { globals: { ...globals.browser } },
    rules: {
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    files: ["**/*.{js,mjs}", "**/scripts/**"],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ["playground/scripts/**", "apps/web/scripts/{stage-spec,render-og}.mjs"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
);

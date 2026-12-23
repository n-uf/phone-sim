// The five renderers of the live demo: tab label, subpath import and usage snippet. The snippets keep README.md's
// import lines and header mechanism; scripts/demo-five-frameworks.test.mjs fails when they drift from it.

/**
 * @typedef {{ id: "html" | "react" | "vue" | "svelte" | "astro", label: string, importPath: string, snippet: string }}
 *   Renderer
 */

/** Needed once by every renderer. */
export const STYLES_IMPORT = 'import "@n-uf/phone-sim/styles.css";';

/** @type {readonly Renderer[]} */
export const RENDERERS = [
  {
    id: "html",
    label: "HTML",
    importPath: "@n-uf/phone-sim/element/register",
    snippet: `<script type="module">
  import "@n-uf/phone-sim/element/register";
</script>

<phone-sim preset="iphone">
  <nav slot="header">Menu</nav>
  <main>…</main>
</phone-sim>`,
  },
  {
    id: "react",
    label: "React",
    importPath: "@n-uf/phone-sim/react",
    snippet: `import { PhoneSim } from "@n-uf/phone-sim/react";

<PhoneSim
  preset="iphone"
  active={active}
  header={<nav>Menu</nav>}
>
  <App />
</PhoneSim>;`,
  },
  {
    id: "vue",
    label: "Vue",
    importPath: "@n-uf/phone-sim/vue",
    snippet: `<script setup>
import { PhoneSim } from "@n-uf/phone-sim/vue";
</script>

<template>
  <PhoneSim preset="iphone" :active="active">
    <template #header><nav>Menu</nav></template>
    <App />
  </PhoneSim>
</template>`,
  },
  {
    id: "svelte",
    label: "Svelte",
    importPath: "@n-uf/phone-sim/svelte",
    snippet: `<script>
  import { PhoneSim } from "@n-uf/phone-sim/svelte";
  let active = $state(true);
</script>

<PhoneSim preset="iphone" {active}>
  {#snippet header()}<nav>Menu</nav>{/snippet}
  <App />
</PhoneSim>`,
  },
  {
    id: "astro",
    label: "Astro",
    importPath: "@n-uf/phone-sim/astro",
    snippet: `---
import PhoneSim from "@n-uf/phone-sim/astro";
---

<PhoneSim preset="iphone" interactive={false}>
  <nav slot="header">Menu</nav>
  <main>…</main>
</PhoneSim>`,
  },
];

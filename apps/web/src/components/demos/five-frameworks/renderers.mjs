// The five frameworks of the live demo and the code for each. The snippets keep README.md's import lines and header
// mechanism; scripts/demo-five-frameworks.test.mjs fails when they drift from it.

/** @typedef {"html" | "react" | "vue" | "svelte" | "astro"} RendererId */
/** @typedef {{ id: RendererId, label: string, snippet: string }} Renderer */

/** @type {readonly Renderer[]} */
export const RENDERERS = [
  {
    id: "html",
    label: "HTML",
    snippet: `<script type="module">
  import "@n-uf/phone-sim/element/register";
</script>

<phone-sim preset="iphone-18-pro">
  <nav slot="header">Menu</nav>
  <main>…</main>
</phone-sim>`,
  },
  {
    id: "react",
    label: "React",
    snippet: `import { PhoneSim } from "@n-uf/phone-sim/react";

<PhoneSim
  preset="iphone-18-pro"
  active={active}
  header={<nav>Menu</nav>}
>
  <App />
</PhoneSim>;`,
  },
  {
    id: "vue",
    label: "Vue",
    snippet: `<script setup>
import { PhoneSim } from "@n-uf/phone-sim/vue";
</script>

<template>
  <PhoneSim preset="iphone-18-pro" :active="active">
    <template #header><nav>Menu</nav></template>
    <App />
  </PhoneSim>
</template>`,
  },
  {
    id: "svelte",
    label: "Svelte",
    snippet: `<script>
  import { PhoneSim } from "@n-uf/phone-sim/svelte";
  let active = $state(true);
</script>

<PhoneSim preset="iphone-18-pro" {active}>
  {#snippet header()}<nav>Menu</nav>{/snippet}
  <App />
</PhoneSim>`,
  },
  {
    id: "astro",
    label: "Astro",
    snippet: `---
import PhoneSim from "@n-uf/phone-sim/astro";
---

<PhoneSim preset="iphone-18-pro" interactive={false}>
  <nav slot="header">Menu</nav>
  <main>…</main>
</PhoneSim>`,
  },
];

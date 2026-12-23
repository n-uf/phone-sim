<script setup>
// The screen keeps its own state, so a count that survives the toggle shows the screen was never remounted.
import { ref } from "vue";
import { SCREEN } from "./screen.mjs";

const count = ref(0);
</script>

<template>
  <main class="ff-screen">
    <div class="ff-card">
      <span class="ff-card-label">{{ SCREEN.countLabel }}</span>
      <output class="ff-count" data-ff-count>{{ count }}</output>
      <button type="button" class="ff-button ff-primary" data-ff-add @click="count++">{{ SCREEN.action }}</button>
    </div>
    <ul class="ff-rows">
      <li v-for="row in SCREEN.rows" :key="row">{{ row }}</li>
    </ul>
  </main>
</template>

<script setup>
// Its count is a ref of its own: turning the frame off and on never mounts it again.
import { ref } from "vue";
import { ACTION, APPS, disc } from "./app.mjs";

const count = ref(0);
</script>

<template>
  <div class="dp-app fw-app">
    <p class="fw-name">{{ APPS.vue.name }}</p>
    <div class="fw-number">
      <span class="fw-disc" :style="disc(count)"></span>
      <output class="fw-count">{{ count }}</output>
    </div>
    <p class="fw-line">{{ APPS.vue.line }}</p>
    <button type="button" class="fw-add" @click="count++">{{ ACTION }}</button>
  </div>
</template>

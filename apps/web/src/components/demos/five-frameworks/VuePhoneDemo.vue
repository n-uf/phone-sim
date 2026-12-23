<script setup>
import { ref } from "vue";
import { PhoneSim } from "@n-uf/phone-sim/vue";
import "@n-uf/phone-sim/styles.css";
import "./demo.css";
import VueCounterScreen from "./VueCounterScreen.vue";
import { SCREEN } from "./screen.mjs";

const active = ref(true);
</script>

<template>
  <div class="ff ff-demo" data-ff-demo="vue">
    <div class="ff-controls">
      <button type="button" class="ff-button" :aria-pressed="active" data-ff-toggle @click="active = !active">
        Phone frame<span class="ff-switch" aria-hidden="true"></span>
      </button>
    </div>
    <div class="ff-stage">
      <PhoneSim preset="iphone" overscroll="none" class="ff-phone" :active="active">
        <template #header>
          <div class="ff-nav">{{ SCREEN.title }}</div>
        </template>
        <VueCounterScreen />
      </PhoneSim>
    </div>
    <p class="ff-note">{{ SCREEN.keptNote }}</p>
  </div>
</template>

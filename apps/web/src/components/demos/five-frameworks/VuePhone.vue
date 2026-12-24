<script setup>
import { nextTick, onMounted, onUnmounted, shallowRef } from "vue";
import { PhoneSim } from "@n-uf/phone-sim/vue";
import { FIRST, hear, runs, shownNow } from "./frame";
import VueApp from "./VueApp.vue";

const shown = shallowRef(FIRST);
const follow = () => (shown.value = shownNow());
let leave;
onMounted(async () => {
  leave = hear(follow);
  follow();
  await nextTick();
  runs("vue");
});
onUnmounted(() => leave?.());
</script>

<template>
  <PhoneSim v-bind="shown" surface="dark" viewport-fit="cover" fit="none" overscroll="none"><VueApp /></PhoneSim>
</template>

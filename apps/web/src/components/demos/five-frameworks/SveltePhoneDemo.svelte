<script>
  import { PhoneSim } from "@n-uf/phone-sim/svelte";
  import "@n-uf/phone-sim/styles.css";
  import "./demo.css";
  import SvelteCounterScreen from "./SvelteCounterScreen.svelte";
  import { SCREEN } from "./screen.mjs";

  let active = $state(true);
</script>

<div class="ff ff-demo" data-ff-demo="svelte">
  <div class="ff-controls">
    <button type="button" class="ff-button" aria-pressed={active} data-ff-toggle onclick={() => (active = !active)}>
      Phone frame<span class="ff-switch" aria-hidden="true"></span>
    </button>
  </div>
  <div class="ff-stage">
    <PhoneSim preset="iphone" overscroll="none" class="ff-phone" {active}>
      {#snippet header()}<div class="ff-nav">{SCREEN.title}</div>{/snippet}
      <SvelteCounterScreen />
    </PhoneSim>
  </div>
  <p class="ff-note">{SCREEN.keptNote}</p>
</div>

<script lang="ts">
  import { PhoneSim } from "../../dist/svelte/index.js";
  import Probe from "./Probe.svelte";

  let active = $state(true);
  let element: HTMLDivElement | null = $state(null);

  export function setActive(next: boolean): void {
    active = next;
  }
  export function root(): HTMLDivElement | null {
    return element;
  }
</script>

<PhoneSim {active} homeIndicator bind:element>
  {#snippet header()}<span>h</span>{/snippet}
  <Probe />
</PhoneSim>

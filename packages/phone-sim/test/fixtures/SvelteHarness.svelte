<script lang="ts">
  import { PhoneSim, type PhoneSimOptions } from "../../dist/svelte/index.js";
  import Probe from "./Probe.svelte";

  let active = $state(true);
  let options: PhoneSimOptions = $state.raw({});
  let element: HTMLDivElement | null = $state(null);

  export function setActive(next: boolean): void {
    active = next;
  }
  export function setOptions(next: PhoneSimOptions): void {
    options = next;
  }
  export function root(): HTMLDivElement | null {
    return element;
  }
</script>

<PhoneSim {active} homeIndicator {...options} bind:element>
  {#snippet header()}<span>h</span>{/snippet}
  <Probe />
</PhoneSim>

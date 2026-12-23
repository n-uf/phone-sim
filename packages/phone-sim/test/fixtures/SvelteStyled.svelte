<script lang="ts">
  import { PhoneSim } from "../../dist/svelte/index.js";

  let style = $state("--phone-sim-bg: red");
  let element: HTMLDivElement | null = $state(null);

  export function setStyle(next: string): void {
    style = next;
  }
  export function root(): HTMLDivElement | null {
    return element;
  }
</script>

<PhoneSim fit="scale" {style} bind:element><p>page</p></PhoneSim>

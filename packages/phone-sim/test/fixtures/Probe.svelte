<script lang="ts">
  import { onMount } from "svelte";
  import { counts } from "./counts.js";

  onMount(() => {
    counts.mounted++;
    return () => {
      counts.unmounted++;
    };
  });
</script>

<div data-probe="">
  <div data-scroller="" style="overflow:auto;height:40px"><div style="height:400px">tall</div></div>
  <input />
</div>

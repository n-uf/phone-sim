<script>
  import { onMount, tick } from "svelte";
  import { PhoneSim } from "@n-uf/phone-sim/svelte";
  import { FIRST, hear, runs, shownNow } from "./frame";
  import SvelteApp from "./SvelteApp.svelte";

  let shown = $state.raw(FIRST);
  onMount(() => {
    const follow = () => (shown = shownNow());
    follow();
    void tick().then(() => runs("svelte"));
    return hear(follow);
  });
</script>

<PhoneSim {...shown} surface="dark" viewportFit="cover" fit="none" overscroll="none"><SvelteApp /></PhoneSim>

<script>
  // The screen keeps its own state, so a count that survives the toggle shows the screen was never remounted.
  import { SCREEN } from "./screen.mjs";

  let count = $state(0);
</script>

<main class="ff-screen">
  <div class="ff-card">
    <span class="ff-card-label">{SCREEN.countLabel}</span>
    <output class="ff-count" data-ff-count>{count}</output>
    <button type="button" class="ff-button ff-primary" data-ff-add onclick={() => count++}>{SCREEN.action}</button>
  </div>
  <ul class="ff-rows">
    {#each SCREEN.rows as row (row)}
      <li>{row}</li>
    {/each}
  </ul>
</main>

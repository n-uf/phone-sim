<script>
  // Its count is a rune of its own: turning the frame off and on never mounts it again.
  import { ACTION, APPS, disc } from "./app.mjs";

  let count = $state(0);
</script>

<div class="dp-app fw-app">
  <p class="fw-name">{APPS.svelte.name}</p>
  <div class="fw-number">
    <span class="fw-disc" style={disc(count)}></span>
    <output class="fw-count">{count}</output>
  </div>
  <p class="fw-line">{APPS.svelte.line}</p>
  <button type="button" class="fw-add" onclick={() => count++}>{ACTION}</button>
</div>

// What `client:chosen` (./client-chosen.mjs) does in the page.

/** @type {import("astro").ClientDirective} */
export default (load, _options, island) => {
  const around = /** @type {HTMLElement} */ (island.closest("[data-starts]"));
  let begun = false;
  const start = () => {
    if (begun) return;
    begun = true;
    // A script that didn't come is asked for again when its app is picked again.
    load().then((hydrate) => hydrate()).catch(() => (begun = false));
  };
  around.addEventListener("starts", start);
  if (around.dataset.starts === "now") start();
};

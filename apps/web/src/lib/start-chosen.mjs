// What `client:chosen` (./client-chosen.mjs) does in the page.

/** Where an island says what it is made of. */
const FILES = ["component-url", "renderer-url"];

/** @type {import("astro").ClientDirective} */
export default (load, _options, island) => {
  const around = /** @type {HTMLElement} */ (island.closest("[data-starts]"));
  let begun = false;
  let tries = 0;
  const start = async () => {
    if (begun) return;
    begun = true;
    const hydrate = await load();
    await hydrate();
  };
  // Astro says this of a script that didn't come, and nothing to us. It is asked for again when its app is picked again, at an
  // address with something new behind it: Chromium holds a file that failed for failed as long as the page is open.
  island.addEventListener("astro:hydration-error", () => {
    begun = false;
    tries += 1;
    for (const file of FILES) island.setAttribute(file, `${island.getAttribute(file)?.split("?")[0]}?again=${tries}`);
  });
  around.addEventListener("starts", start);
  if (around.dataset.starts === "now") void start();
};

// What `client:chosen` (./client-chosen.mjs) does in the page.

/** Where an island says what it is made of. */
const FILES = ["component-url", "renderer-url"];

/** @type {import("astro").ClientDirective} */
export default (load, _options, island) => {
  const around = /** @type {HTMLElement} */ (island.closest("[data-starts]"));
  let [busy, done, tries] = [false, false, 0];
  const start = async () => {
    if (busy || done) return;
    busy = true;
    // Astro says of a script that didn't come, after a second try of its own, only this; anything else is thrown.
    let lost = false;
    const lose = () => void (lost = true);
    island.addEventListener("astro:hydration-error", lose);
    try {
      const hydrate = await load();
      await hydrate();
    } catch (error) {
      lost = true;
      console.error(error);
    }
    island.removeEventListener("astro:hydration-error", lose);
    busy = false;
    done = !lost;
    if (done) return;
    // It is asked for again when its app is picked again, at an address with something new behind it: Chromium holds a file
    // that failed for failed as long as the page is open.
    tries += 1;
    for (const file of FILES) {
      const address = island.getAttribute(file);
      if (address !== null) island.setAttribute(file, `${address.split("?")[0]}?again=${tries}`);
    }
  };
  around.addEventListener("starts", start);
  if (around.dataset.starts === "now") void start();
};

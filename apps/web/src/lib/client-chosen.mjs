// `client:chosen`: an island that starts once somebody picks it. Astro's own `client:visible` starts what is in sight; the
// frameworks page has one app in sight and others that are wanted only if they are chosen. The element around the island has
// `data-starts`; to start it, the page sets that to "now" and sends the element the event `starts`.

/** @returns {import("astro").AstroIntegration} */
export const clientChosen = () => ({
  name: "client-chosen",
  hooks: {
    "astro:config:setup": ({ addClientDirective }) => addClientDirective({ name: "chosen", entrypoint: new URL("./start-chosen.mjs", import.meta.url) }),
  },
});

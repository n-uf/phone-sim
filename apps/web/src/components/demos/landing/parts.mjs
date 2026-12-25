// What the landing page's demo shows (no DOM); tested by apps/web/scripts/demo-landing.test.mjs.

/** Where scripts/template.mjs puts the built template. */
export const TEMPLATE_PATH = "/examples/app-landing-page/";

/** What one types to get it. Without a folder's name it would go into the one that one is in. */
export const GET = "npx degit n-uf/phone-sim/templates/app-landing-page my-landing-page";

/** The parts of the template that the line under it goes to: its `<section>`s in order, and its end. */
export const PARTS = Object.freeze(["Start","Swipe", "Drag", "Type", "The end"]);

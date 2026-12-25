// The site's fixed facts, shared by the Astro pages, the config, llms.txt and the build checks. Plain JS with no Astro
// imports, so the tests run it with node.

export const SITE = "https://phone-sim.n-uf.com";
export const NAME = "phone-sim";
export const PACKAGE = "@n-uf/phone-sim";
export const REPO = "https://github.com/n-uf/phone-sim";
export const NPM = "https://www.npmjs.com/package/@n-uf/phone-sim";
export const ORG_URL = "https://n-uf.com";
export const LICENSE_URL = `${REPO}/blob/main/LICENSE`;

/** Added to the addresses of the icons and the share image: raise it when scripts/render-og.mjs draws new ones. */
export const ASSET_VERSION = "?v=4";
/** The whole address of a share picture in public/. */
export const imageAt = (/** @type {string} */ path) => `${SITE}${path}${ASSET_VERSION}`;
export const OG_IMAGE = imageAt("/og.png");

/** The home page's description, also the package's in structured data and llms.txt. 120 to 155 characters. */
export const DESCRIPTION =
  "Put your live web page in a CSS phone frame on the desktop, in 2D or 3D. Light, no dependencies, for HTML, React, Vue, Svelte and Astro.";

/**
 * The content sections: the folder under src/content (also the URL segment) and the collection name. `title` is the
 * section's name in links and its list page's h1, `pageTitle` that page's <title>. Each description is its list
 * page's, so 120 to 155 characters.
 */
export const SECTIONS = [
  {
    dir: "blog",
    collection: "blog",
    title: "Blog",
    pageTitle: "Blog | phone-sim",
    description: "Articles about phone-sim: a phone frame for web pages, with device presets and desktop mouse drags that swipe as a finger does.",
  },
  {
    dir: "use-cases",
    collection: "useCases",
    title: "Use cases",
    pageTitle: "What you can build with a phone frame",
    description: "See what people build with phone-sim: a live React device mockup, and a phone preview inside your docs. Each guide has a demo and code to copy.",
  },
];

/**
 * The docs pages, in reading order. `label` is the short name in the docs menu; `useCase` is the guide each page
 * points to at its end.
 */
export const DOCS = [
  {
    path: "/docs/",
    label: "Install",
    title: "Install phone-sim and draw your first phone frame",
    description: "Install phone-sim from npm, import its stylesheet and put your first page in a phone frame. Then pick the guide for the framework you use.",
    h1: "Install phone-sim",
    useCase: "/use-cases/phone-preview-in-docs/",
  },
  {
    path: "/docs/frameworks/",
    label: "Frameworks",
    title: "Use the phone frame in HTML, React, Vue or Astro",
    description: "Add the phone frame in plain HTML, React 18 or 19, Vue 3, Svelte 5 or Astro. For each one: the import, the header and the mouse swipe, with code.",
    h1: "Use phone-sim in your framework",
    useCase: "/use-cases/react-device-mockup/",
  },
  {
    path: "/docs/phones/",
    label: "Phones and colors",
    title: "Phone sizes, camera cutouts and colors",
    description: "The nine phones phone-sim can draw, with their sizes in CSS pixels and camera cutouts. Turn them sideways, change the colors or define your own.",
    h1: "Phones, sizes and colors",
    useCase: "/use-cases/react-device-mockup/",
  },
  {
    path: "/docs/mouse-swipe/",
    label: "Mouse swipe",
    title: "Mouse swipe: events, thresholds and exclusions",
    description: "How phone-sim turns a mouse drag into a swipe: the four events your code gets, the distances that count, and how to keep an element out of it.",
    h1: "How the mouse swipe works",
    useCase: "/use-cases/react-device-mockup/",
  },
  {
    path: "/docs/mouse-as-finger/",
    label: "Mouse as a finger",
    title: "Use the mouse as a finger on a web page",
    description: "Make a desktop mouse act like a finger on your page: touch events, scrolling by drag, flicks and taps, on an element or in a page in an iframe.",
    h1: "Use the mouse as a finger",
    useCase: "/use-cases/phone-preview-in-docs/",
  },
  {
    path: "/docs/whole-site/",
    label: "Whole site",
    title: "Run a whole site inside the phone frame",
    description: "Put a page of your own site in the phone through an iframe. connectPage passes on the safe area, the fold and the Escape key, and handles links.",
    h1: "Put a whole site in the phone",
    useCase: "/use-cases/phone-preview-in-docs/",
  },
  {
    path: "/docs/keyboard/",
    label: "Keyboard",
    title: "An on-screen phone keyboard for web demos",
    description: "Draw a phone keyboard over your page when a field gets the focus. The page moves up with it, and the keys fit the field: letters, email or numbers.",
    h1: "Add the phone's keyboard",
    useCase: "/use-cases/react-device-mockup/",
  },
  {
    path: "/docs/3d/",
    label: "3D phone",
    title: "A 3D phone frame around a live web page",
    description: "Draw a 3D phone around a live web page with WebGL2 and no 3D library. Turn it, fold it, set a pose, and keep the page clickable at every angle.",
    h1: "Put a 3D body around the frame",
    useCase: "/use-cases/react-device-mockup/",
  },
  {
    path: "/docs/controls/",
    label: "Controls",
    title: "Controls to turn, tilt and fold the phone",
    description: "Add controls to a page that shows a phone: a grip to turn it, arcs to tilt and fold it, small models to pick how it is held, and a 2D and 3D switch.",
    h1: "Controls around the phone",
    useCase: "/use-cases/react-device-mockup/",
  },
];

// The words of the home page and of the stage around its phone, all in this one file. The FAQ on the page and in the
// structured data come from the same array.
import { DESCRIPTION, PACKAGE, REPO } from "./site.mjs";

export const HOME_TITLE = "CSS phone frame for your live web page | phone-sim";
export const HOME_DESCRIPTION = DESCRIPTION;
export const HOME_H1 = "Your mobile site, live on a desktop";

export const HERO = {
  text: "phone-sim puts your live web page in a CSS phone frame, with its status bar, camera cutout and home bar. The frame is light and fast: plain CSS, no images to load. Drag with the mouse and the page can follow, as it would under a finger.",
  /** The first figure is the light frame's size, which the build measures. */
  facts: { size: "frame, gzipped", dependencies: ["0", "dependencies"], body: ["3D", "if you want it"] },
  command: `npm install ${PACKAGE}`,
  links: [
    { href: "/docs/", label: "Install guide" },
    { href: REPO, label: "Source on GitHub" },
  ],
};

/** The page to play with: what the phone shows beside the words, and a part of the site on a phone. */
export const PLAY = {
  title: "This is a live page",
  text: "Real HTML under the glass. Tap it, drag it, type in it.",
  /** On a real phone, where there is no frame to write on. */
  textOnPhone: "Pick a finish and the whole site takes its color. Drag the cards sideways.",
  /** On a narrow page, below the phone. */
  textBelowPhone: "Tap it, scroll it, type in it. Drag the grip to turn the phone, or pick another one.",
  finishes: "Finish",
  cards: {
    label: "Cards, drag sideways",
    pages: [
      { title: "Drag me sideways", text: "One finger, both directions. The page decides who scrolls." },
      { title: "Hold and rotate", text: "Your finger is measured on the glass, at any angle." },
      { title: "Let it fly", text: "A quick flick keeps going, then slows down." },
    ],
  },
  options: {
    label: "What the phone draws",
    items: [
      { attribute: "status-bar", label: "Status bar" },
      { attribute: "home-indicator", label: "Home bar" },
    ],
  },
  mark: { label: "Your mark on the back", value: "phone-sim", button: "Turn over" },
};

/** The parts of the page the phone stands beside. `scene` says how it is held there. */
export const SCENES = [
  {
    spot: "landscape",
    scene: "landscape",
    title: "Upright or on their side",
    text: "Turn any phone to landscape and the page turns with it. It fills the glass from corner to corner, and the safe area keeps your content clear of the island.",
  },
  {
    spot: "finger",
    scene: "front",
    title: "Mouse drags that act like swipes",
    text: "Desktop browsers don't turn a mouse drag into a swipe. phone-sim can: one import makes the mouse a finger. Drag to scroll, flick and let it run, tap to click. Form fields and scrollbars keep working as usual.",
  },
  {
    spot: "frameworks",
    scene: "back",
    title: "The same frame in every framework",
    text: "The options have the same names and defaults everywhere, from React to plain HTML. In Astro, a frame that nobody swipes needs no JavaScript at all.",
  },
  {
    spot: "yours",
    scene: "layers",
    title: "Your page stays your page",
    text: "Ordinary HTML and CSS around your own markup. Turning, folding or switching the frame never loads it again. It's a frame, not an emulator: your page still runs in the desktop browser you're using.",
    count: { label: "Counted", hint: "Count here, then switch views." },
  },
];

/** What each part weighs. The numbers are measured from the library's build (./sizes.mjs). */
export const SIZES = {
  title: "A light frame, and a 3D one",
  text: "The light frame is plain HTML and CSS with the same finishes. The 3D body is a separate import that loads on top of it, so a page that doesn't need it never pays for it.",
  rows: [
    { part: "frame", label: "Light frame", note: "Nine phones, eight finishes, with the mouse swipe" },
    { part: "3d", label: "3D body", note: "Turning, folding, the ring of light" },
    { part: "touch", label: "Finger", note: "Scroll, flick and tap with the mouse, at any angle" },
  ],
  turn: { side: "Turn it on its side", upright: "Turn it upright" },
  screen: { title: "No WebGL here", text: "The light frame: metal, glass and buttons in CSS alone." },
};

export const USE = {
  title: "See it in use",
  links: [
    { href: "https://hypr-tiling.n-uf.com/phone", label: "hypr-tiling's phone view", note: "A whole React layout in the frame." },
    { href: "/use-cases/react-device-mockup/", label: "Build a React device mockup", note: "Your own components on a phone, live." },
    { href: "/use-cases/phone-preview-in-docs/", label: "Show a phone preview in your docs", note: "A component in the frame, or a whole page in an iframe." },
    { href: "/docs/3d/", label: "Put a 3D body around the frame", note: "It turns and folds around the same live page." },
  ],
};

/** The controls around the phone. Postures go by the library's ids. */
export const STAGE = {
  label: "The phone and its controls",
  page: "This site on a phone",
  lost: "The page didn't load in the phone. Try Mobile again in a moment.",
  flat: "The 3D phone didn't load. Try 3D again in a moment.",
  view: { label: "View", desktop: "Desktop", mobile: "Mobile" },
  depth: { label: "How the phone is drawn", light: "2D", body: "3D", none: "3D needs WebGL2, which this browser doesn't offer" },
  postures: {
    label: "How the phone is held",
    words: { front: "Front", angle: "Upright", landscape: "On its side", layers: "Layers", open: "Open", upright: "Upright", half: "Half open", laptop: "Laptop", standing: "Standing", closed: "Closed" },
  },
  ring: { label: "Turn the phone", front: "Front", side: "Side", back: "Back" },
  tilt: "Tilt",
  fold: "Fold",
  finish: "Finish",
  phones: "Phone",
  /** Beside an article, where the phone holds the article's own demo. */
  demo: { frame: "Phone frame", on: "Frame", off: "No frame" },
  /** The other half of a folded phone lists the site's pages. */
  pages: { title: "Pages", home: "Home" },
};

export const FAQ_TITLE = "Questions";
export const HOME_FAQ = [
  {
    q: "Does phone-sim emulate iOS or Android?",
    a: "No. phone-sim draws a phone frame around your live web page and turns mouse drags into swipes. The page still runs in your own desktop browser, so it doesn't show how Safari on an iPhone or Chrome on Android would behave. Test on a real phone or an emulator before you ship.",
  },
  {
    q: "Does phone-sim work with React 19?",
    a: "Yes. phone-sim supports React 18 and 19, and also Vue 3.3 or later, Svelte 5 and Astro 5 to 7. Each framework is optional, so you only need the one you already use. Without a framework, use the phone-sim HTML element in a page that loads JavaScript modules, through a build tool or an import map.",
  },
  {
    q: "Can I put a whole website in the phone frame?",
    a: "Yes, by placing an iframe inside the frame. The site in it then gets the phone's width, so its mobile layout applies. The site must allow being shown in an iframe, and many don't. Your own components can go in the frame directly, without an iframe.",
    guide: { href: "/docs/whole-site/", label: "Put a whole site in the phone", rest: " has the code." },
  },
  {
    q: "Does phone-sim need Tailwind CSS?",
    a: "No. The frame's styles are one plain CSS file with no dependencies, and you change its colors with CSS custom properties. It works next to Tailwind 3 too: that version resets every element's border, and the frame's own rules are written to outrank that reset, so its border stays.",
  },
  {
    q: "Is phone-sim free for commercial use?",
    a: "Yes. phone-sim is open source under the MIT license, so you can use it in commercial and private projects and change the code. The license asks you to keep its copyright notice with copies of the code. The source is on GitHub, and the package is on npm.",
  },
];

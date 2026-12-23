// The home page's texts that show up more than once: the head, the structured data and the FAQ. The FAQ on the page and
// in the JSON-LD come from this one array.
import { DESCRIPTION } from "./site.mjs";

export const HOME_TITLE = "CSS phone frame for web pages, with mouse swipe";
export const HOME_DESCRIPTION = DESCRIPTION;
export const HOME_H1 = "A CSS phone frame for web pages that you can swipe with the mouse";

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

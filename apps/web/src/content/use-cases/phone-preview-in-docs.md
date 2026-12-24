---
title: "Show a live phone preview in your docs"
description: "Show readers your component or page on a phone, inside your docs. When to put it in the frame directly, and when an iframe is the better choice."
h1: "Show a live phone preview in your docs"
mainKeyword: "phone preview in docs"
kind: use-case
published: 2026-12-24
updated: 2026-12-24
author: n-uf
takeaways:
  - "Put your own component in the frame directly when it adapts to its container."
  - "Use an iframe when the page depends on media queries or has parts fixed to the screen."
  - "In Astro, a preview that nobody swipes needs no JavaScript."
faq:
  - q: "How do I make an iframe fill the phone's screen?"
    a: "Put the iframe straight inside the frame and give it flex: 1, width: 100% and border: 0. The frame lays out its content as a column, so the iframe takes all the height that's left under the status bar. Without flex: 1 it stays 150 pixels high, the browser's default for an iframe."
  - q: "Does the mouse swipe work inside an iframe?"
    a: "Not by itself. The frame can't see mouse events inside an iframe, because that's a separate document. If the page in the iframe is yours, include attachMouseSwipe in that page and call it there. If it belongs to someone else, readers can still click and scroll, but not swipe with the mouse."
  - q: "Can I add a phone preview to docs without a framework?"
    a: "Yes. Link the stylesheet, import the element's register file, and write a phone-sim tag around your content in plain HTML. The preset attribute picks the phone. You need a build tool or an import map, because browsers can't find an npm package by its name alone."
sources:
  - { title: "phone-sim README, version 26.12.2", url: "https://github.com/n-uf/phone-sim/blob/v26.12.2/README.md", checked: 2026-12-23 }
  - { title: "MDN: viewport concepts", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/CSSOM_view/Viewport_concepts", checked: 2026-12-23 }
  - { title: "MDN: position", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/position", checked: 2026-12-23 }
  - { title: "MDN: transform", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/transform", checked: 2026-12-23 }
related: [/use-cases/react-device-mockup/]
---

Readers on a desktop rarely pick up a phone to try your example. A live preview in the page shows them how it looks on a small screen, and they can use it right there. There are two ways to build one, and they suit different content.

| | Directly in the frame | In an iframe |
|---|---|---|
| Best for | a component you own | a whole page |
| Media queries see | the browser window | the iframe's width |
| `position: fixed` holds on to | the browser window, so the element leaves the phone | the iframe |
| Your page's styles | apply inside | don't apply inside |
| Mouse swipe | built in | the inner page must add it |
| Loading | part of your page | a second page to load |

There's one exception. With `fit="scale"`, anything fixed inside the frame holds on to the frame, because CSS transforms work that way.

## Put a component in the frame

This is the simpler way. In Astro it needs no JavaScript if nobody has to swipe it:

```astro
---
import "@n-uf/phone-sim/styles.css";
import PhoneSim from "@n-uf/phone-sim/astro";
import Example from "../components/Example.astro";
---

<PhoneSim preset="iphone" interactive={false}>
  <Example />
</PhoneSim>
```

It works when the component adapts to its container and nothing in it is fixed to the screen. Two things need the script that `interactive={false}` leaves out: `fit="scale"`, and stopping a sideways trackpad swipe from going back a page.

**A real example:** hypr-tiling's home page has a [phone view](https://hypr-tiling.n-uf.com/phone). A button puts the live React layout in the frame. The layout measures its own container, so it folds as it does on a phone, and readers swipe between panes with the mouse. The same layout stays on the page in both views, so nothing starts over.

## Put a page in an iframe

```astro
<PhoneSim preset="iphone" interactive={false}>
  <iframe
    src="/examples/checkout/"
    title="Checkout example on a phone"
    loading="lazy"
    style="flex: 1; width: 100%; border: 0"
  ></iframe>
</PhoneSim>
```

The page inside gets the width of the phone's screen, 384 pixels in the default phone, so its media queries and fixed header behave as they should. Give every iframe a `title`, so that screen readers can announce it. `loading="lazy"` waits until the reader gets near it.

For a whole site rather than one page, [connect it to the phone](/docs/whole-site/): then each page knows the phone's safe area, and its links stay in the phone.

A site can refuse to be shown in an iframe, and many do. For your own pages, check that your server's `X-Frame-Options` or `frame-ancestors` setting allows it.

## What a preview doesn't show

The preview runs in the reader's desktop browser. It doesn't emulate iOS, Android or a mobile browser, so link to the page itself as well, for readers who want to open it on their phone.

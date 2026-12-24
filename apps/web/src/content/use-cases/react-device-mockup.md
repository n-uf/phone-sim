---
title: "React device mockup with live, swipeable content"
description: "Build a React device mockup around a live component, not a screenshot. Pick a phone, add mouse swipes and switch the frame off without a remount."
h1: "Build a React device mockup with live content"
mainKeyword: "react device mockup"
kind: use-case
published: 2026-12-24
updated: 2026-12-24
author: n-uf
takeaways:
  - "The mockup holds your real component, so it stays up to date and people can use it."
  - "Mouse drags arrive as swipes once you pass a sink, an object with the functions to call."
  - "Setting active to false removes the frame and keeps your component's state."
  - "CSS media queries still see the browser window. Use container queries or an iframe for a narrow layout."
faq:
  - q: "How do I show a React component inside a phone frame?"
    a: "Install @n-uf/phone-sim, import its stylesheet once, and wrap your component in PhoneSim from the package's react entry. The preset prop picks the phone. The component inside is the real one: it keeps its state, answers clicks and updates whenever your app does, unlike a screenshot."
  - q: "Can I use my own phone size in the mockup?"
    a: "Yes. Pass a preset made with defineDevicePreset instead of one of the nine names. You give it an id, a width and a height in CSS pixels, and if you like a corner radius and a camera cutout. It throws a RangeError if the parts don't fit in the width."
  - q: "Why does my component still show its desktop layout?"
    a: "Because a media query looks at the browser window, not at the frame. The frame makes the space narrower, but the window stays wide. Use container queries for components you own. For a finished page built on media queries, put it in an iframe, which has a width of its own."
sources:
  - { title: "phone-sim README, version 26.12.2", url: "https://github.com/n-uf/phone-sim/blob/v26.12.2/README.md", checked: 2026-12-23 }
  - { title: "MDN: CSS container queries", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Containment/Container_queries", checked: 2026-12-23 }
related: [/use-cases/phone-preview-in-docs/]
---

A React device mockup can hold more than a screenshot. With phone-sim you wrap the component itself: it keeps its state, it answers clicks, and you can swipe it with the mouse.

## Put a component in the frame

```sh
npm install @n-uf/phone-sim
```

```tsx
import "@n-uf/phone-sim/styles.css";
import { PhoneSim } from "@n-uf/phone-sim/react";

export function Preview() {
  return (
    <PhoneSim preset="iphone">
      <App />
    </PhoneSim>
  );
}
```

The package works with React 18 and 19. `preset` takes one of nine names:

| Preset | Size in CSS pixels | Cutout |
|---|---|---|
| `iphone` | 390 × 844 | island |
| `iphone-max` | 430 × 932 | island |
| `iphone-notch` | 390 × 844 | notch |
| `iphone-se` | 375 × 667 | none |
| `android` | 412 × 915 | punch-hole |
| `iphone-18-pro` | 402 × 874 | small island |
| `iphone-18-pro-max` | 440 × 956 | small island |
| `iphone-air` | 420 × 912 | island |
| `iphone-duo`, a foldable | 951 × 669 | none when open |

Add a `finish`, such as `finish="burgundy"`, and the phone gets a metal body with side buttons. [Phones, sizes and colors](/docs/phones/) lists the finishes.

Add `orientation="landscape"` to turn the phone on its side. The `fit` prop decides what happens when there's less room than the phone needs:

- `contain`, the default, makes the frame narrower or shorter, and your content rearranges to fit.
- `scale` draws the whole phone smaller, text included. It still takes up its full size in the page's layout, so whatever follows starts lower than you'd expect.
- `none` keeps the full size, even if it doesn't fit.

## Let people swipe it with the mouse

The frame sends swipes to a `sink`, an object with the functions you want called. Without one, a mouse drag does what it always does.

```tsx
import { useState } from "react";
import { PhoneSim } from "@n-uf/phone-sim/react";

const LAST = 3;

export function PagedPreview() {
  const [page, setPage] = useState(0);
  return (
    <PhoneSim
      sink={{
        onEnd: ({ direction }) =>
          setPage((p) => Math.min(LAST, Math.max(0, p - direction))),
      }}
    >
      <Pages current={page} />
    </PhoneSim>
  );
}
```

`Pages` stands for your own component. `direction` comes with `onEnd`: it's 1 for a drag to the right and -1 for a drag to the left, so dragging left goes to the next page. In Next.js's App Router, put `"use client"` at the top of this file, because it uses `useState`.

To move the content along with the mouse, use `onMove`, which gives you the distance as `dx`, and put it back in `onCancel`. A drag shorter than 24 pixels counts as cancelled.

Fields, sliders, code blocks and scrollbars keep their normal mouse behavior. On plain text, a quick sideways drag is a swipe, and holding the button for half a second first selects text instead. To keep another element out of the swipe, give it the attribute `data-swipe-keep`.

## Turn the frame off without losing state

`active={false}` removes the frame and its styles. Your component isn't mounted again, so a half-filled form stays half filled. That makes a "phone view" button easy: hypr-tiling's [phone view](https://hypr-tiling.n-uf.com/phone) works this way.

## When the mockup shows the desktop layout

A media query such as `@media (max-width: 600px)` looks at the browser window, and the window is still wide. You have two ways around it:

- **Container queries**, for components you own. Put `container-type: inline-size` on a wrapper inside the frame and use `@container` in place of `@media`.
- **An iframe**, for a finished page. It has its own width, so its media queries work. [Show a phone preview in your docs](/use-cases/phone-preview-in-docs/) compares the two.

## What the mockup can't tell you

The frame doesn't emulate iOS, Android or a mobile browser, and by itself it doesn't create touch events. A page that needs those can [use the mouse as a finger](/docs/mouse-as-finger/). Use the mockup to show your work, and test on a real phone.

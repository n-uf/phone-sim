The frame takes the same options with the same defaults everywhere. In HTML they're written as attributes with hyphens, such as `status-bar`. Import the [stylesheet](/docs/#import-the-stylesheet) once, whichever framework you use.

## HTML

```html
<script type="module">
  import "@n-uf/phone-sim/element/register";
</script>

<phone-sim preset="iphone" surface="dark">
  <nav slot="header">Menu</nav>
  <main>Your page</main>
</phone-sim>
```

Browsers can't find an npm package by its name alone, so this needs a build tool or an import map.

**No shadow DOM.** `<phone-sim>` never moves your nodes. Your CSS and `querySelector` reach them as they would in any other element. The status bar and the home indicator are added around them.

**Attributes.** Write `"true"` or `"false"` for options that are on or off, as in `status-bar="false"`. `thresholds` and `exclusions` take JSON, and `exclude-selector` adds one selector to the exclusions.

**Properties.** `sink`, `exclusions`, `thresholds` and a preset of your own can also be set from JavaScript. A property wins over its attribute until you set the attribute again.

```js
const phone = document.querySelector("phone-sim");

phone.sink = {
  onEnd: ({ direction }) => console.log(direction),
};
```

**Without the frame.** `attachMouseSwipe` adds the mouse swipe to any element, and `lockOverscroll` stops a sideways trackpad swipe from going back a page. Each returns a function that undoes it.

```js
import { attachMouseSwipe, lockOverscroll } from "@n-uf/phone-sim/dom";

const detach = attachMouseSwipe(element, {
  axis: "x",
  sink: { onEnd: ({ direction }) => console.log(direction) },
});
const unlock = lockOverscroll("x");
```

## React

```tsx
import { PhoneSim } from "@n-uf/phone-sim/react";

<PhoneSim preset="iphone" className="my-auto" header={<nav>Menu</nav>}>
  <App />
</PhoneSim>;
```

It works with React 18 and 19. `header` is drawn under the status bar while the frame is on. The ref goes to the root `<div>`, and so does any other `<div>` attribute: `className`, `style`, `id`, `data-*` and `aria-*`.

`useMouseSwipe` adds the swipe to an element of your own, with no frame:

```tsx
import { useRef } from "react";
import { useMouseSwipe } from "@n-uf/phone-sim/react";

export function Pager({ onSwipe }: { onSwipe: (direction: -1 | 1) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useMouseSwipe(ref, { sink: { onEnd: ({ direction }) => onSwipe(direction) } });
  return <div ref={ref}>…</div>;
}
```

In Next.js's App Router, put `"use client"` at the top of a file that uses hooks or passes a `sink`: functions can't be sent from a server component.

[Build a React device mockup with live content](/use-cases/react-device-mockup/) goes through a full example.

## Vue

```vue
<script setup>
import { PhoneSim } from "@n-uf/phone-sim/vue";
</script>

<template>
  <PhoneSim preset="android" orientation="landscape">
    <template #header><nav>Menu</nav></template>
    <App />
  </PhoneSim>
</template>
```

The `header` slot is drawn under the status bar. The component is compiled to render functions and ships no `.vue` files, so it works in Vite, Nuxt and webpack, and renders on the server. It needs Vue 3.3 or later.

`useMouseSwipe` adds the swipe to an element of your own:

```vue
<script setup>
import { ref } from "vue";
import { useMouseSwipe } from "@n-uf/phone-sim/vue";

const pager = ref(null);
useMouseSwipe(pager, { sink: { onEnd: ({ direction }) => console.log(direction) } });
</script>

<template>
  <div ref="pager">…</div>
</template>
```

## Svelte

```svelte
<script>
  import { PhoneSim } from "@n-uf/phone-sim/svelte";
  let element = $state(null);
</script>

<PhoneSim preset="iphone-max" bind:element>
  {#snippet header()}<nav>Menu</nav>{/snippet}
  <App />
</PhoneSim>
```

It needs Svelte 5. The header is a snippet, and `bind:element` gives you the frame's root element.

The `mouseSwipe` action adds the swipe to any element:

```svelte
<script>
  import { mouseSwipe } from "@n-uf/phone-sim/svelte";
  const sink = { onEnd: ({ direction }) => console.log(direction) };
</script>

<div use:mouseSwipe={{ sink }}>…</div>
```

## Astro

```astro
---
import PhoneSim from "@n-uf/phone-sim/astro";
---

<PhoneSim preset="iphone" interactive={false}>
  <nav slot="header">Menu</nav>
  <main>Your page</main>
</PhoneSim>
```

The frame is rendered on the server as `<phone-sim>`. It works with Astro 5, 6 and 7.

**With `interactive={false}`** the page gets no script. Two things need that script, so they don't work without it: `fit="scale"`, and the lock that stops a sideways trackpad swipe from going back a page.

If you leave `interactive` on, a small module script defines `<phone-sim>` and keeps the server's markup in place.

**Swipes.** The component has no `sink` prop, because a server can't send functions. Set `sink` on the element from your own script:

```astro
<PhoneSim id="demo" preset="iphone">
  <main>Your page</main>
</PhoneSim>

<script>
  const phone = document.querySelector("#demo");
  phone.sink = { onEnd: ({ direction }) => console.log(direction) };
</script>
```

If you page your content with `@n-uf/motion`, use `<MotionPhoneSim>` from `@n-uf/phone-sim/astro/motion`. It connects the swipe for its own frames only.

**Exclusions.** `exclusions` takes every field except `shouldExclude`, which is a function. Set that one from a script, through the element's `exclusions` property.

# @n-uf/phone-sim

A phone frame for web pages, and mouse drags that swipe as a finger does. Device presets with a status bar,
island / notch / punch-hole cutouts and a home indicator; portrait and landscape; plain CSS you theme with custom
properties. One package, zero dependencies, for vanilla DOM, a light-DOM custom element, React, Vue, Svelte and Astro.

```sh
npm install @n-uf/phone-sim
```

Every framework is an optional peer: install only the one you use. `@n-uf/motion` is an optional peer too, for the
motion bridge.

| Import | What | Needs |
|---|---|---|
| `@n-uf/phone-sim` | Presets, geometry, CSS custom properties, icons, press rules. No DOM. | — |
| `@n-uf/phone-sim/dom` | `attachMouseSwipe`, `lockOverscroll`, `composeSinks` | a DOM |
| `@n-uf/phone-sim/motion` | `motionSwipeSink`, `connectPhoneSimMotion` | `@n-uf/motion` |
| `@n-uf/phone-sim/element` | `<phone-sim>` (`PhoneSimElement`, `definePhoneSimElement`) | a DOM |
| `@n-uf/phone-sim/element/register` | defines `<phone-sim>` | a DOM |
| `@n-uf/phone-sim/react` | `<PhoneSim>`, `useMouseSwipe` | `react` 18 or 19 |
| `@n-uf/phone-sim/vue` | `<PhoneSim>`, `useMouseSwipe` | `vue` 3.3+ |
| `@n-uf/phone-sim/svelte` | `<PhoneSim>`, `mouseSwipe` action | `svelte` 5 |
| `@n-uf/phone-sim/astro` | `<PhoneSim>` (zero client JS when `interactive={false}`) | `astro` 5–7 |
| `@n-uf/phone-sim/astro/motion` | `<MotionPhoneSim>` | `astro`, `@n-uf/motion` |
| `@n-uf/phone-sim/styles.css` | the frame's CSS | — |

Import the CSS once, wherever your app loads global styles:

```js
import "@n-uf/phone-sim/styles.css";
```

## Usage

### React

```tsx
import { PhoneSim } from "@n-uf/phone-sim/react";

<PhoneSim preset="iphone" className="my-auto" header={<nav>Menu</nav>}>
  <App />
</PhoneSim>;
```

`PhoneSim` forwards its ref to the root `<div>` and any other `<div>` attribute (`className`, `style`, `id`,
`data-*`, `aria-*`) onto it. `useMouseSwipe(ref, { sink })` adds the mouse swipe to any element of your own.

### Vue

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

Compiled to render functions: no `.vue` files ship, so it works in Vite, Nuxt, webpack and on the server.

### Svelte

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

`use:mouseSwipe={{ sink }}` adds the mouse swipe to any element.

### Astro

```astro
---
import PhoneSim from "@n-uf/phone-sim/astro";
---

<PhoneSim preset="iphone" interactive={false}>
  <nav slot="header">Menu</nav>
  <main>…</main>
</PhoneSim>
```

Server-rendered `<phone-sim>`. With `interactive={false}` the page gets no script at all. Otherwise a small module
script defines `<phone-sim>`, which keeps the server's markup in place. `exclusions` takes every field but
`shouldExclude` (a server cannot send functions): they reach the element as its `exclusions` attribute (JSON). Set
`shouldExclude` on the client through the element's `exclusions` property.

### Custom element (any page, any framework)

```html
<script type="module">
  import "@n-uf/phone-sim/element/register";
</script>

<phone-sim preset="iphone" surface="dark">
  <nav slot="header">Menu</nav>
  <main>…</main>
</phone-sim>
```

`<phone-sim>` renders in the light DOM (no shadow root), so your CSS, `querySelector`, `contains` and
`parentElement` reach its children as on any element. It never moves your nodes: the status bar and home indicator
are added around them and ordered with CSS. Boolean attributes take `"true"` / `"false"`; `thresholds` and
`exclusions` take JSON (`exclude-selector` adds a selector); `sink`, `exclusions`, `thresholds` and custom presets are
also properties. A property overrides its attribute until the attribute is set again.

### Vanilla DOM

```js
import { attachMouseSwipe, lockOverscroll } from "@n-uf/phone-sim/dom";

const detach = attachMouseSwipe(element, {
  axis: "x",
  sink: { onStart(e) {}, onMove(e) {}, onEnd(e) {}, onCancel(e) {} },
});
const unlock = lockOverscroll("x");
```

## Props

The same props, with the same defaults, on every renderer (`<phone-sim>` takes kebab-case attributes):

| Prop | Default | |
|---|---|---|
| `active` | `true` | Draw the frame. Toggling it never remounts the children. |
| `preset` | `"iphone"` | `"iphone"` (390 × 844), `"iphone-max"` (430 × 932), `"iphone-notch"` (390 × 844), `"iphone-se"` (375 × 667), `"android"` (412 × 915), or a preset from `defineDevicePreset`. |
| `orientation` | `"portrait"` | `"landscape"` swaps the sides and moves the cutout to the left edge. |
| `fit` | `"contain"` | `"contain"` clamps with CSS; `"scale"` scales down to the parent after mount; `"none"` keeps the full size. |
| `surface` | `"auto"` | `"dark"` gives the cutout a faint ring against a dark page. |
| `time` | `"9:41"` | The status bar's clock. Fixed, so server and client match. |
| `statusBar` | `true` | |
| `homeIndicator` | the preset's | |
| `interactive` | `true` | Allow the mouse swipe at all. |
| `sink` | — | Where mouse swipes go. The swipe attaches only when `active && interactive && sink`. |
| `axis` | `"x"` | |
| `thresholds` | `{ decidePx: 8, holdToSelectMs: 500, minCommitPx: 24, axisRatio: 2 }` | |
| `exclusions` | semantic defaults | `{ selector, includeDefaults, shouldExclude, keepAttributes, excludeAxisScrollers, excludeScrollbarGutters }` |
| `overscroll` | `"x"` | Locks the page's overscroll while active, independent of `sink` (trackpad swipes inside the frame never go back a page). The default is `"x"` whatever the `axis`; `true` locks the swipe's axis, `"y"` or `"both"` lock those, and `"none"` or `false` turns it off. |
| `header` | — | Drawn under the status bar while active. |

## The mouse swipe

Desktop browsers have no finger. `attachMouseSwipe` turns a mouse drag into a swipe the way a phone would:

- A press decides in its first 8 px: mostly along the axis (more than twice its travel across) is a swipe; slantwise,
  across, or after holding 500 ms, it stays the browser's (text selection, scrolling).
- Presses on fields, code, editable text, dividers, tab lists, sliders, scrollbars, elements that scroll along the
  axis, native scrollbar gutters, and anything marked `data-swipe-keep` or `data-phone-sim-keep` (empty or `"both"`
  for both axes, `"x"` or `"y"` for one) stay native. So do presses with a modifier key, other buttons, pens and
  fingers, and the second press of a double click.
- The sink gets `onStart` and the first `onMove` in the same frame; text selection is cleared; the click at the end
  is swallowed (only that click, on the swiped element or one holding it, within 100 ms; `element.click()` and
  keyboard clicks pass). It works inside open and closed shadow roots, nested ones too, and for slotted content: a
  click the swipe made on a shadow host is swallowed, while a click on another element in a root the swipe element
  sits in passes and keeps the guard armed, even when it is made inside `onEnd` or `onCancel`, or while a page
  listener stops the release; another pointer let go meanwhile changes nothing. A click or press made by script never
  takes the place of a real release's click, nor clears its guard however late it comes or even when mixed with a
  script-made claim; pointer events made by script never move, end or cancel a real press, in any binding, even with
  its `pointerId`, and a press made by script inside `onEnd` or `onCancel` does not bypass a real release's click
  guard. A drag made by script keeps its own guard: its click is swallowed even when the real release's click comes
  first, in shadow roots too. The guard is armed only after `onEnd` or `onCancel` returns, or throws (the error goes
  on). Where the click lands is snapshotted across all active bindings before any sink's last call runs, so laying the
  page out again or detaching a binding there changes nothing for surviving bindings. If that snapshot throws for one
  binding, it is not taken again for that release: that binding ends its swipe without a guard, and the others keep
  theirs. An element holding the real pointer by capture gets the click wherever it is let go, a shadow host or an
  element around the swipe element too, and a shadow host drawn as `display: contents`, or one its content overflows,
  is told apart the same way. A form whose controls are named like its own members (`<input name="parentElement">`,
  `nodeType`, `clientWidth`) swipes as any element does: its own blur is not taken for the window's, and its scrolling
  and scrollbar gutters still keep their presses. Nested swipe elements or several on
  one element each hold their own claim, so one detaching keeps the others' click swallowed; detaching the only one,
  in `onEnd` or `onCancel` too, lets go of the guard at once and leaves no listener or timer behind, so that
  release's click goes through. Let go under 24 px, press Escape, leave the window or lose the button, and the swipe
  is cancelled. A window blur cancels it and ends the press at once. Pens, fingers, other buttons and non-primary
  mouse pointers pressed meanwhile leave it alone.
- Each press keeps the sink it started with: changing or clearing `sink` mid-swipe sends the rest of that swipe
  (or its `onCancel` with `"teardown"`) to the old sink, and the next press goes to the new one. The swipe is over
  before its last call, so `onEnd` or `onCancel` may detach it, set a new sink or remove the frame; what it does
  there has the last word. `<phone-sim>` put back in the page, or switched on again, from inside that cancel swipes
  as before.
- The sink's events go to the pressed element, wherever it is under the swipe element: inside it, in a shadow root
  under it, or slotted into it. If it leaves the swipe element mid-swipe (moved out, or to another slot or none),
  they go to its nearest pressed ancestor still under it; if the swipe element leaves the page with it, the cancel
  still goes to the deepest pressed element under it, so pagers under it hear the swipe end.
- `composeSinks(a, b)` keeps each sink's swipe whole: a sink hears a swipe's moves and its end only if it heard its
  start, so when `a` clears the sink inside `onStart` or `onMove`, `b` never starts, or gets its cancel at once. If
  `a`'s `onStart` throws, the sinks that heard the start get a `"teardown"` cancel and the error goes on. Each press
  is kept apart, so one composed sink can serve several swipe elements or bindings, and a composed sink composed
  again is spread into its sinks.
- Idle, it adds one listener on the element and none on the window. `<html>` gets `data-phone-sim-swiping` while a
  swipe runs and `data-phone-sim-overscroll` while a lock holds, counted per document so frames never clear each
  other's marks.
- Under `transform: scale(s)`, pass `getScale` (the frame does with `fit="scale"`): thresholds stay in screen px and
  the sink gets unscaled coordinates.

## With @n-uf/motion

`@n-uf/motion`'s `pagedSwipeOn` pages content under a finger. `motionSwipeSink()` hands it mouse swipes too:

```tsx
import { motionSwipeSink } from "@n-uf/phone-sim/motion";

const sink = motionSwipeSink();
<PhoneSim sink={sink} exclusions={{ selector: ".cursor-grab" }}>…</PhoneSim>;
```

On Astro, `<MotionPhoneSim>` from `@n-uf/phone-sim/astro/motion` does the same for its own frames only. The plain
`@n-uf/phone-sim/astro` never imports `@n-uf/motion`.

## Theming

`styles.css` is unlayered on purpose: a reset outside any layer (Tailwind v3's Preflight) would beat a layered border.
Its attribute selectors beat a `*` reset and `@layer base`, and take custom properties set on the frame or any
ancestor:

| Property | Default |
|---|---|
| `--phone-sim-bg` | `transparent` |
| `--phone-sim-ink` | `currentColor` |
| `--phone-sim-border-color` | `currentColor` at 20 % |
| `--phone-sim-cutout-bg` | `#050506` |
| `--phone-sim-cutout-ring` | `transparent` (`rgba(255, 255, 255, 0.2)` with `surface="dark"`) |
| `--phone-sim-gap` | `2px` |

The frame is `box-sizing: border-box` (exactly 390 × 844 without any reset). Centring it is yours: nothing sets
`margin: auto` or `align-self`. While inactive the root has no box rules at all.

## Versions

Calendar versions, `YY.M.R`: the year, the month of the release, and a counter within the month. Releases publish
from CI with npm provenance.

## License

MIT

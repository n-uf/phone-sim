# @n-uf/phone-sim

A CSS phone frame for live web pages, in 2D or 3D, and a mouse that works as a finger. Device presets with a status bar,
island / notch / punch-hole cutouts and a home indicator; portrait and landscape; plain CSS you theme with custom
properties. One package, zero dependencies, for vanilla DOM, a light-DOM custom element, React, Vue, Svelte and Astro.

> [!CAUTION]
> ## Not yet stable
>
> **phone-sim is young and still changing. Its API, CSS custom properties and device presets are not final.**
>
> Version numbers are dates (YY.M.R), not semantic versions, so any release may break things. Pin an exact version and
> read the [CHANGELOG](https://github.com/n-uf/phone-sim/blob/main/packages/phone-sim/CHANGELOG.md) before you upgrade.

[![A live web page in a phone](https://phone-sim.n-uf.com/og.png)](https://phone-sim.n-uf.com)

Try it at [phone-sim.n-uf.com](https://phone-sim.n-uf.com), or read the [docs](https://phone-sim.n-uf.com/docs/).

```sh
npm install @n-uf/phone-sim
```

Every framework is an optional peer: install only the one you use. `@n-uf/motion` is an optional peer too, for the
motion bridge.

| Import | What | Needs |
|---|---|---|
| `@n-uf/phone-sim` | Presets, finishes, geometry, CSS custom properties, icons, press rules. No DOM. | — |
| `@n-uf/phone-sim/dom` | `attachMouseSwipe`, `lockOverscroll`, `composeSinks` | a DOM |
| `@n-uf/phone-sim/touch` | `attachFinger`: [the mouse as a finger](#the-mouse-as-a-finger) | a DOM |
| `@n-uf/phone-sim/3d` | `attachPhone3D`, `PHONE_POSTURES`: [a body in 3D](#in-3d) | a DOM, WebGL2 |
| `@n-uf/phone-sim/controls` | `posturePicker`, `ringGrip`, `tiltArc`, `foldArc`, `modelSwitch`: [light around the phone](#light-around-the-phone) | a DOM |
| `@n-uf/phone-sim/bridge` | `connectPage`: [a page in an iframe](#a-page-in-an-iframe) | a DOM |
| `@n-uf/phone-sim/keyboard` | `attachKeyboard`: [the phone's keyboard](#the-keyboard) | a DOM |
| `@n-uf/phone-sim/motion` | `motionSwipeSink`, `connectPhoneSimMotion` | `@n-uf/motion` |
| `@n-uf/phone-sim/element` | `<phone-sim>` (`PhoneSimElement`, `definePhoneSimElement`) | a DOM |
| `@n-uf/phone-sim/element/register` | defines `<phone-sim>` | a DOM |
| `@n-uf/phone-sim/react` | `<PhoneSim>`, `useMouseSwipe` | `react` 18 or 19 |
| `@n-uf/phone-sim/vue` | `<PhoneSim>`, `useMouseSwipe` | `vue` 3.3+ |
| `@n-uf/phone-sim/svelte` | `<PhoneSim>`, `mouseSwipe` action | `svelte` 5 |
| `@n-uf/phone-sim/astro` | `<PhoneSim>` (zero client JS when `interactive={false}`) | `astro` 5–7 |
| `@n-uf/phone-sim/astro/motion` | `<MotionPhoneSim>` | `astro`, `@n-uf/motion` |
| `@n-uf/phone-sim/styles.css` | the frame's CSS | — |
| `@n-uf/phone-sim/3d.css` | what `./3d` adds to it | — |
| `@n-uf/phone-sim/controls.css` | the look of the controls | — |
| `@n-uf/phone-sim/keyboard.css` | the look of the keys | — |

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
`parentElement` reach its children as on any element. It never moves your nodes: the status bar, home indicator and
cutout are added around them and ordered with CSS. Boolean attributes take `"true"` / `"false"`; `thresholds` and
`exclusions` take JSON (`exclude-selector` adds a selector), and so may `preset` and `finish`; `sink`, `exclusions`,
`thresholds`, custom presets and custom finishes are also properties. A property overrides its attribute until the attribute is set again.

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
| `preset` | `"iphone"` | One of the [phones](#phones), or a preset from `defineDevicePreset`. |
| `orientation` | `"portrait"` | `"landscape"` holds the phone with its cutout at the left, `"landscape-secondary"` with it at the right. Takes what `screen.orientation.type` gives. |
| `fold` | `180` | A foldable's angle, 0 (closed) to 180 (flat). Every other phone ignores it. |
| `finish` | — | Draws the phone's body: a metal band, a black rim and the side buttons. An id from `PHONE_FINISHES` or `{ id, label, metal, back }`. Without it: a thin outline. |
| `surface` | `"auto"` | The tone of what lies under the status bar: `"light"`, `"dark"`, or the frame's `color-scheme`. See [Body and screen](#body-and-screen). |
| `viewportFit` | `"contain"` | `"contain"` keeps the page inside the safe area; `"cover"` lets it fill the glass. |
| `fit` | `"contain"` | In a parent that is too small: `"contain"` gives up width or height, in CSS alone, so the phone loses its proportions; `"scale"` shrinks the whole phone after mount, the better choice with a `finish`; `"none"` keeps the full size. |
| `time` | `"9:41"` | The status bar's clock. Fixed, so server and client match. |
| `statusBar` | `"auto"` | The time and the icons. `"auto"`: as the phone does, so not on an iPhone on its side. `true` and `"auto"` never take the cutout away; `false` does, unless there is a finish. |
| `homeIndicator` | the preset's | |
| `interactive` | `true` | Allow the mouse swipe at all. |
| `sink` | — | Where mouse swipes go. The swipe attaches only when `active && interactive && sink`. |
| `axis` | `"x"` | |
| `thresholds` | `{ decidePx: 8, holdToSelectMs: 500, minCommitPx: 24, axisRatio: 2 }` | |
| `exclusions` | semantic defaults | `{ selector, includeDefaults, shouldExclude, keepAttributes, excludeAxisScrollers, excludeScrollbarGutters }` |
| `overscroll` | `"x"` | Locks the page's overscroll while active, independent of `sink` (trackpad swipes inside the frame never go back a page). The default is `"x"` whatever the `axis`; `true` locks the swipe's axis, `"y"` or `"both"` lock those, and `"none"` or `false` turns it off. |
| `header` | — | Drawn under the status bar while active; with `viewportFit="cover"` from the top of the glass. |

## Phones

| `preset` | Page | |
|---|---|---|
| `iphone` | 390 × 844 | island |
| `iphone-max` | 430 × 932 | island |
| `iphone-notch` | 390 × 844 | notch |
| `iphone-se` | 375 × 667 | no cutout |
| `android` | 412 × 915 | punch hole |
| `iphone-18-pro` | 402 × 874 | small island |
| `iphone-18-pro-max` | 440 × 956 | small island |
| `iphone-air` | 420 × 912 | island |
| `iphone-duo` | 951 × 669 open, 475 × 669 folded, 466 × 678 closed | foldable |

A folded page has whole pixels: where the open screen has an odd width, each half has half of what is left, and the pixel
between them is the hinge's.

`iphone-duo` has its time at the right side, over one ring for battery, Wi-Fi and signal. The page keeps clear of that strip:
closed, 84 px of it, so a page gets 382 px, and 594 with the closed phone on its side, as in Safari on iPhone Duo. (Without a
`finish` the outline takes 2 of them, as on every phone.) Open and wide it is 88 px; there Safari gives a page the whole width,
since its own bar is on top: `statusBar={false}` does that here. Open and upright the time is at the right end of the top, and
closed on its side there is none, whatever `statusBar` says. Half open it lies on the half that isn't the page's; only with
`landscape-secondary` the page has the upper half, and the time with it.

Names of products only name sizes. `defineDevicePreset({ id, width, height, … })` checks a phone of your own: its cutout,
status bar and home bar, its `body` (`{ width, height, cornerRadius, buttons }`, and `cover` for a foldable's outer
display) and what it does on its side (`landscape: { statusBar, insets: "both" | "cutout-side" }`). `rail: { width, top }`, on
the phone or on its `cover`, puts the status bar down the right side: how wide the strip is, and how far down the time.

Turning, folding or changing the phone never remounts, moves or blurs the page. The page can follow it:

- `@container phone-sim (min-width: 600px)`: the frame is a container of that name, so styles follow the phone and not the
  window.
- `data-phone-sim-preset`, `-orientation`, `-posture` (`continuous` or `folded`) and `-hinge` (`vertical` or `horizontal`)
  on the root, and `--phone-sim-fold`, the angle.
- The root fires `phone-sim-change`, which bubbles, with `{ preset, orientation, fold, pose, weight, width, height, safe }`.
  `width` and `height` are the frame's box, border included, and `safe` is what the page keeps clear of. The insets are new at
  once; the box glides there.
- While the root has `data-phone-sim-wait`, the page is hidden and the phone is not. It holds a list of words: add one of your
  own, and take only that one away.
- `--phone-sim-pan` on the root's own `style` shifts the page up under the glass by that length, and nothing else.

## Body and screen

`finish` colours the body only, `surface` the screen only, and any two go together:

```tsx
<PhoneSim preset="iphone-18-pro" finish="black" surface="dark" viewportFit="cover">
  <App />
</PhoneSim>
```

With a finish the glass is opaque: white or black by `surface`, with ink that reads on it for the time, the icons, the home
bar and the page's text. Without one it is see-through, and the ink is the page's `currentColor`, unless the page covers
the glass. `--phone-sim-bg` and `--phone-sim-ink` always win. The frame's box is then the body's, 16 px more on each side
on most phones; the side buttons lie 3 px outside it. The light on the metal is a small picture in the frame's own style:
a page whose Content-Security-Policy has an `img-src` without `data:` gets a plain black band.

`viewportFit="cover"` runs the page under the status bar, the cutout and the home bar, as `viewport-fit=cover` does on a
phone, so an app with a background of its own shows no band above it. The frame then gives the page what the hardware
takes, and the status bar's height while it is shown. These lines are right in the frame and on a phone:

```css
.app {
  padding-top: max(env(safe-area-inset-top, 0px), var(--phone-sim-safe-top, 0px));
  padding-right: max(env(safe-area-inset-right, 0px), var(--phone-sim-safe-right, 0px));
  padding-bottom: max(env(safe-area-inset-bottom, 0px), var(--phone-sim-safe-bottom, 0px));
  padding-left: max(env(safe-area-inset-left, 0px), var(--phone-sim-safe-left, 0px));
}
```

Left and right matter on a phone on its side, and on a foldable with its time there. With `"contain"` the frame pads the page itself and all four
are `0px`. The insets are drawn to be realistic; they are not Apple's figures. On a phone, a page reads
`env(safe-area-inset-*)`, as above.

A colour picker needs nothing but the catalogue: `PHONE_FINISHES` from `@n-uf/phone-sim` is a list of
`{ id, label, metal, back }`.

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
  is cancelled. Escape before the press has decided drops it, and the key stays the page's: no later move makes a swipe
  of it. A window blur cancels a swipe and ends the press at once. Pens, fingers, other buttons and non-primary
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
  the sink gets unscaled coordinates. On a surface that is turned or seen at an angle, pass
  `toLocal(clientX, clientY)` instead, which returns `{ x, y, pane }` in the surface's own px, or `null` off it: the
  sink gets those, the direction of a press is read on the surface, and its length still on the screen.

## The mouse as a finger

The mouse swipe hands a drag to your code. `attachFinger` makes the mouse a finger for everything in an element or in a
framed page of the same origin, so a page that knows nothing of the frame behaves as on a phone:

```js
import { attachFinger } from "@n-uf/phone-sim/touch";

const finger = attachFinger(phone); // an element, or iframe.contentWindow
finger.stop(); // ends a press, a drag or a flick now; the next move brings the finger back
finger.destroy(); // for good
```

- The page hears pointer events with `pointerType: "touch"`, touch events, and no hover. A tap ends with the browser's own
  trusted click. If the page has replaced, removed or covered the pressed element by the `touchend`, what is there now gets
  the tap, as on a phone, with a click made by script (`isTrusted` is false).
- A drag scrolls what `touch-action` and `overscroll-behavior` let it. A flick runs on, scroll snapping holds, and an end
  gives and springs back. A press that stops a flick is no click.
- Fields keep the mouse, for the caret and the selection. So do scrollbars, the wheel, other buttons, pens and real fingers.
- With the mouse swipe on the same press, the swipe decides first. What it claims, the finger does not scroll; the page
  still hears the touch.
- Escape gives up any press under way, moved or not: the page hears `pointercancel` (unless it was scrolling already) and
  `touchcancel`, the key is marked as used (`preventDefault`), and the lift is no click. Another mouse button, a real finger
  or a pen in the middle of a press gives it up too, and the page hears nothing of that button.
- `finger.pressed` is true from a press until its button is up, also after Escape or `stop()` has ended it. It is for a page
  around the frame that closes things of its own on Escape, and may hear the key before the finger does:
  `if (event.key === "Escape" && !finger.pressed) closeDialog()`. It is false for a press that stays the mouse's.
- Under `prefers-reduced-motion: reduce` a flick does not run on: the page stays where it is let go of, and a snapping
  scroller is at its snap position at once.
- A framed page is let go when it is left. Attach again on the frame's `load`, and on its window's `pageshow` when
  `event.persisted` is true. A window of another origin is left alone.

`{ spot: false }` keeps the arrow. The round fingertip takes `--phone-sim-finger-size`, `-fill`, `-edge` and `-press` (its
scale while pressed) from the target. Where the exact point matters, as in a drawing, `--phone-sim-finger-dot: #000` puts a
small dot of that colour at it. On the frame, or on any element inside it, the finger finds the glass of a 3D phone by
itself, also when the body comes or goes later. On another surface that is turned or seen at an angle, pass `toLocal`, as
for the mouse swipe; yours is the stronger.

Most of these events are made by script, so their `isTrusted` is false, and `:hover` styles still apply. Test on a phone
before you ship.

## A page in an iframe

A framed page can't hear the phone around it, and gets `0` for `env(safe-area-inset-*)`. `connectPage` tells a page of the
same origin what the phone's root says, and takes care of what would otherwise end inside the frame:

```js
import { connectPage } from "@n-uf/phone-sim/bridge";

const bridge = connectPage(iframe, phone, {
  onPage(page) {
    const finger = attachFinger(page); // whatever works on a window
    const end = keyboard.watch(page);
    return () => (finger.destroy(), end()); // called when this page goes
  },
  onEscape: () => leavePhoneMode(),
  onLeave: (url) => open(url, "_blank", "noopener"),
});
```

- `onPage` is called once for each document, when its DOM is ready and its module scripts have run, not only at `load`, and
  again for one the browser brings back. A page that is there already is given at once, before `connectPage` returns.
- `onLost` is called when there is no page to reach: an error page of the browser, a page of another origin, or none within
  10 s. One that comes later all the same is given to `onPage`.
- The framed `<html>` gets `--phone-sim-safe-*`, `--phone-sim-fold`, `data-phone-sim-orientation`, `-posture` and `-hinge`,
  and hears `phone-sim-change`, `phone-sim-shape` and `phone-sim-keyboard`. The lines for the safe area
  [above](#body-and-screen) are all a page needs.
- An app that measures the safe area on an element of its own under `<body>`, with `env(safe-area-inset-*)` as its padding, needs
  none of them: there the phone's insets stand in, and the app hears a `resize` when they change. React Native apps with the
  `SafeAreaProvider` of react-native-safe-area-context measure it that way, and so do Flutter apps from 3.50 on whose
  `web/index.html` has `viewport-fit=cover` in its viewport tag. Nothing else in the page is rewritten.
- Fresh projects of both don't measure it: Expo Router's own provider says 0 on the web, and Flutter's viewport tag is commented
  out. Such an app lies under the clock of a phone with `viewportFit="cover"`. With `"contain"`, the default, the frame keeps the
  clock, the camera and the home bar clear for it.
- Escape goes to the page first, then to an open keyboard, then to `onEscape`. A page keeps it by `preventDefault()`.
- A link to another origin is not loaded in the frame, where most sites refuse to show: `onLeave` gets its address, and
  without one it opens in a new tab. Links with a `target` of their own do what they always do. A `download` from another
  origin is no download to a browser but a page in the frame, so it goes to `onLeave` too.
- `wait: true` hides each page until its `<html>` has `data-phone-sim-ready`, for 2500 ms after its `load` at most; a number
  is another time.
- `bridge.state` is `"loading"`, `"ready"` or `"foreign"` (lost), and `bridge.page` the window. A page of another origin is left
  alone.
- Firefox crashes when a framed page fades by a view transition, from page to page or by `startViewTransition()`, while the
  phone has its 3D body. There the bridge skips the fade and the page changes at once; as for every skipped one, the
  transition's `ready` is rejected. An iframe without a bridge isn't spared.
- While the frame is not `active`, Escape and links are the page's own, and nothing is hidden.

## The keyboard

`attachKeyboard` draws the phone's keyboard over the page when one of its fields takes the focus, and moves the page up with it:

```js
import "@n-uf/phone-sim/styles.css";
import "@n-uf/phone-sim/keyboard.css"; // after styles.css
import { attachKeyboard } from "@n-uf/phone-sim/keyboard";

const keyboard = attachKeyboard(phone); // the frame's root element
const end = keyboard.watch(iframe.contentWindow); // or an element inside the frame
keyboard.hide(); // down, with the focus still in the field; the next press in it brings the keys back
keyboard.destroy();
```

- **The push.** What scrolls around the field does so, as little as needed. What is left, for a fixed bar or a page that
  doesn't scroll, the phone shifts under its glass (`--phone-sim-pan` on the root), as a phone does, until the page's end lies
  on the keys and no further. When the keys go, what was
  pushed comes back; a page somebody has scrolled since stays. `{ push: "none" }` leaves the page alone.
- **The keys fit the field:** `inputmode`, else its type; the last key's word from `enterkeyhint`; the first capital from
  `autocapitalize`. `words` replaces the words on the keys. There is one alphabet, the Latin one.
- **Typing** goes through the browser's own editing, so the page hears `keydown`, `beforeinput`, `input` and `keyup`, and
  `maxlength` and undo hold. Enter sends a form as the browser does, and leaves the field when the key says "done" or there is
  nothing to send. The real keyboard goes on working and lights the keys, though not in a password field.
- It opens for the mouse, the keyboard and `attachFinger`. Not for a real finger or pen, nor on a device without a mouse,
  which has a keyboard of its own; not for `inputmode="none"`, `readonly` or `disabled`.
- One page at a time: watching another one ends the last. A window is let go when its page is left; with
  [`connectPage`](#a-page-in-an-iframe) the next one is watched by itself.
- The frame fires `phone-sim-keyboard` with `{ open, height }`. `--phone-sim-keyboard-height` on the page's `<html>` (on the frame
  for a page that is its children) is what is covered, from the bottom of the glass. The home bar's band is in it, so a page
  that uses it takes `max()` with the safe area, not the sum. No page has to.
- It is hidden from assistive technology and out of the tab order: it doubles the keyboard one has. Under
  `prefers-reduced-motion: reduce` it is there and gone at once.

| Property | |
|---|---|
| `--phone-sim-key` | a key; default by `surface` |
| `--phone-sim-key-ink` | its letters |
| `--phone-sim-key-back` | what the keys lie on |
| `--phone-sim-key-go` | the last key |

It makes no composition events, gives signs other than letters and digits no `code`, and knows no autocorrection. Test on a
phone before you ship.

## In 3D

`attachPhone3D` draws a real body around the frame, with WebGL2 and no 3D library. The page stays the live element it was:
it is clicked, typed in and scrolled at every angle, and never remounted.

```js
import "@n-uf/phone-sim/styles.css";
import "@n-uf/phone-sim/3d.css"; // after styles.css
import { attachPhone3D } from "@n-uf/phone-sim/3d";

const phone3d = attachPhone3D(phone, { pose: "angle", ring: true }); // the frame's root element
phone3d.set({ pose: "back" }); // "front", "angle", "side", "back" or { yaw, pitch }
phone3d.destroy(); // the light frame again
```

The frame still says which phone it is: change its `preset`, `finish`, `orientation` and `fold`, and the body turns, folds
and is repainted. `PHONE_POSTURES` lists ways to hold a foldable, each a `fold` and an `orientation` for the frame and a
`pose` for the body.

| Option | |
|---|---|
| `pose` | how one looks at the phone; default `"angle"` |
| `turnable` | turn it by dragging the body and by the arrow keys; default `true`. `false` with the pose `"front"` fixes it |
| `ring` | a ring of light around its foot that turns with it, in the colour `--phone-sim-ring` of the frame |
| `second` | an element for the other half of a folded phone; a time that lies on it takes the colour of its text (after a change of that colour, call `set({})`), and `--phone-sim-safe-top` and `-right` on it say what to keep clear of |
| `mark` | text or a picture for the back |
| `exploded` | takes the page, the frame's chrome and the glass apart |
| `torch` | lights the flash on the back, on a phone that has one: `true`, or how bright from 0 to 1 |
| `weight` | `"3d"`, the default, or `"light"` for the light frame around the same page |
| `onFrame` | gets `state` after every picture: the angles, the fold, and where a point of the ring appears |

- `subscribe(listener)` tells another listener all that `onFrame` hears, and returns what ends that. Both also hear when the
  body goes and when `state.turnable` changes.
- `set({ weight: "light" })` turns the phone to face the viewer, lays a folded one flat, and fades the body away; `"3d"` fades
  it in again and turns it back to its pose. The page is never remounted, scrolled or left by it, and in `"light"` nothing
  runs. `weight` is what you wish for, `state.weight` what is there; another wish on the way is followed at once.
- `hold(axis)`, `turn(axis, degrees)` and `letGo(axis, speed, to)` are for a control of your own.
- `toLocal` and `toScreen` map the window onto the glass and back. The mouse swipe and the finger of `./touch` use that
  by themselves. Beside the glass a drag still turns the phone.
- When the page gets a new shape, its content fades into its own wallpaper, changes, and fades in again. So the frame's box
  has its new size a moment after you asked for it. `phone-sim-shape`, which bubbles, says when: once for every change of the
  box, the insets or the weight, with `{ width, height, safe: { top, right, bottom, left } }`. The wallpaper is the background
  of the frame and of the elements that fill it.
- Without WebGL2, and while the browser has taken the context away, the light frame is there: `state.weight` and
  `data-phone-sim-weight` say which. An inactive frame, and one without a size, has no body until it is on and has one. All
  phones of a page share one context. At rest and out of view nothing runs.
- Under `prefers-reduced-motion: reduce` the phone goes to each new state at once.
- The body is drawn beside the frame, up to `--phone-sim-bleed` (on the frame) beyond its box. What the frame stands in may
  scroll, move and scale it, but not rotate it. A scroller around it that isn't positioned gets `position: relative`.

A preset of your own has the body that its `body` describes, with a plain back. `body3d` adds to it, in the body's px and
seen from behind, from its top left corner: `depth`, a camera `plate` (`[x, y, half width, half height, radius, height]`),
up to three in `lens` (`[x, y, radius]` each) and a `flash` (`[x, y, radius]`).

## Light around the phone

Controls for a page that shows a phone: thin lines, small models, a grip on the ring. Each piece stands alone, and a
bundler drops the ones you don't import. The words are yours. `./3d` is not needed: a phone is anything with the methods
of its handle, or `null`.

```html
<div id="postures" data-phone-sim-control="postures" aria-label="How to hold it"></div>
<div id="fold" data-phone-sim-control="fold"></div>
<div id="tilt" data-phone-sim-control="tilt"></div>
<div id="drawn" data-phone-sim-control="switch" aria-label="How it is drawn"></div>
```

```js
import "@n-uf/phone-sim/controls.css";
import { foldArc, modelSwitch, postureAt, posturePicker, posturesFor, ringGrip, tiltArc } from "@n-uf/phone-sim/controls";

const words = { front: "Front", open: "Open", upright: "Upright", half: "Half open" /* … */ };
const items = posturesFor("iphone-duo", "3d").map((posture) => ({ ...posture, label: words[posture.id] }));

const tilt = tiltArc(document.querySelector("#tilt"), phone3d, { label: "Tilt" });
const picker = posturePicker(document.querySelector("#postures"), {
  items,
  value: "open",
  onPick(id) {
    const { fold, orientation, pose, exploded } = items.find((item) => item.id === id);
    Object.assign(phone, { fold, orientation }); // the <phone-sim>
    phone3d.set({ pose, exploded, turnable: pose !== "front" });
    tilt.set({ disabled: pose === "front" }); // a phone that faces you stays so
  },
});
foldArc(document.querySelector("#fold"), phone, phone3d, {
  label: "Fold",
  onFold(degrees, done) {
    if (done) picker.set({ value: postureAt("iphone-duo", degrees, phone) });
  },
});
ringGrip(phone, phone3d, { label: "Turn the phone", words: { front: "Front", side: "Side", back: "Back" } }); // with `ring: true`
modelSwitch(document.querySelector("#drawn"), {
  items: [{ id: "light", label: "2D" }, { id: "3d", label: "3D" }],
  value: "3d",
  onPick(id) {},
});
```

| Piece | |
|---|---|
| `posturesFor(preset, weight)` | the ways to hold a phone, as data: `id`, `fold`, `orientation`, `pose`, `exploded`, `needs3d`, `disabled` (it needs 3D and `weight` is `"light"`), and `nearest`: what comes closest, on this phone while it is disabled, else on the other kind of phone |
| `postureAt(preset, fold, held?)` | the one a phone is in after its fold was let go; `held` has the `orientation` and the `weight` |
| `posturePicker(host, …)` | each posture as a small model, the one in use with its screen lit. A posture of your own is drawn from the same numbers |
| `ringGrip(phone, phone3d, …)` | words and a grip on the ring of `./3d`: drag it, flick it, or click a word |
| `tiltArc(host, phone3d, …)`, `foldArc(host, phone, phone3d, …)` | a fine arc with a bead; a click goes to the nearest long mark. The fold works in the light frame too |
| `modelSwitch(host, …)` | two small models on a line of light. `light` and `3d` are drawn; an item with an `element` brings its own |

- Each returns `{ set(options), destroy() }`. `set` changes what it is given, `phone` and `disabled` too. After you moved
  or scaled the phone, `ring.set({})` puts the grip in its place again.
- The ring and the arcs click in: at the front, the sides and the back, and at an arc's long marks. They hold for a moment
  there, light up, and call `onSnap(value)`, on the ring with the degrees 0, 90, 180 or -90. A pushed ring does so at each
  quarter while it spins. What your page or a posture moves doesn't.
- One feels a tick there in Chrome on Android, through `navigator.vibrate`, once the page has been touched before. Not on an
  iPhone, and no browser lets a page tick a laptop's touchpad: there one feels the hold and sees the light. `haptic: false`
  turns the vibration off.
- What can't be used now is dimmed in its place, `aria-disabled`, and keeps the focus.
- The picker and the switch are radio groups with one tab stop, the ring and the arcs are sliders: arrow keys, Home and End.
- With `data-phone-sim-control` in the markup a host has its size before any script. Everything follows its `font-size`.
  The picker keeps room for `--phone-sim-control-count` postures, seven unless you say so. For a row, give its host
  `grid-auto-flow: column` and a size.
- `foldArc` folds a `<phone-sim>` by itself. With the frame of a framework, set its `fold` in `onFold`.

| Property | Default |
|---|---|
| `--phone-sim-control` | `currentColor`: lines, beads and lit screens. Give it a colour of its own, and what is in use stands out |
| `--phone-sim-control-ink` | `currentColor`: words |
| `--phone-sim-control-metal` | `#8e8e96`: the small models' metal |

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
| `--phone-sim-bg` | `transparent`; with a finish `#fff` or `#000`, by `surface` (there it takes a colour only) |
| `--phone-sim-ink` | `currentColor`; with a finish or `viewportFit="cover"` `#000` or `#fff`, by `surface` |
| `--phone-sim-border-color` | `currentColor` at 20 % |
| `--phone-sim-cutout-bg` | `#050506` |
| `--phone-sim-cutout-ring` | `transparent` (`rgba(255, 255, 255, 0.2)` with `surface="dark"`) |
| `--phone-sim-ring-cover` | `0.3`: how much the ring of `./3d` covers of what is under it, from 0, light alone, to 1, ink in the colour of `--phone-sim-ring`. On a light page: `1` with a dark colour |
| `--phone-sim-gap` | `2px` |
| `--phone-sim-duration` | `450ms`: how long a change of phone, orientation, fold or finish takes |
| `--phone-sim-easing` | `cubic-bezier(0.32, 0.72, 0, 1)` |

Changes move with CSS transitions, and not at all under `prefers-reduced-motion: reduce`. The cutout, the time and the icons
never cross the page: they fade out where they are and in at their new place. A `transition` of your own on the frame
replaces the library's.

The frame is `box-sizing: border-box` (exactly 390 × 844 without any reset). Centring it is yours: nothing sets
`margin: auto` or `align-self`. While inactive the root has no box rules at all.

## Versions

Calendar versions, `YY.M.R`: the year, the month of the release, and a counter within the month. Releases publish
from CI with npm provenance.

## License

MIT

phone-sim draws a phone frame around a page or a component and lets people swipe it with the mouse. It's one npm package for plain HTML, React, Vue, Svelte and Astro.

## Install the package

```sh
npm install @n-uf/phone-sim
```

The package has no dependencies. React, Vue, Svelte, Astro and `@n-uf/motion` are optional peers, so install only the ones you use.

## Import the stylesheet

Import the CSS once, wherever your app loads its global styles:

```js
import "@n-uf/phone-sim/styles.css";
```

You can also import it from a CSS file. An `@import` has to come before other rules, so with Tailwind 3 put it above the `@tailwind` lines:

```css
@import "@n-uf/phone-sim/styles.css";

@tailwind base;
@tailwind components;
@tailwind utilities;
```

## Draw your first frame

In plain HTML, register the `<phone-sim>` element and write it around your content:

```html
<script type="module">
  import "@n-uf/phone-sim/styles.css";
  import "@n-uf/phone-sim/element/register";
</script>

<phone-sim preset="iphone">
  <main>Your page</main>
</phone-sim>
```

This page has to go through a build tool that handles CSS imports, such as Vite.

In React, wrap your component:

```tsx
import "@n-uf/phone-sim/styles.css";
import { PhoneSim } from "@n-uf/phone-sim/react";

<PhoneSim preset="iphone">
  <App />
</PhoneSim>;
```

[Use phone-sim in your framework](/docs/frameworks/) has the code for HTML, React, Vue, Svelte and Astro.

## Everything you can import

| Import | What you get | Needs |
|---|---|---|
| `@n-uf/phone-sim` | Phone presets, sizes, icons and swipe rules, with no DOM | nothing |
| `@n-uf/phone-sim/dom` | `attachMouseSwipe`, `lockOverscroll`, `composeSinks` | a DOM |
| `@n-uf/phone-sim/touch` | `attachFinger`: the mouse acts as a finger, on an element or in a framed page | a DOM |
| `@n-uf/phone-sim/motion` | `motionSwipeSink`, `connectPhoneSimMotion` | `@n-uf/motion` |
| `@n-uf/phone-sim/3d` | `attachPhone3D`: a 3D phone around your live page | a browser with WebGL2; without it you see the flat frame |
| `@n-uf/phone-sim/3d.css` | The 3D phone's CSS, after `styles.css` | nothing |
| `@n-uf/phone-sim/controls` | `ringGrip`, `posturePicker`, `tiltArc`, `foldArc`, `modelSwitch`: controls that turn, tilt and fold the phone | a DOM |
| `@n-uf/phone-sim/controls.css` | The controls' CSS | nothing |
| `@n-uf/phone-sim/bridge` | `connectPage`: tells a page in an iframe about the phone around it | a DOM |
| `@n-uf/phone-sim/keyboard` | `attachKeyboard`: a phone keyboard that opens when a field gets the focus | a DOM |
| `@n-uf/phone-sim/keyboard.css` | The keyboard's CSS | nothing |
| `@n-uf/phone-sim/element` | `PhoneSimElement` and `definePhoneSimElement` | a DOM |
| `@n-uf/phone-sim/element/register` | Defines `<phone-sim>` for you | a DOM |
| `@n-uf/phone-sim/react` | `<PhoneSim>`, `useMouseSwipe` | `react` 18 or 19 |
| `@n-uf/phone-sim/vue` | `<PhoneSim>`, `useMouseSwipe` | `vue` 3.3 or later |
| `@n-uf/phone-sim/svelte` | `<PhoneSim>`, the `mouseSwipe` action | `svelte` 5 |
| `@n-uf/phone-sim/astro` | `<PhoneSim>`, with no client JavaScript when `interactive={false}` | `astro` 5 to 7 |
| `@n-uf/phone-sim/astro/motion` | `<MotionPhoneSim>` | `astro`, `@n-uf/motion` |
| `@n-uf/phone-sim/styles.css` | The frame's CSS | nothing |
| `@n-uf/phone-sim/package.json` | The package's own metadata, such as its version | nothing |

## Put a whole page in the frame

Media queries follow the browser window, not the frame. If your page depends on them, put it in an iframe inside the frame: [Show a live phone preview in your docs](/use-cases/phone-preview-in-docs/) explains when and how.

## Where to go next

- [Use phone-sim in your framework](/docs/frameworks/): the import, the header and the swipe, one section per framework.
- [Phones, sizes and colors](/docs/phones/): the phones, landscape, colors and your own sizes.
- [How the mouse swipe works](/docs/mouse-swipe/): the events your code gets, and what never swipes.
- [Use the mouse as a finger](/docs/mouse-as-finger/): drags that scroll, flicks and taps, on any page of yours.
- [Put a whole site in the phone](/docs/whole-site/): a page in an iframe that knows about the phone around it.
- [Add the phone's keyboard](/docs/keyboard/): keys that fit the field, and a page that moves up with them.
- [Put a 3D body around the frame](/docs/3d/): turn and fold the phone around the live page.
- [Controls around the phone](/docs/controls/): a grip, arcs and small models to turn, tilt and fold it.
- [Build a React device mockup with live content](/use-cases/react-device-mockup/): a longer example.

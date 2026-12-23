Pick one of five phones, turn it on its side, change its colors, or describe a phone of your own. Try the options here; the line under the demo shows the markup for what you picked.

## The five phones

| Preset | Size in CSS pixels | Cutout | Home indicator |
|---|---|---|---|
| `iphone` (default) | 390 × 844 | island | off |
| `iphone-max` | 430 × 932 | island | on |
| `iphone-notch` | 390 × 844 | notch | on |
| `iphone-se` | 375 × 667 | none | off |
| `android` | 412 × 915 | punch-hole camera | on |

The size includes the frame's border. The last column is the default, and `homeIndicator` changes it.

```tsx
<PhoneSim preset="android">
  <App />
</PhoneSim>
```

## Landscape

`orientation="landscape"` swaps the two sides and moves the cutout to the left edge. The default is `"portrait"`.

## Fit the frame to its space

`fit` decides what happens when there's less room than the phone needs:

- `"contain"`, the default, makes the frame narrower or shorter with CSS. Your content rearranges to fit.
- `"scale"` draws the whole phone smaller, text included, once the page has loaded. It keeps its full, unscaled space in the layout, so whatever follows starts lower than you'd expect. In Astro it needs the script that `interactive={false}` leaves out.
- `"none"` keeps the full size, even if it doesn't fit.

## Define your own phone

`defineDevicePreset` describes a phone that isn't in the list:

```js
import { defineDevicePreset } from "@n-uf/phone-sim";

export const compact = defineDevicePreset({
  id: "compact",
  width: 360,
  height: 780,
  cornerRadius: 32,
  cutout: { kind: "punch-hole", width: 18, height: 18, offset: 12, radius: 9 },
  homeIndicator: { width: 108, height: 4, offset: 8 },
});
```

`id`, `width` and `height` are required. Lengths are CSS pixels, for the phone held upright. A cutout's `kind` is `"island"`, `"notch"`, `"punch-hole"` or `"none"`. If the parts don't fit in the width, you get a `RangeError`.

Pass the result as `preset`, as in `preset={compact}`. On `<phone-sim>`, set the element's `preset` property.

## Status bar, clock and home indicator

| Option | Default | What it does |
|---|---|---|
| `statusBar` | `true` | Draws the status bar. `false` removes the cutout too, because it's part of the bar. |
| `time` | `"9:41"` | The clock's text. It's fixed, so the server and the browser draw the same thing. |
| `homeIndicator` | the phone's own | `true` or `false` turns the bar at the bottom on or off. |

In HTML, write `status-bar` and `home-indicator`.

## Colors and spacing

Set these custom properties on the frame or on anything around it:

| Property | Default |
|---|---|
| `--phone-sim-bg` | `transparent` |
| `--phone-sim-ink` | `currentColor` |
| `--phone-sim-border-color` | `currentColor` at 20% |
| `--phone-sim-cutout-bg` | `#050506` |
| `--phone-sim-cutout-ring` | `transparent`, or `rgba(255, 255, 255, 0.2)` with `surface="dark"` |
| `--phone-sim-gap` | `2px` |

```css
.preview {
  --phone-sim-bg: #ffffff;
  --phone-sim-ink: #16171b;
  --phone-sim-border-color: #b9bcc6;
}
```

The first five are colors. `--phone-sim-gap` is the space between the header and the content.

**On a dark page**, set `surface="dark"`. It draws a faint ring around the cutout, so you can still see it.

## Resets and Tailwind

`styles.css` isn't in a cascade layer, on purpose. Tailwind 3's reset removes every element's border from outside any layer, and it would win over a frame inside one. The frame's rules are written to outrank a `*` reset and anything in `@layer base`.

Import the stylesheet before the `@tailwind` lines, because an `@import` has to come first:

```css
@import "@n-uf/phone-sim/styles.css";

@tailwind base;
@tailwind components;
@tailwind utilities;
```

Your content inherits its text color from the frame. Browsers give buttons and form fields a color of their own, so without a reset that covers them, add `color: inherit`:

```css
.preview :is(button, input, select, textarea) {
  color: inherit;
}
```

## Center the frame

The stylesheet never centers the frame, so that your layout decides. For example, in a flex container:

```css
.preview {
  display: flex;
  justify-content: center;
}
```

Small models of the ways to hold a phone, a grip on its ring, arcs to tilt and fold it, and a switch between 2D and 3D. Each control stands alone, and the words on it are yours. Pick one to try it on the phone and to see the code that makes it.

## Set up the page

A control goes into an element of your page. With `data-phone-sim-control` in the markup, the element has its size before any script runs:

```html
<phone-sim preset="iphone-18-pro" finish="burgundy">
  <main>Your page</main>
</phone-sim>

<div id="postures" data-phone-sim-control="postures"></div>
<div id="tilt" data-phone-sim-control="tilt"></div>
<div id="fold" data-phone-sim-control="fold"></div>
<div id="drawn" data-phone-sim-control="switch"></div>
```

The ring needs no element. It lies on the ring of light around the phone.

Import the stylesheets, and give the phone its [3D body](/docs/3d/):

```js
import "@n-uf/phone-sim/styles.css";
import "@n-uf/phone-sim/3d.css";
import "@n-uf/phone-sim/controls.css";
import "@n-uf/phone-sim/element/register";
import { attachPhone3D } from "@n-uf/phone-sim/3d";

const phone = document.querySelector("phone-sim");
const phone3d = attachPhone3D(phone, { pose: "angle", ring: true });
```

The code of each control above uses these two, `phone` and `phone3d`. Import only the controls you need: a bundler leaves the others out.

The picker also needs the positions to show, each with a word of yours. `posturesFor(preset, weight)` lists the ways to hold a phone: four for most phones, seven for `iphone-duo`.

```js
import { posturesFor } from "@n-uf/phone-sim/controls";

const words = {
  front: "Front",
  angle: "Upright",
  landscape: "On its side",
  layers: "Layers",
};
const items = posturesFor("iphone-18-pro", "3d").map((way) => ({
  ...way,
  label: words[way.id],
}));
```

Each position has an `id`, a `fold` and an `orientation` for the frame, and a `pose` for the 3D body. With `"light"` as the second argument, those that need the 3D body are marked `disabled`.

## The controls

| Control | What it does | Without the 3D body |
|---|---|---|
| `posturePicker` | Shows each way to hold the phone as a small model. | works; what needs 3D is dimmed |
| `ringGrip` | Turns the phone by a grip and three words on its ring. | waits, dimmed |
| `tiltArc` | Tilts the phone up and down. | waits, dimmed |
| `foldArc` | Opens and closes a phone that folds. | works |
| `modelSwitch` | Lets people choose one of two views, such as 2D and 3D. | works |

## Keep controls in step

A control changes the phone, and your code tells the other controls. Here the picker shows the position a phone is in after somebody has folded it by the arc:

```js
import {
  foldArc,
  postureAt,
  posturePicker,
  posturesFor,
} from "@n-uf/phone-sim/controls";

const words = {
  front: "Front",
  open: "Open",
  upright: "Upright",
  half: "Half open",
  laptop: "Laptop",
  standing: "Standing",
  closed: "Closed",
};
const items = posturesFor("iphone-duo", "3d").map((way) => ({
  ...way,
  label: words[way.id],
}));

phone.preset = "iphone-duo";

const picker = posturePicker(document.querySelector("#postures"), {
  label: "How to hold it",
  items,
  value: "open",
  onPick(id) {
    const way = items.find((item) => item.id === id);
    phone.fold = way.fold;
    phone.orientation = way.orientation;
    phone3d.set({ pose: way.pose });
  },
});

foldArc(document.querySelector("#fold"), phone, phone3d, {
  label: "Fold",
  onFold(degrees, done) {
    if (!done) return;
    picker.set({ value: postureAt("iphone-duo", degrees, phone) });
  },
});
```

`foldArc` folds a `<phone-sim>` by itself. If a framework renders your frame, set its `fold` in `onFold`.

## Change or remove a control

Each function returns an object with `set` and `destroy`. `set` changes the options you give it and leaves the others, for example `picker.set({ value: "half" })`. The grip and the arcs also take another `phone`, or `null` while there is none, and `disabled`.

After you've moved or scaled the phone, call `set({})` on the ring's grip, and it finds its place again.

## Where a control snaps

The grip holds for a moment at the front, the sides and the back, and the arcs do at their long marks. A control lights up there and calls `onSnap` with the value, in degrees.

In Chrome on Android the phone in your hand also vibrates for a moment. `haptic: false` turns that off. Safari on an iPhone can't do it.

## Use the keyboard

The picker and the switch are radio groups and take the arrow keys. The grip and the arcs are sliders and take the arrow keys, Home and End. What can't be used now is dimmed in its place and keeps the focus.

## Colors and size

Everything in a control follows its `font-size`. Set these custom properties on it, or on an element around it:

| Property | What it sets | Default |
|---|---|---|
| `--phone-sim-control` | lines, beads and lit screens | the text's color |
| `--phone-sim-control-ink` | words | the text's color |
| `--phone-sim-control-metal` | the metal of the small models | a gray |
| `--phone-sim-control-count` | how many positions the picker keeps room for | 7 |

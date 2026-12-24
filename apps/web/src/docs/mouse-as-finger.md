`attachFinger` makes the mouse act as one finger on a page. The page hears touch events, a drag scrolls it, and a flick keeps going. The page needs no code for it, so you can put any page of your own in the phone.

If you only want a sideways drag to call your own code, for example to turn a page, take the [mouse swipe](/docs/mouse-swipe/) instead.

## Turn it on

Give it an element, such as the phone frame:

```js
import { attachFinger } from "@n-uf/phone-sim/touch";

const finger = attachFinger(document.querySelector("phone-sim"));
```

Call `finger.stop()` to end a press, a drag or a flick now; the next move brings the finger back. `finger.destroy()` lets go of the element for good.

You can use the finger and the mouse swipe together. When the swipe claims a drag, the finger doesn't scroll it.

## Use it on a page in an iframe

An iframe is a document of its own, so give `attachFinger` its window, each time a page has loaded in it:

```js
const iframe = document.querySelector("iframe");
let finger;

iframe.addEventListener("load", () => {
  finger?.destroy();
  finger = attachFinger(iframe.contentWindow);
});
```

This works for pages on the same origin as yours. A browser doesn't let you reach into a page on another origin, and `attachFinger` leaves such a page alone.

## What the page hears

- Pointer events with `pointerType: "touch"`, touch events, and no hover.
- After a tap, the browser's own click. If your page has replaced, removed or covered the pressed element by the `touchend`, what is there now gets the tap, as on a phone, with a click made by a script.
- A drag scrolls whatever `touch-action` and `overscroll-behavior` allow. Scroll snapping works, and the end of a list gives a little and springs back.
- A press that stops a flick is not a click.

With `prefers-reduced-motion: reduce`, a flick goes straight to where it would come to rest.

## What stays a mouse

- Text fields, so you can place the caret and select text. A press there can also bring up [the phone's keyboard](/docs/keyboard/).
- Scrollbars and the wheel.
- The other mouse buttons.
- Pens and real fingers.

Escape ends a drag.

## The fingertip

A soft round spot replaces the arrow. `attachFinger(phone, { spot: false })` keeps the arrow. Set these custom properties on the element, or in the framed page, to change the spot:

| Property | What it sets |
|---|---|
| `--phone-sim-finger-size` | its size |
| `--phone-sim-finger-fill` | its color |
| `--phone-sim-finger-edge` | the color of its edge |
| `--phone-sim-finger-press` | how far it shrinks while pressed, as a scale |
| `--phone-sim-finger-dot` | a small dot of this color at the exact point, for a drawing, say |

## On a phone in 3D

A phone in 3D is seen at an angle, so a point in the window isn't the same point on the glass. The finger finds the glass of a [3D phone](/docs/3d/) by itself, whether you attach it to the frame or to something inside it, and also when the 3D body comes or goes later.

Only a surface of your own that you turn or tilt needs your help. Pass `toLocal`, a function that takes a point in the window and returns the point on your surface, or `null` beside it. Here the surface is turned upside down:

```js
const map = document.querySelector(".map");

attachFinger(map, {
  toLocal(x, y) {
    const { right, bottom, width, height } = map.getBoundingClientRect();
    const point = { x: right - x, y: bottom - y };
    return point.x < 0 || point.y < 0 || point.x > width || point.y > height ? null : point;
  },
});
```

A page in an iframe doesn't need this, because the browser already gives it points on its own surface.

## Test on a real phone too

Most of these events are made by a script. Their `isTrusted` is `false`, and `:hover` styles still apply. The finger shows how your page behaves on a phone while you build it. It doesn't replace a test on a phone before you ship.

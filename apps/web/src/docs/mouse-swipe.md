Desktop browsers don't turn a mouse drag into a swipe. phone-sim watches the drag, decides whether it's a swipe, and calls your functions as it starts, moves and ends.

If the whole page should scroll, flick and tap as on a touchscreen, without code of your own, [use the mouse as a finger](/docs/mouse-as-finger/) instead.

## The four events

Pass a `sink`, an object with any of these four functions. Without a sink, a mouse drag does what it always does.

| Function | When it's called | What it gets |
|---|---|---|
| `onStart` | the drag became a swipe | where the press began, as `x` and `y` |
| `onMove` | the mouse moved | the distance from the press, as `dx` and `dy` |
| `onEnd` | the button was let go far enough away | `direction`: `1` to the right or down, `-1` to the left or up |
| `onCancel` | the swipe was called off | the `reason`, such as `"short-drag"` or `"escape"` |

```tsx
<PhoneSim
  sink={{
    onMove: ({ dx }) => drag(dx),
    onEnd: ({ direction }) => turnPage(-direction),
    onCancel: () => putBack(),
  }}
>
  <Pages />
</PhoneSim>
```

`drag`, `turnPage` and `putBack` stand for your own functions. Every swipe that starts ends with either `onEnd` or `onCancel`, so put the content back in `onCancel`.

The swipe runs sideways by default. `axis="y"` makes it run up and down.

phone-sim doesn't move or scroll anything by itself. It calls your functions, and they move the content. It also can't follow a drag inside an `<iframe>` from outside: see [Swipe inside your own iframe](#swipe-inside-your-own-iframe).

## What counts as a swipe

| Threshold | Default | Meaning |
|---|---|---|
| `decidePx` | `8` | The drag is judged after this many pixels. |
| `axisRatio` | `2` | It must go more than this many times as far along the axis as across it. |
| `holdToSelectMs` | `500` | Hold the button this many milliseconds before you move, and you select text instead. |
| `minCommitPx` | `24` | Let go before this many pixels, and the swipe is cancelled. |

Pass `thresholds` to change them, for example `thresholds={{ minCommitPx: 40 }}`.

A swipe is also cancelled when you press Escape, when the mouse leaves the window or the window loses focus.

The click at the end of a swipe is swallowed, so a swipe that starts on a button doesn't press it. A plain click works as usual.

## What stays native

Some drags never become swipes:

- on form fields, `pre` code blocks and editable text;
- on sliders, scrollbars, dividers and tab lists marked with their ARIA roles;
- on anything that scrolls along the swipe's axis by itself;
- with a modifier key, with another mouse button, with a pen or a finger;
- on the second press of a double click.

Inline `<code>` in a sentence swipes like the text around it. To let people select it by dragging, add it to the exclusions, and show the text cursor over it:

```tsx
<PhoneSim sink={sink} exclusions={{ selector: "code" }}>
  <Article />
</PhoneSim>
```

```css
[data-phone-sim-swipe] code {
  cursor: text;
}
```

## Keep an element out of the swipe

Put `data-swipe-keep` on an element that handles its own drags, such as a map or a drawing area. Everything inside it is kept too. `data-phone-sim-keep` does the same.

```html
<div data-swipe-keep>Drags here stay with this element</div>
<div data-swipe-keep="x">Only sideways drags stay here</div>
```

An empty value or `"both"` covers both axes, and `"x"` or `"y"` covers one.

## Send one swipe to two places

`composeSinks` calls several sinks for the same swipe, in order:

```js
import { composeSinks } from "@n-uf/phone-sim/dom";

phone.sink = composeSinks(pagerSink, {
  onEnd: ({ direction }) => console.log("swiped", direction),
});
```

A sink hears a swipe's moves and its end only if it heard its start.

## Use it with @n-uf/motion

`pagedSwipeOn` from [`@n-uf/motion`](https://motion.n-uf.com) turns pages under a finger. `motionSwipeSink` sends it mouse swipes too:

```tsx
import { motionSwipeSink } from "@n-uf/phone-sim/motion";

const sink = motionSwipeSink();

<PhoneSim sink={sink}>…</PhoneSim>;
```

In Astro, `<MotionPhoneSim>` does the same for its own frames only:

```astro
---
import MotionPhoneSim from "@n-uf/phone-sim/astro/motion";
---

<MotionPhoneSim preset="iphone">
  <main>Your page</main>
</MotionPhoneSim>
```

## Swipe inside your own iframe

The frame can't see mouse events inside an iframe, because that's a separate document. If the page in the iframe is yours, call `attachMouseSwipe` in that page:

```js
import { attachMouseSwipe } from "@n-uf/phone-sim/dom";

attachMouseSwipe(document.body, {
  sink: {
    onEnd: ({ direction }) => {
      show(-direction);
      window.parent.postMessage({ type: "swipe", direction }, window.location.origin);
    },
  },
});
```

`show` stands for your own function. The `postMessage` line is only needed if the outer page should know about the swipe, for example to update a page counter. The outer page listens for it:

```js
window.addEventListener("message", (event) => {
  if (event.origin !== window.location.origin) return;
  if (event.data?.type === "swipe") updateCounter(event.data.direction);
});
```

This works for two pages on the same origin. For pages on different origins, name the other page's origin in both places.

If the page should also know the phone's safe area and keep its links in the phone, [connect it to the frame](/docs/whole-site/).

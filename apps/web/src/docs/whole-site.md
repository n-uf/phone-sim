Put a page of your own site into the phone with an `<iframe>`, and people can use the whole site in it. The page gets the phone's width, so its mobile layout applies. `connectPage` passes on what the page can't know by itself, and takes care of its links.

## Connect the page

```html
<phone-sim preset="iphone-18-pro" viewport-fit="cover">
  <iframe src="/" title="Our site on a phone" style="flex: 1; width: 100%; border: 0"></iframe>
</phone-sim>
```

```js
import "@n-uf/phone-sim/styles.css";
import "@n-uf/phone-sim/element/register";
import { connectPage } from "@n-uf/phone-sim/bridge";

const phone = document.querySelector("phone-sim");
const iframe = phone.querySelector("iframe");

const bridge = connectPage(iframe, phone);
```

With `viewport-fit="cover"` the page fills the whole screen, as it can on a phone. Without it, the frame keeps the page clear of the camera and the home bar, so the page has nothing to keep clear of.

This works for a page on the same origin as yours. A browser doesn't let you reach into a page on another origin: it still shows in the phone if its site allows that, but nothing is passed on.

`bridge.page` is the page's window, or `null` while there's none. `bridge.destroy()` takes back everything it wrote.

## What the page gets

The page's `<html>` gets these, and they change when the phone turns or folds:

| On `<html>` | What it says |
|---|---|
| `--phone-sim-safe-top`, `-right`, `-bottom`, `-left` | the space that the camera, the corners and the home bar take, with `viewport-fit="cover"` |
| `--phone-sim-fold` | the angle of a phone that folds |
| `data-phone-sim-orientation` | `portrait`, `landscape` or `landscape-secondary` |
| `data-phone-sim-posture`, `data-phone-sim-hinge` | how a phone that folds is held |

In an iframe, `env(safe-area-inset-top)` is always 0. Write both, and the same line works in the frame and on a real phone:

```css
header {
  padding-top: max(var(--phone-sim-safe-top, 0px), env(safe-area-inset-top));
}
```

On a real phone, `env()` gives values only if your page has `viewport-fit=cover` in its viewport meta tag.

The frame's events, `phone-sim-change`, `phone-sim-shape` and `phone-sim-keyboard`, are fired on the page's `<html>` too.

## Do something with each page

`onPage` is called once for each page, as soon as its DOM is ready. Return a function, and it's called when that page goes. This adds the [finger](/docs/mouse-as-finger/) and the [keyboard](/docs/keyboard/) to every page people open:

```js
import "@n-uf/phone-sim/keyboard.css";
import { attachKeyboard } from "@n-uf/phone-sim/keyboard";
import { attachFinger } from "@n-uf/phone-sim/touch";

const keyboard = attachKeyboard(phone);

connectPage(iframe, phone, {
  onPage(page) {
    const finger = attachFinger(page);
    const end = keyboard.watch(page);
    return () => {
      finger.destroy();
      end();
    };
  },
});
```

One call of `connectPage` is enough for a phone, so put everything you need into its options.

## What links do

A link to another page of your site opens in the phone. A link to another site opens in a new tab, because most sites refuse to be shown in an iframe. `onLeave` gets its address instead:

```js
connectPage(iframe, phone, {
  onLeave: (url) => console.log("a link leads to", url),
});
```

A link with a `target` of its own does what it always does. In the phone above you see that too: this site's own links to other sites have `target="_blank"`.

## When a page doesn't come

`onLost` is called when there's no page to reach: the browser shows an error page, the page is on another origin, or none has come within 10 seconds. If one comes later after all, `onPage` is called.

`bridge.state` says the same at any time: `"loading"`, `"ready"` or `"foreign"`.

## Hide a page until it's ready

A page that builds itself with a script can look unfinished at first. With `wait: true` it stays hidden until its `<html>` has the attribute `data-phone-sim-ready`, or for 2.5 seconds after it has loaded. A number sets another time, in milliseconds.

## Escape

`onEscape` is called when somebody presses Escape in the page and neither the page nor an open keyboard has used it. Call `preventDefault()` in your page to keep the key.

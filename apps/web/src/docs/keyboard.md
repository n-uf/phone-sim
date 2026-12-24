`attachKeyboard` draws a phone keyboard over your page when a field gets the focus, and moves the page up so the field stays in sight. It's a drawn keyboard, not Apple's or Google's: use it to show a page, and test on a phone before you ship.

## Add the keyboard

Import its stylesheet after the frame's own. Give `attachKeyboard` the frame's element, and tell it what to watch:

```js
import "@n-uf/phone-sim/styles.css";
import "@n-uf/phone-sim/keyboard.css";
import { attachKeyboard } from "@n-uf/phone-sim/keyboard";

const phone = document.querySelector("phone-sim");
const form = phone.querySelector("form");

const keyboard = attachKeyboard(phone);
keyboard.watch(form);
```

`watch` takes an element inside the frame, or the window of a page in an iframe on the same origin. For an iframe, [`connectPage`](/docs/whole-site/) tells you when each page is ready.

`keyboard.hide()` puts the keys down and leaves the focus in the field. The next press in the field brings them back. `keyboard.destroy()` takes the keyboard away for good.

## Which keys a field gets

| In your markup | On the keyboard |
|---|---|
| `inputmode`, else `type` | letters, letters with `@` and `.` for email, or numbers |
| `enterkeyhint` | the word on the last key, such as "next" or "search" |
| `autocapitalize` | whether the first letter is a capital |

There's one alphabet, the Latin one. To translate the words on the keys, pass them as `words`:

```js
const german = attachKeyboard(phone, {
  words: { space: "Leerzeichen", done: "Fertig", next: "Weiter" },
});
```

## How the page moves up

What scrolls around the field scrolls, as little as needed. If that isn't enough, for example for a bar fixed to the bottom, the frame shifts the page under the glass, as a phone does. When the keys go, the page comes back, unless somebody has scrolled it in between.

`attachKeyboard(phone, { push: "none" })` leaves the page where it is.

Your page can also make room by itself. The frame fires `phone-sim-keyboard` when the keyboard comes and goes:

```js
phone.addEventListener("phone-sim-keyboard", ({ detail }) => {
  console.log(detail.open, detail.height);
});
```

The same height is in `--phone-sim-keyboard-height`, on the frame or on the `<html>` of a page in an iframe. The home bar's space is part of it, so take `max()` with the safe area instead of the sum:

```css
.save-bar {
  padding-bottom: max(
    var(--phone-sim-safe-bottom, 0px),
    var(--phone-sim-keyboard-height, 0px)
  );
}
```

Room you make this way counts first: the page then moves up only as far as the field is still covered, and with `push: "none"` it doesn't move at all.

## What your page hears

A key types through the browser's own editing. Your page hears `keydown`, `beforeinput`, `input` and `keyup`, and `maxlength` and undo work as usual. Enter sends the form.

The keyboard on your desk goes on working, and lights the keys as you type, except in a password field.

## When it stays away

- On a phone or tablet, which has a keyboard of its own.
- For a real finger or a pen.
- For fields with `inputmode="none"`, `readonly` or `disabled`.

Screen readers don't see it, and Tab passes it by: it only doubles the keyboard people have.

## Colors

Set these custom properties on the frame:

| Property | What it colors |
|---|---|
| `--phone-sim-key` | a key |
| `--phone-sim-key-ink` | the letters |
| `--phone-sim-key-back` | what the keys lie on |
| `--phone-sim-key-go` | the last key |

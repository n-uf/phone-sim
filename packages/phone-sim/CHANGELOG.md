# Changelog

Versions are calendar versions, `YY.M.R`: the two-digit year, the month of the release, and a counter that starts at
`0` each month.

## 26.12.7 — 2026-12-25

- **Corrected: 26.12.6 said too much of Expo and Flutter.** An app gets the phone's safe area by itself if it measures it, as React
  Native apps do with the `SafeAreaProvider` of react-native-safe-area-context, and Flutter apps from 3.50 on with
  `viewport-fit=cover` in the viewport tag of their `web/index.html`. Fresh projects of both don't: Expo Router's own provider says 0
  on the web, and Flutter's viewport tag is commented out. With `viewportFit="contain"`, the default, the frame keeps the clock clear
  for them.
- Fixed: with `./touch`, what a page opens for writing right under the finger keeps the focus. A `contenteditable` lost it at once,
  so nothing that was typed came in.
- Fixed: after a tap with the mouse a button has no focus ring, as after one with a real finger. A field keeps its own, also
  one inside an element that hands the focus on to it.
- Fixed: with `./touch`, a page that is open for writing as a whole, by `designMode`, is the mouse's to write in, as a field is.

## 26.12.6 — 2026-12-25

**A web build of an app made with Expo or Flutter works in the phone as it is.** Put it in an iframe, connect it with `./bridge`, and it
keeps clear of the clock, the camera and the home bar without a line of yours. Both measure the safe area on an element of their
own under `<body>`; there the phone's insets stand in, and the app hears a `resize` when they change. Nothing else in the page is
rewritten: what a style sheet says stays the page's to write, as the guide shows.

- Fixed: with `./touch`, a list of React Native Web scrolls. Such a list has a `scrollTo` of its own, which hid the browser's.
  `./keyboard` had the same fault where it brings a field into sight.
- Fixed: `touch-action` holds on what only hides its overflow, as under a real finger. An SVG does that by itself, so in an app with
  a drawing under the finger, a drag that the app had kept for itself was taken from it as a scroll.
- `./bridge` weighs 2.4 KB, 0.3 KB more than before.

## 26.12.5 — 2026-12-25

**The `iphone-duo` has its time at the side, and a page gets another layout there.** On the real phone the time runs down the right
side, over one ring for battery, Wi-Fi and signal. The page keeps clear of that strip:

| `safe` with `viewportFit="cover"`: top, right, left | Until now | Now |
|---|---|---|
| closed | 75, 0, 0 | 17, 84, 0 |
| closed, on its side | 32, 75, 75 | 17, 0, 84 or 17, 84, 0 |
| half open | 38, 0, 0 | 17, 0, 0 |
| open | 38, 0, 0 | 17, 88, 0 |
| open and upright | 32, 17, 17 | 72, 17, 17 |

So a page on the closed phone is 382 px wide instead of 466, and 594 px with the phone on its side, as in Safari on iPhone Duo.
A page that the frame pads, or that uses all four `--phone-sim-safe-*`, needs no change. One that covers the glass and looks
at the top alone now runs under the time: add the sides. The camera of the closed phone moves by 2 and 3 px. No other phone
changes.

- New: `rail: { width, top }` for `defineDevicePreset`, on the phone and on its `cover`: the status bar down the side for a phone of
  your own. The root has `data-phone-sim-rail`, `side` or `top`, while there is one. `PHONE_ICONS` has the `ring`.
- Half open, `./3d` lays the time on the half that isn't the page's: white on the dark glass, in the colour of its text on a pane
  of yours (`second`). What such a pane keeps clear of is in its `--phone-sim-safe-top` and `--phone-sim-safe-right`.
- Fixed: a phone that `./3d` takes apart has its status bar, its home bar and its sheet of glass with `fit="contain"`, the default,
  too, and not with `fit="none"` alone; it shows a new `time` at once, and keeps its home bar when it is unfolded meanwhile.
- The frame now weighs 16.9 KB, 0.5 KB more than before, and `./3d` 20.6 KB, 0.4 KB more.

## 26.12.4 — 2026-12-24

- Fixed: Firefox no longer crashes when a page that `./bridge` connects fades by a view transition under the body of `./3d`.
  The fault is the browser's: it can't draw such a fade in an iframe while something around it is turned and clipped round.
  So in Firefox, and only while the phone has its 3D body, the page changes at once. Everywhere else it keeps its fade.
- Fixed: with a `finish`, the metal of the light frame no longer breaks into dots at the bottom corners of a small phone in
  Chrome on a screen with one pixel per px. Its bottom edge is now as dark in every browser as that of the body of `./3d`;
  Firefox and Safari drew it brighter.
- Types only, no script has changed: `./keyboard` declares the event `phone-sim-keyboard`, so a listener knows its `detail`;
  `onPick` of `modelSwitch` and `posturePicker` gets the type of the ids that were given instead of any `string`; and
  `./element/register` alone makes `<phone-sim>` known to `querySelector` and `createElement`, as `./element` does.
- Fixed: `./touch` taps what is there after the `touchend`, as real touch does. Where a page replaced, removed or covered the
  pressed element by then, the old element still got the mouse events, the focus was lost and often no click came. So the
  `123` key of `./keyboard` closed the keyboard. Now what is at the point of the press gets them, with a click made by
  script; if that is nothing of the target's, nothing is tapped. A tap on an element that stays is as before, with the
  browser's own trusted click.
- Fixed: `./touch` sends no more events of a press once the page has called `destroy()` in the middle of it, no second
  `pointercancel` when the page calls `stop()` at the first, and no pointer events to elements outside its target.
- Fixed: the Tab key goes from the phone of `./3d` down to its ring. With `ringGrip` called after `attachPhone3D` the ring
  came first. Now the order is the frame, the body, the ring, whichever is made first.

## 26.12.3 — 2026-12-24

**The open `iphone-duo` has another size, because the old one was wrong:** 951 × 669 instead of 890 × 626, and half of it
475 × 669 instead of 445 × 626. Closed it stays 466 × 678. A page laid out for the old width gets 61 px more. The phone is
drawn as large as before; its body, corners and buttons are measured in the new points. In a foldable of your own with an
odd width, a folded page now has whole pixels too: the odd one is the hinge's.

**With a `finish`, the light frame looks like the body of `./3d` seen from the front:** the same curve in the corners, the metal
in its own colour with fine lines of light and shade, antenna lines, a rim that catches a little light, and buttons with a
gap around them. No size changes. The metal is one picture in the frame's style, so a Content-Security-Policy with an
`img-src` needs `data:` in it; without it the band is plain black. The custom properties `--phone-sim-rim`,
`--phone-sim-buttons` and `--phone-sim-button-widths` are gone. The frame may weigh 16 KB for it.

New:

- Entry `./controls`, with `controls.css`: postures as small models, a grip on the ring, arcs for tilt and fold, and a switch
  of two models. The ring and the arcs click in at their marks. Each piece stands alone.
- Entry `./bridge`: `connectPage(iframe, phone)` tells a page of the same origin in an iframe what the phone around it says,
  and takes care of Escape, of links that leave, and of pages that never come.
- Entry `./keyboard`, with `keyboard.css`: `attachKeyboard(phone)` draws the phone's keyboard when a field takes the focus,
  types with it, and moves the page up as a phone does.
- `phone-sim-change` carries the new shape: `width`, `height` and `safe`. `--phone-sim-pan` on the root shifts the page up under
  the glass.

The phones:

- `iphone-air`: the island lies 6 px lower, 20 px from the top. The page keeps clear of 68 px instead of 62, at the top
  upright and at both sides on its side.
- `iphone-max` and `iphone-notch`: with `viewportFit="cover"` the page is told of 34 px at the home bar instead of 21,
  upright. A contained page stays where it was. A home indicator of your own can say the same with `coverSpace`.
- A phone of your own whose `cornerRadius` is more than half its shorter side gets half of it, as CSS draws it. The margins
  and the status bar go by that too, and a pill has a whole rim.
- Fixed: a finish of your own whose `metal` or `back` is a list, as `["#fff"]` in a page's JSON, counts as no finish. It threw.
- With a `finish`, in a high-contrast theme: a plain band in the theme's text colour, glass and icons in the theme's colours,
  and the focus as a ring of its own around the band. In print the phone keeps its colours.

The 3D body:

- `./3d`: the option `torch` lights the flash on the phone's back, `true` or as bright as a number from 0 to 1 says, and
  `state.torch` says how bright it is. The frame fires `phone-sim-tap` with the part of the body that was tapped: `"torch"`,
  `"camera"`, `"back"` or `"side"`, and `phone-sim-hover` with the one under the mouse, or `null`. A press that is no drag
  leaves the phone as it was, and `onFrame` is also called when the body goes.
- `./3d`: `weight: "light"` goes over to the light frame around the same page, and `"3d"` back.
- `./3d`: the frame fires `phone-sim-shape` with the page's new width, height and safe area once they are in the layout.
- `./3d`: `--phone-sim-ring-cover: 1` draws the ring as ink rather than light, so that one sees it on a light page.
- `./3d`: `subscribe()` for more than one listener, and `state.turnable`.
- `./3d` may weigh 20 KB, script and styles together, for all of this.
- Fixed: `NaN` or an infinite number as an angle, a speed or a brightness is ignored. The phone vanished for good.
- Fixed: an error in `onFrame` no longer stops the phone in the middle of a turn. It goes to `reportError`.
- Fixed: the back of a phone of your own with very round corners no longer sticks out behind them.
- Fixed: a `mark` that can't be drawn, as a picture of another origin without its leave, is left out and goes to `reportError`.
- Fixed: a press made by a script, which can't be captured, no longer ends all dragging.
- Fixed: a preset of your own that keeps its `id` and changes its size or insets changes the page unseen, as any other does.
- Fixed: with something selected on the page, a drag turns the phone in WebKit too, instead of dragging the selection.
- Fixed: a throw of the phone is as fast as the hand was, also on a slow computer, where few moves arrive in it.
- Fixed: `ring()` of a state one still holds no longer throws when the ring has gone.
- Fixed: no thin dark lines along the page and the sheets of a phone that is taken apart, and a clean edge around the flash
  and the sensor at every size and angle.

The finger of `./touch`, after a first use of it in drawing:

- `attachFinger` on the frame or an element inside it finds the glass of a 3D phone by itself, also when the body comes or
  goes later. `toLocal` is needed only for surfaces of your own, and is the stronger where both are there.
- A surface whose CSS scale changes in the middle of a drag no longer moves its page by that.
- In Firefox a tap of the finger on a `<label>` reaches its field: a text field gets the focus, a checkbox its tick.
- A flick keeps its speed on a slow computer. Where the page heard of the mouse less than every 40 ms, there was no flick.
  And where the button came up further on than the last move had told, that last way counts.
- A mouse swipe that is given up with the button still down, by Escape or on the way out of the window, takes the finger's
  touch with it at once: the page hears `touchcancel`, never the end of a finished touch.
- A second mouse button whose release never reaches the page no longer keeps the finger listening there.
- `touch-action` counts on a canvas, an image and an SVG that sit in a line. A drag on `<canvas style="touch-action: none">`
  draws, and no longer scrolls the page.
- Escape gives up any press under way, also one that has not moved: `pointercancel` and `touchcancel`, the key marked as
  used, and no click. Until now a press of under 15 px left the key to the page.
- `finger.pressed`: whether the finger is down, until the button is up, also after Escape or `stop()`. For a page around the
  frame that closes things of its own on Escape.
- Another mouse button in the middle of a press gives it up. The page hears nothing of that button and gets no menu. A real
  finger or a pen that comes down gives it up too.
- A press that stays the mouse's own shows the page's own cursor for as long as it lasts, also dragged out of its field.
- Under reduced motion a flick no longer jumps to where it would have come to rest: the page stays where it is let go of.
  A snapping scroller is at its snap position at once, as before.
- A press on a disabled control takes the focus from a field only when it is a tap, as under a real finger, and the control
  hears no `mousedown` or `mouseup`.
- In Firefox a press on text or a link in a line is the finger's too. It was taken for one on a scrollbar.

The mouse swipe: Escape before a press has decided drops that press, so that no later move makes a swipe of it. The key
stays the page's there. In a swipe Escape is as it was. With the finger on the same press, both give it up.

## 26.12.2 — 2026-12-23

**Landscape on the built-in presets looks different, because it was wrong.** It left a blank band on the cutout's side
only, ran the battery into the rounded corner, and drew a status bar no iPhone shows there. Now both sides keep the same
margin, the status bar is off unless you set `statusBar` to `true` (`android` keeps its own, and its one-sided margin), and
the time and icons keep clear of the corners. A preset of your own keeps the landscape of 26.12.1 until it has a
`landscape` field. Portrait is the same, pixel for pixel, with no new props.

- Phones: `iphone-18-pro`, `iphone-18-pro-max`, `iphone-air` and the foldable `iphone-duo`. `fold` (0 to 180) shows a
  foldable's cover, half its inner screen, or all of it.
- `finish`: a metal band, a black rim and the side buttons in CSS alone, in eight finishes (`PHONE_FINISHES`) or your own.
  The frame's box is then the body's. `surface` now says the tone of the screen: with a finish it sets the ink and the
  default background, with `viewportFit="cover"` the ink.
- `viewportFit="cover"` lets the page fill the glass, and gives it the insets of the hardware and of a shown status bar as
  `--phone-sim-safe-*`. Without it those are now `0px`; the frame pads by names of its own.
- `statusBar` also takes `"auto"`, its new default: the phone's own, for the orientation. In landscape the cutout stays
  without the bar. `orientation` also takes `"landscape-secondary"` and the other words of `screen.orientation.type`.
- Changes of phone, orientation, fold and finish move, with `--phone-sim-duration` and `--phone-sim-easing`, and not under
  reduced motion.
- The root is a size container named `phone-sim`, fires `phone-sim-change`, says more in `data-phone-sim-*`, and hides the
  page while it has `data-phone-sim-wait`.
- One tree: the frame's elements are the same for every phone. The cutout moved out of the status bar to a place of its
  own on the root, above an empty layer for later entries; the bars and the cutout are hidden, not removed, when a phone
  has none.
- `toPhoneStyleVars` no longer gives plain `px` lengths only. `--phone-sim-cutout-left` and `-top` are now `calc()` from the
  nearest edge, so that the cutout keeps its place while the frame changes size; the lengths they had are in the new
  `--phone-sim-cutout-x` and `-y`.
- `styles.css` ships without its comments; the commented source is in the repository.
- `attachMouseSwipe` takes `toLocal`, for a surface that is turned or seen at an angle.
- New entry `./touch`: `attachFinger(target)` makes the mouse one finger on an element or in a framed page of the same
  origin, with touch events, scrolling, flicks, snapping and the give at an end. Nothing else in the package imports it.
- New entry `./3d`, with a stylesheet of its own, `3d.css`: `attachPhone3D(frame)` draws a real body around the live page with
  WebGL2. It turns by hand, folds with the frame's `fold` and takes its finish; the page is clicked, typed in and scrolled
  at every angle. `body3d` gives a preset of your own a depth and cameras.
- Core: `resolvePhoneFinish`, `resolvePhoneBody`, and presets take `body`, `body3d` and `landscape`.

## 26.12.1 — 2026-12-22

First automated release published from GitHub Actions with npm trusted publishing (OIDC) and SLSA provenance, plus
GitHub Packages.

## 26.12.0 — 2026-12-22

First release.

- Core (`@n-uf/phone-sim`, no DOM): five device presets (`iphone`, `iphone-max`, `iphone-notch`, `iphone-se`,
  `android`) and `defineDevicePreset`; `resolvePhoneGeometry` for portrait and landscape with safe areas;
  `toPhoneStyleVars`; the status bar's `PHONE_ICONS` and `DEFAULT_PHONE_TIME`; the mouse swipe's press rules
  `decidePress` and `shouldCommitSwipe` with `DEFAULT_SWIPE_THRESHOLDS`.
- DOM (`/dom`): `attachMouseSwipe` (axis-aware keep attributes, semantic exclusions, axis scrollers, scrollbar
  gutters, scale-normalized coordinates, a bounded click swallow, no idle window listeners), `lockOverscroll` and
  `composeSinks`, with per-document reference-counted markers.
- Motion bridge (`/motion`): `motionSwipeSink` and `connectPhoneSimMotion` for `@n-uf/motion`'s paged swipe.
- Renderers: the light-DOM `<phone-sim>` element (`/element`, `/element/register`), React 18 and 19 (`/react`),
  Vue 3 (`/vue`), Svelte 5 (`/svelte`) and Astro 5 to 7 (`/astro`, `/astro/motion`). Toggling `active` never remounts
  the children; server rendering is deterministic.
- Unlayered `styles.css`, themed with `--phone-sim-*` custom properties.

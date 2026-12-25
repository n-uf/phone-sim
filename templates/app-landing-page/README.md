# App landing page

A landing page with your app running in it: in a phone frame on a desktop, over the whole screen on a real phone. The example app is
Teatide, a timer for six teas, made with Expo. It's made up; take it as it is, change it, or put your own app in its place.

```sh
npx degit n-uf/phone-sim/templates/app-landing-page my-landing-page
cd my-landing-page
npm install
npm run dev
```

`npm run build` writes the page to `dist/`, plain files for any web host.

## What's where

| | |
|---|---|
| `index.html` | the text, the links to the stores, and which screen each part shows |
| `src/page.css` | the look; every color is mixed from one |
| `src/phone.js` | which phone it is, and whether it keeps the camera clear for the app |
| `src/page.js` | the app in the phone, and what ties the text to it |
| `public/app/` | the web build of the app. The page shows whatever lies here |
| `app/` | the source of the example app |
| `privacy/` | an example of the privacy page that both stores ask for |

## Put your own app in

The app has to have a web build. It goes into `public/app/`, with an `index.html`. Empty that folder first, so that nothing of the
example stays in it, and delete `app/` if your app lives somewhere else.

**Expo and React Native.** In your `app.json`, set `"web": { "output": "single" }` (a new project says `server`, which needs a server
that runs) and `"experiments": { "baseUrl": "/app" }`. Then, in your app's folder:

```sh
npx expo export --platform web --output-dir ../my-landing-page/public/app
```

For the example app that's `npm run app`.

**Flutter.** Its web build asks for its files at an address of its own, so tell it where it will lie:

```sh
flutter build web --base-href /app/ -o ../my-landing-page/public/app
```

A new project has a viewport line with `viewport-fit=cover` commented out in `web/index.html`. Switch it on: the drawn phone needs it as
much as a real one.

**Swift apps, and Android apps in Kotlin,** don't run in a page as they are. Rebuild one screen as a small web page, or put a page with
a video there. Compose Multiplatform can build for the web, in Beta; we haven't tried it here.

**Does the app lie under the clock?** Then it doesn't know how much room the camera takes. That is so for a new Expo Router app, which gets
0 on the web, and for Flutter without the line above. Set `FIT` to `"contain"` in `src/phone.js`, and the phone keeps the camera and the
home bar clear for it. An app that is to have the whole screen reads the drawn phone's
[safe area](https://github.com/n-uf/phone-sim#body-and-screen) beside the real one:

```css
padding-top: max(env(safe-area-inset-top, 0px), var(--phone-sim-safe-top, 0px));
```

## Tie the text to the app

Each part of the text names a screen, by its address in the app. When a visitor scrolls there, the phone goes to it. The app isn't
loaded again, and the browser's Back button isn't filled up.

```html
<section data-app="#tea/sencha">…</section>   <!-- the app listens to `hashchange`, as the example does -->
<section data-app="/settings">…</section>     <!-- the app has a router with real paths, as Expo Router -->
```

The first part names the screen to come back to: `/` where the app has paths. A part without `data-app` leaves the app as it is.

## Give the page the app's color

What the app tells the page becomes a CSS variable there: `color` is `--app-color`, `on` is `--app-on`, the color of words on it.

```js
parent.postMessage({ app: { color: "#c0123f", on: "#ffffff" } }, location.origin);
```

There is a `parent` in a browser only, so an app that also runs on phones has to ask first where it is. The page sends the word
`hello` once it can hear; answer it with your colors. `app/src/page.ts` does all of this. An app that tells nothing
gets the two colors at the top of `src/page.css`. The line of tea behind the phone follows `level`, a share of the app's height; without
one it stays where it is. Take it out with the `<svg id="tide">` if your app has nothing to pour.

## In a folder

The page itself can lie in any folder of your site. The app can't: its build has the address in it. For `example.com/tea/` build it with
`/tea/app` in `baseUrl`, or `/tea/app/` after `--base-href`. A project site on GitHub Pages is such a folder, with the repository's name.
`npm run dev` has the app at `/app` only, so build it like that as you go, and with the folder when you publish.
(`public/.nojekyll` is there for GitHub Pages, which would leave out Expo's folder `_expo` without it.)

## The phone

It is one of no brand, with a round camera and no volume buttons. If you market an app of the App Store, Apple has rules for showing its
devices, and they rule out drawn ones: read its [marketing guidelines](https://developer.apple.com/app-store/marketing/guidelines/) before you
put another phone into `src/phone.js`.

## The stores' badges

The two store buttons are plain links. For the official badges, take Apple's from its
[marketing tools](https://toolbox.marketingtools.apple.com/en-us/app-store/us) and Google's from its
[badge page](https://play.google.com/intl/en_us/badges/), with their rules. They aren't in this template, since they aren't ours to give.

## Before you ship

The phone on the page is a drawing around your web build in the visitor's own browser. Test the app itself on real phones. Change the
name, the title, the description, the mail address and the privacy page: all of them are examples.

## License

MIT, as [phone-sim](https://github.com/n-uf/phone-sim). The font is Bricolage Grotesque under the SIL Open Font License 1.1, whose text is
`public/OFL.txt`. What the example app is built from has its licenses in `public/app/LICENSES.txt`. Both go along into `dist/`.

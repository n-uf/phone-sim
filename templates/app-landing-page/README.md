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
| `src/page.js` | the phone, the app in it, and what ties the text to the app |
| `public/app/` | the web build of the app. The page shows whatever lies here |
| `app/` | the source of the example app |
| `privacy/` | an example of the privacy page that both stores ask for |

## Put your own app in

The app has to have a web build. It goes into `public/app/`, with an `index.html`. Delete `app/` if your app lives somewhere else.

**Expo and React Native.** In your `app.json`, set `"web": { "output": "single" }` and `"experiments": { "baseUrl": "/app" }`. Then:

```sh
npx expo export --platform web --output-dir ../my-landing-page/public/app
```

For the example app that's `npm run app`.

**Flutter.** Its web build asks for its files at an address of its own, so tell it where it will lie:

```sh
flutter build web --base-href /app/ -o ../my-landing-page/public/app
```

Put `viewport-fit=cover` into the viewport line of `web/index.html`, for real phones with a camera in the screen.

**Swift and Kotlin** apps don't run in a browser. Rebuild one screen as a small web page, or put a page with a video there.

An Expo or Flutter app keeps clear of the drawn camera and the home bar by itself. In any other web app, read the phone's
[safe area](https://github.com/n-uf/phone-sim#body-and-screen) with two values instead of one.

## Tie the text to the app

Each part of the text names a screen, by its address in the app. When a visitor scrolls there, the phone goes to it. The app isn't
loaded again, and the browser's Back button isn't filled up.

```html
<section data-app="#tea/sencha">…</section>   <!-- the app listens to `hashchange`, as the example does -->
<section data-app="/settings">…</section>     <!-- the app has a router with real paths, as Expo Router -->
```

## Give the page the app's color

What the app tells the page becomes a CSS variable there: `color` is `--app-color`, `on` is `--app-on`, the color of words on it.

```js
parent.postMessage({ app: { color: "#c0123f", on: "#ffffff" } }, location.origin);
```

The page sends the word `hello` once it can hear; answer it with your colors. `app/src/page.ts` does both. An app that tells nothing
gets the two colors at the top of `src/page.css`. The line of tea behind the phone follows `level`, a share of the app's height; without
one it stays where it is. Take it out with the `<svg id="tide">` if your app has nothing to pour.

## In a folder

The page itself can lie in any folder of your site. The app can't: its build has the address in it. For `example.com/tea/` build it with
`/tea/app` in place of `/app`, in `baseUrl` or in `--base-href`.

## The stores' badges

The two store buttons are plain links. For the official badges, take Apple's from its
[marketing tools](https://toolbox.marketingtools.apple.com/en-us/app-store/us) and Google's from its
[badge page](https://play.google.com/intl/en_us/badges/), with their rules. They aren't in this template, since they aren't ours to give.

## Before you ship

The phone on the page is a drawing around your web build in the visitor's own browser. Test the app itself on real phones. Change the
name, the title, the description, the mail address and the privacy page: all of them are examples.

## License

MIT, as [phone-sim](https://github.com/n-uf/phone-sim). The font is Bricolage Grotesque under the SIL Open Font License 1.1; its text lies beside
the font files.

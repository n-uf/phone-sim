---
title: "App landing page template with a live phone demo"
description: "A free app landing page template on GitHub. Your app's web build runs live in a phone frame instead of screenshots: Expo, React Native Web or Flutter."
h1: "An app landing page with your app running in it"
mainKeyword: "app landing page template github"
kind: use-case
published: 2026-12-25
updated: 2026-12-25
image: /og-app-landing-page.png
author: n-uf
takeaways:
  - "The template is a landing page with a live phone on it, holding your app's web build in place of screenshots."
  - "It starts with a few commands, and your own app's web build goes into public/app."
  - "Each part of the text can open the screen it talks about, without loading the app again."
  - "Swift apps, and Android apps written in Kotlin, don't run in a page as they are."
  - "Check the camera and the home bar with your own app: not every Expo or Flutter app keeps clear by itself."
faq:
  - q: "Can I use the template without Expo?"
    a: "Yes. The page shows whatever web build lies in its public/app folder, as long as that has an index.html. Only the example app, a tea timer, is made with Expo, and you can delete its source. Another app may need work to stay clear of the camera, and parts that need native code won't work."
  - q: "Can a Swift or Kotlin app run in the phone?"
    a: "Swift apps don't run in a page, and neither do Android apps written in Kotlin, as they are. Rebuild one screen as a small web page, or put a page with a video there. Compose Multiplatform is different: it can build for the web, though JetBrains still marks that as Beta."
  - q: "Why is my app under the clock in the phone?"
    a: "Your app hasn't heard how much room the camera takes. A new Expo Router app gets zero on the web, and a new Flutter project has viewport-fit=cover switched off. For Flutter, switch that line on. For any app, you can set FIT to contain in src/phone.js instead, and the phone keeps the camera clear."
  - q: "What do visitors see on a real phone?"
    a: "They see the text, the store buttons and the running app as a card, with no drawn phone around it. A tap opens the app over the whole screen, and Close or Back returns to the page. That's the same whether they hold the phone upright or on its side."
sources:
  - { title: "The template's README", url: "https://github.com/n-uf/phone-sim/blob/main/templates/app-landing-page/README.md", checked: 2026-12-25 }
  - { title: "phone-sim README, version 26.12.7", url: "https://github.com/n-uf/phone-sim/blob/v26.12.7/README.md", checked: 2026-12-25 }
  - { title: "Expo: publish websites", url: "https://docs.expo.dev/guides/publishing-websites/", checked: 2026-12-25 }
  - { title: "Expo CLI: hosting with sub-paths", url: "https://docs.expo.dev/more/expo-cli/", checked: 2026-12-25 }
  - { title: "Expo: safe-area-context", url: "https://docs.expo.dev/versions/latest/sdk/safe-area-context/", checked: 2026-12-25 }
  - { title: "React Native for Web: React Native compatibility", url: "https://necolas.github.io/react-native-web/docs/react-native-compatibility/", checked: 2026-12-25 }
  - { title: "Flutter: build and release a web app", url: "https://docs.flutter.dev/deployment/web/", checked: 2026-12-25 }
  - { title: "Flutter: web viewport-fit=cover support", url: "https://docs.flutter.dev/release/breaking-changes/viewport-fit-cover-safe-area", checked: 2026-12-25 }
  - { title: "Kotlin: supported platforms", url: "https://kotlinlang.org/docs/multiplatform/supported-platforms.html", checked: 2026-12-25 }
  - { title: "Apple: App Store marketing guidelines", url: "https://developer.apple.com/app-store/marketing/guidelines/", checked: 2026-12-25 }
related: [/use-cases/foldable-phone/, /use-cases/react-device-mockup/]
---

This free app landing page template on GitHub is running below, with a made-up tea timer in its phone: swipe it, and the page takes its color. You get the whole page, the Expo app with its source, and a privacy page. Then your own app's web build takes the tea timer's place.

## What's in the template

- An icon, a name and two plain store buttons, without badge art.
- The live phone, an opening and three short parts of text, an end and a privacy page.
- Teatide, a timer for six teas, made with Expo, with its source in `app/`. Swipe to another tea, drag the tea up for more time, press start, or write a note.

It is MIT licensed. Its font, Bricolage Grotesque, is under the SIL Open Font License.

## Start it

```sh
npx degit n-uf/phone-sim/templates/app-landing-page my-landing-page
cd my-landing-page
npm install
npm run dev
```

`npm run build` writes the page to `dist/`, plain files for any web host. For GitHub Pages it brings the empty `.nojekyll` file, without which Expo's `_expo` folder may be left out.

## Put your own app in

The app needs a web build with an `index.html`, in `public/app/`. Empty that folder first, and delete `app/` if your app lives somewhere else.

**Expo and React Native.** In your `app.json`, set `"web": { "output": "single" }` and `"experiments": { "baseUrl": "/app" }`. Then, in your app's folder beside `my-landing-page`:

```sh
npx expo export --platform web --output-dir ../my-landing-page/public/app
```

Don't skip `output`: new projects from Expo's default template say `server`, which needs a running server.

**Flutter.** Tell the build where it will lie:

```sh
flutter build web --base-href /app/ -o ../my-landing-page/public/app
```

The app's build has its address in it. If your landing page lives at `example.com/tea/`, use `/tea/app` in `baseUrl`, or `/tea/app/` after `--base-href`, for the build you publish. `npm run dev` has the app at `/app` only.

Parts that need native code don't work in a web build. `Alert.alert()`, for one, does nothing there.

## Keep clear of the camera and home bar

The example app stays clear of the drawn camera and the home bar. Yours may not. We tried both kinds of project exactly as their tools create them, and both lay under the clock:

- A new Expo Router app [gets a safe area of zero on the web](https://docs.expo.dev/versions/latest/sdk/safe-area-context/).
- A new Flutter project has `viewport-fit=cover` commented out in `web/index.html`. Switch it on. The drawn phone needs it as much as a real one.

For any app there's a way without changing it: set `FIT` to `"contain"` in `src/phone.js`, and the phone keeps the camera and the home bar clear. If you'd rather use the whole screen, read the drawn phone's [safe area](https://github.com/n-uf/phone-sim/blob/v26.12.7/README.md#body-and-screen) beside the real one:

```css
padding-top: max(env(safe-area-inset-top, 0px), var(--phone-sim-safe-top, 0px));
```

## Tie the text to the app

Each part of the text names a screen. When a visitor scrolls there, the phone goes to it, without loading the app again.

```html
<section data-app="#tea/sencha">…</section>   <!-- the app listens to `hashchange`, as the example does -->
<section data-app="/settings">…</section>     <!-- the app has a router with real paths, as Expo Router -->
```

The example uses the first form. We tried the second with an Expo Router app. There the first part names `/`, the screen to come back to.

## Give the page the app's color

```js
parent.postMessage({ app: { color: "#c0123f", on: "#ffffff" } }, location.origin);
```

`color` sets the page's colors, and `on` the color of words on them. The page sends the word `hello` once it can hear; answer it with your colors. This is browser code: in an Expo app, run it on the web only, as `app/src/page.ts` does. If your app has nothing to pour, take the line of tea out with the `<svg id="tide">`.

## Swift and Kotlin apps

Swift apps don't run in a web page, and neither do Android apps written in Kotlin, as they are. Rebuild one screen as a small web page, or put a page with a video there.

[Compose Multiplatform can build for the web](https://kotlinlang.org/docs/multiplatform/supported-platforms.html), which JetBrains marks as Beta. We haven't tried it in this template.

## On a desktop and on a real phone

A mobile-only app or a mini app gets a phone on a desktop, not a note that says "open this on your phone". A mini app that needs its host app, for sign-in or payments, won't have those here.

On a real phone, there is no drawn phone. The app is a card, a tap opens it over the whole screen, and Close or Back returns to the page.

## Showing Apple's devices

The template's phone is of no brand. If you market an app that is in the App Store, Apple has rules for showing its devices there, drawn and 3D ones included. Read Apple's [marketing guidelines](https://developer.apple.com/app-store/marketing/guidelines/) before you change the phone, which `src/phone.js` sets.

The store buttons are plain links. For the official badges, take Apple's from its [marketing tools](https://toolbox.marketingtools.apple.com/en-us/app-store/us) and Google's from its [badge page](https://play.google.com/intl/en_us/badges/), with their rules.

## Before you ship

The phone on the page is a drawing around your web build in the visitor's own browser. Test the app itself on real phones. Change the name, the title, the description, the mail address and the privacy page: all of them are examples.

phone-sim isn't affiliated with Apple or Google.

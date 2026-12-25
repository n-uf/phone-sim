---
title: "App landing page template with a live phone demo"
description: "A free app landing page template on GitHub. Your app runs live in a phone frame instead of screenshots, for Expo, React Native Web and Flutter."
h1: "An app landing page with your app running in it"
mainKeyword: "app landing page template github"
kind: use-case
published: 2026-12-26
updated: 2026-12-26
draft: true
author: n-uf
takeaways:
  - "The phone on the page holds the app's own web build, so visitors use it instead of looking at screenshots."
  - "Each part of the text can open the screen it talks about, without loading the app again."
  - "On a real phone there's no phone in the phone: the app opens over the whole screen."
faq:
  - q: "Can I use the template without Expo?"
    a: "Yes. The page shows whatever web build lies in its app folder, as long as it has an index.html. That can be Expo, React Native Web, Flutter or an ordinary web app. Only the example app in the template, a timer for tea, is made with Expo, and you can delete it."
  - q: "Can a Swift or Kotlin app run in the phone?"
    a: "No. A native app needs its own system, and a browser doesn't have that. You can rebuild one screen as a small web page and show that in the phone, or put a page with a short video there. Say on the page which of the two it is, so that nobody expects more."
  - q: "What do visitors on a real phone see?"
    a: "They see the text, the store buttons and the running app as a card. A tap on the card opens the app over the whole screen, and Back returns to the page. The drawn phone is only there where the window has room for it beside the text, so nobody sees a phone inside a phone."
sources:
  - { title: "Expo: app config, experiments.baseUrl", url: "https://docs.expo.dev/versions/latest/config/app/", checked: 2026-12-25 }
  - { title: "Flutter: build and release a web app", url: "https://docs.flutter.dev/deployment/web", checked: 2026-12-25 }
related: [/use-cases/foldable-phone/, /use-cases/react-device-mockup/]
---

Below is the finished template. The phone in it holds a small app that really runs: swipe it, and the page takes its color.

## Put your own app in

The template shows whatever web build lies in its `public/app` folder. Expo makes one with a command:

```sh
npx expo export --platform web --output-dir ../my-landing-page/public/app
```

Flutter does too:

```sh
flutter build web --base-href /app/ -o ../my-landing-page/public/app
```

## Tie the text to the app

A part of the text names a screen of the app. When a visitor scrolls there, the phone goes to it.

```html
<section data-app="#tea/sencha">
  <h2>Every tea has its own time</h2>
</section>
```

## The page follows the app

What the app sends becomes a CSS variable of the page. Here that's the color of the tea and how high it stands.

```js
parent.postMessage({ app: { color: "#c0123f" } }, location.origin);
```

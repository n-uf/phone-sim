---
title: "iPhone Duo website preview: fold your own site"
description: "An iPhone Duo website preview in your browser: enter your site's address, fold or turn a phone drawn at that size, and watch your layout change."
h1: "See your website on a foldable phone like iPhone Duo"
mainKeyword: "iphone duo website preview"
kind: use-case
published: 2026-12-25
updated: 2026-12-25
image: /og-foldable-phone.png
author: n-uf
takeaways:
  - "In Safari, a closed iPhone Duo gives a page 382 CSS pixels of width, and an open one gives 951."
  - "The two web APIs that report the fold are off by default in Safari on iPhone Duo."
  - "A blank phone usually means the site refuses to be shown inside another page."
  - "Your own browser runs the page here, so test on the real phone before you ship."
faq:
  - q: "What viewport size does iPhone Duo give a web page?"
    a: "In Safari, a page is 382 by 580 CSS pixels on the closed phone and 951 by 585 on the open one. Turned, it's 594 by 368 closed and 669 by 867 open. These are the heights with the toolbar at full size. When the toolbar shrinks, the page gets a little taller."
  - q: "Can a web page tell when iPhone Duo is folded?"
    a: "Not by default. Safari on iPhone Duo has the Device Posture and Viewport Segments APIs only behind feature flags, which your visitor would have to turn on. A page still sees its own width and height change, so build the layout with ordinary media queries and treat the two APIs as an extra."
  - q: "Why is the phone blank after I enter my address?"
    a: "Most likely the site doesn't allow being shown inside another page. It says so in a frame-ancestors or X-Frame-Options header, and your browser obeys. This page can't tell when that happens. Check the address for typos too. For your own site you can allow it, but not for anybody else's."
  - q: "Is this the same as testing in Safari on iPhone Duo?"
    a: "No. Your own browser runs the page here, in a frame sized like the page in Safari. Touch, Safari's own toolbars, the fold APIs and the differences between browser engines aren't there. Use it to find layout problems early, then test on a real iPhone Duo before you ship."
sources:
  - { title: "WebKit Features for Safari 27.1", url: "https://webkit.org/blog/18486/webkit-features-for-safari-27-1/", checked: 2026-12-25 }
  - { title: "Apple: Safari 27.1 release notes", url: "https://developer.apple.com/documentation/safari-release-notes/safari-27_1-release-notes", checked: 2026-12-25 }
  - { title: "WebKit Features for Safari 27.3", url: "https://webkit.org/blog/18661/webkit-features-for-safari-27-3/", checked: 2026-12-25 }
  - { title: "MDN: CSP frame-ancestors", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors", checked: 2026-12-25 }
  - { title: "W3C: Content Security Policy Level 3", url: "https://www.w3.org/TR/CSP3/", checked: 2026-12-25 }
  - { title: "MDN: Set-Cookie", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie", checked: 2026-12-25 }
  - { title: "CSS Viewport Module", url: "https://drafts.csswg.org/css-viewport/", checked: 2026-12-25 }
  - { title: "MDN browser compatibility data 8.1.14", url: "https://github.com/mdn/browser-compat-data", checked: 2026-12-25 }
  - { title: "phone-sim README, version 26.12.5", url: "https://github.com/n-uf/phone-sim/blob/v26.12.5/README.md", checked: 2026-12-25 }
related: [/use-cases/phone-preview-in-docs/, /use-cases/react-device-mockup/]
---

This iPhone Duo website preview runs in your own browser. It is not a test in Safari. Enter your site's address, then fold the phone, open it or turn it.

A blank phone or an error in it usually means that the site refuses to be shown inside another page. For your own site, you can [allow it](#let-your-site-be-shown-here).

phone-sim isn't affiliated with Apple. iPhone Duo is Apple's name for its phone, used here only for the size.

## What changes when the phone opens

Closed, a page in Safari on iPhone Duo is 382 CSS pixels wide. Open, it is 951, about two and a half times as wide. A layout made for one column suddenly has room for more.

On this page your site isn't loaded again when you fold. It gets a new width, and its media queries answer as they do when you resize a window. In our example, pick a walk and fold the phone: your pick stays, and the layout changes around it.

That makes iPhone Duo responsive design mostly ordinary work. WebKit's advice is to use flexible layouts and media queries, and not to detect the device by its name.

**Half open**, which you can only try in a wide window, our own example lies over both halves. Any site you enter is drawn on one half only, and the other half stays dark. It keeps the width of the open phone. So don't judge your half-open layout from this.

## The page sizes Safari gives

These are the iPhone Duo viewport sizes, in CSS pixels:

| iPhone Duo | Width | Height, toolbar full | Height, toolbar small |
|---|---|---|---|
| Closed | 382 | 580 | 618 |
| Closed, turned | 594 | 368 | 406 |
| Open, turned | 669 | 867 | 902 |
| Open | 951 | 585 | 620 |
| Open, two windows side by side, each | 385 | 571 | 609 |

They come from [WebKit's notes on Safari 27.1](https://webkit.org/blog/18486/webkit-features-for-safari-27-1/), 23 October 2026. The two sizes for a single open window are with one tab. Safari 27.3 added Vertical Tabs as an option on iPhone Duo, and WebKit gives no page sizes for that layout.

The phone on this page shows the first four, with the heights for a full toolbar. It doesn't shrink the toolbar when you scroll, and it doesn't show two windows.

## What a web page can know about the fold

Width and height tell a page how much room it has, not whether the phone is folded. Two web APIs tell about the fold:

- **Device Posture:** the `device-posture` media query and `navigator.devicePosture.type`. The value `folded` means partly folded, like a book or a laptop. `continuous` means flat, and a closed phone says that too.
- **Viewport Segments:** the `horizontal-viewport-segments` and `vertical-viewport-segments` media queries and `window.viewport.segments`. They describe the areas on each side of the fold.

In Safari on iPhone Duo, both are a developer preview and off by default. To try them on the phone, open Settings > Apps > Safari > Advanced > Feature Flags. Most visitors won't have turned them on, so your layout has to work without them.

The phone on this page doesn't set them. Folding it only changes the page's size. Chrome and Edge have both APIs, but there too they report your own device, not the phone drawn here.

## Put the foldable phone in your own page

```sh
npm install --save-exact @n-uf/phone-sim
```

```js
import "@n-uf/phone-sim/styles.css";
import "@n-uf/phone-sim/element/register";
```

```html
<phone-sim preset="iphone-duo" fold="180" finish="silver" fit="scale">
  <iframe src="/" title="Our site" style="flex: 1; width: 100%; border: 0"></iframe>
</phone-sim>
```

`fold` goes from 0, closed, to 180, flat. To let readers fold the phone, add the [fold arc](/docs/controls/):

```html
<div id="fold" data-phone-sim-control="fold"></div>
```

```js
import "@n-uf/phone-sim/controls.css";
import { foldArc } from "@n-uf/phone-sim/controls";

const phone = document.querySelector("phone-sim");
foldArc(document.querySelector("#fold"), phone, null, { label: "Fold" });
```

The frame draws a phone, not Safari. For links and safe areas in a framed page, see [your whole site in the phone](/docs/whole-site/). It has no address bar or tabs, so the page's height differs from the table. In most positions your page gets more. From version 26.12.5 on, the phone's time is at the side of the screen, and the frame keeps your page clear of it. So a page is 382 pixels wide closed and 594 turned, as in Safari. Open, it's 863 pixels wide. For all 951, hide the time with `status-bar="false"`.

The package isn't stable yet, so pin an exact version.

## Let your site be shown here

Many sites forbid being shown inside another page. To allow this page to show yours, send this header with your pages:

```http
Content-Security-Policy: frame-ancestors 'self' https://phone-sim.n-uf.com
```

If your site already sends a `frame-ancestors` rule, change that one. A second header can only make the rule stricter. Current browsers then ignore an older `X-Frame-Options` header. The rule doesn't work in a `<meta>` tag.

The header lets our site frame yours. Put it on a test copy or on public pages, not on account or payment pages.

## What this doesn't test

- **Safari.** Your browser runs the page, so differences between browser engines don't show.
- **Picking by browser name.** A site that chooses its layout by the browser's name shows the version for your computer.
- **Touch.** Your mouse stays a mouse: hover still works, and no on-screen keyboard comes up.
- **A missing viewport tag.** Mobile browsers lay out a page without one as a wide desktop page and shrink it. A frame on a computer doesn't, so check that your page has `width=device-width`.
- **Safe areas.** `env(safe-area-inset-*)` is 0 inside a frame.
- **Safari's own parts.** The bar is a plain shape of ours. Safari fills the strip beside a closed phone's page with the page's background color. Here it may not match.
- **Being signed in.** Browsers can hold back a site's cookies inside another site's frame, so you may look signed out.
- **Dialogs and downloads.** The frame blocks a site's alert boxes, its downloads, new windows and tabs, and links that would replace this whole page.

Use it to see your widths change, then test on a real iPhone Duo before you ship. Without the phone, get Apple's Xcode 27.1 or later on a Mac. In its Device Hub you can create an iPhone Duo simulator and test your site there.

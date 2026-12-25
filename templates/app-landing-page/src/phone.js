// The phone on the page. It is one of no brand, for a reason: Apple's rules for marketing an app of the App Store allow drawings of
// generic phones, and neither a drawn iPhone nor what only an iPhone has, such as its sensor housing, its Ring/Silent switch or its
// volume buttons. https://developer.apple.com/app-store/marketing/guidelines/
//
// phone-sim has others, `export const PHONE = "iphone-18-pro"` for example. Whether you may show one beside your app is for you to
// find out: https://phone-sim.n-uf.com/docs/phones/

import { defineDevicePreset } from "@n-uf/phone-sim";

/** Lengths in CSS pixels. The app gets the screen: 402 × 874. */
export const PHONE = defineDevicePreset({
  id: "plain",
  label: "A phone",
  width: 402,
  height: 874,
  cornerRadius: 48,
  insetPadding: 0,
  statusBarHeight: 50,
  cutout: { kind: "punch-hole", width: 22, height: 22, offset: 15, radius: 11 },
  homeIndicator: { width: 120, height: 4, offset: 9 },
  body: { width: 426, height: 898, cornerRadius: 60, buttons: [] },
});

/** The metal around it: silver, black, glacier, burgundy, orange, navy, sage or lavender. */
export const FINISH = "silver";

/**
 * `"cover"`: the app has the whole screen, and keeps clear of the camera and the home bar by itself, as the example does.
 * `"contain"`: the phone keeps them clear for it. Take that one if your app's first line lies under the clock.
 */
export const FIT = "cover";

// Vanilla DOM: the core, the DOM layer and the custom element, with no framework or motion types installed.
import { resolvePhoneGeometry } from "@n-uf/phone-sim";
import { attachMouseSwipe, composeSinks, DEFAULT_EXCLUDE_SELECTOR, DEFAULT_KEEP_ATTRIBUTES, lockOverscroll, type MouseSwipeSink } from "@n-uf/phone-sim/dom";
import { definePhoneSimElement, type PhoneSimElement } from "@n-uf/phone-sim/element";
import "@n-uf/phone-sim/element/register";

const sink: MouseSwipeSink = { onEnd: (e) => console.log(e.direction, e.dx) };
const detach: () => void = attachMouseSwipe(document.body, { sink: composeSinks(sink, null), axis: "y", exclusions: { selector: `.grab, ${DEFAULT_EXCLUDE_SELECTOR}`, keepAttributes: DEFAULT_KEEP_ATTRIBUTES } });
const unlock: () => void = lockOverscroll("both", document);
const ctor: typeof PhoneSimElement | undefined = definePhoneSimElement("my-phone");
const el: PhoneSimElement = document.createElement("phone-sim");
el.preset = "android";
el.sink = sink;
el.orientation = "landscape";
el.finish = { id: "mint", label: "Mint", metal: "#aaccbb", back: "#99bbaa" };
el.finish = undefined;
el.viewportFit = "cover";
el.statusBar = "auto";
el.fold = 90;
el.addEventListener("phone-sim-change", (event) => console.log(event.detail.orientation, event.detail.fold));
attachMouseSwipe(document.body, { sink, toLocal: (x, y) => (x < 0 ? null : { x, y, pane: "main" }) })();
const width: number = resolvePhoneGeometry(el.preset === "android" ? "android" : "iphone").width;
export { ctor, detach, unlock, width };

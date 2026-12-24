/**
 * `@n-uf/phone-sim/bridge`: what a page of the same origin in the phone's `<iframe>` needs of the phone: its safe area,
 * orientation and events, Escape, links that leave, and a word for each new document. Uses the DOM only.
 */
export { connectPage } from "./bridge/connect.js";
export type { PageBridge, PageBridgeOptions, PageBridgeState } from "./bridge/connect.js";

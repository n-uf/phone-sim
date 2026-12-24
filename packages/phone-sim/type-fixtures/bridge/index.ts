// A framed page connected with the phone, with no framework or motion types installed.
import { connectPage, type PageBridge, type PageBridgeOptions, type PageBridgeState } from "@n-uf/phone-sim/bridge";

const iframe: HTMLIFrameElement = document.createElement("iframe");
const frame: HTMLElement = document.createElement("div");
const options: PageBridgeOptions = {
  onPage: (page) => {
    page.addEventListener("resize", () => page.scrollTo(0, 0));
    return () => console.log("gone");
  },
  onLost: () => console.log("no page"),
  onEscape: (event: KeyboardEvent) => event.preventDefault(),
  onLeave: (url: string) => location.assign(url),
  wait: true,
};
const bridge: PageBridge = connectPage(iframe, frame, options);
const state: PageBridgeState = bridge.state;
const page: Window | null = bridge.page;
connectPage(iframe, frame, { onPage: () => {}, wait: 800 }).destroy();
bridge.destroy();
// @ts-expect-error the page is the browser's to change
bridge.page = null;
export { page, state };

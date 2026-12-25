// The landing page around this app, when it runs in one: what the app tells it, and which screen it asks for. On a phone, and in
// a browser of its own, all of this does nothing.
import { Platform } from "react-native";

const web = Platform.OS === "web";
const framed = web && window.parent !== window;

/** Each value becomes a CSS variable of the page: `color` is `--app-color`. */
export type Told = Readonly<Record<string, string | number>>;
let told: Told = {};

export function tellPage(news: Told): void {
  told = news;
  if (framed) window.parent.postMessage({ app: told }, window.location.origin);
}

/** Calls `open` with the address in the page's `data-app`, now and whenever it changes: `tea/oolong`, `notes`. */
export function onAddress(open: (address: string) => void): () => void {
  if (!web) return () => {};
  const read = (): void => open(window.location.hash.replace(/^#\/?/, ""));
  // The page asks once it is ready to hear.
  const answer = (event: MessageEvent): void => {
    if (event.source === window.parent && event.origin === window.location.origin && event.data === "hello") tellPage(told);
  };
  window.addEventListener("hashchange", read);
  window.addEventListener("message", answer);
  if (window.location.hash !== "") read();
  return () => {
    window.removeEventListener("hashchange", read);
    window.removeEventListener("message", answer);
  };
}

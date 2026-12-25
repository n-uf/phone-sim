// The frame for a site of somebody else's, by the address a visitor has typed. What it may do: ../../../../README.md, "Other sites in the phone".

/**
 * It may run and be used. It can't take the visitor away, open a window (which would stand there without the words around the
 * phone), show a dialog of the browser's or start a download.
 */
const SANDBOX = "allow-scripts allow-same-origin allow-forms";
const DENIED = ["camera", "microphone", "geolocation", "payment", "display-capture", "publickey-credentials-get", "fullscreen", "picture-in-picture"];

/** A new frame for `url`, not yet in the page. `onOurs` is called when the site has led back to this one, which doesn't stand in itself. */
export function frameFor(url: string, title: string, onOurs: () => void): HTMLIFrameElement {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", SANDBOX);
  frame.referrerPolicy = "no-referrer";
  frame.allow = DENIED.map((name) => `${name} 'none'`).join("; ");
  frame.title = title;
  frame.src = url;
  frame.addEventListener("load", () => {
    try {
      // A page of ours has stopped itself by now, and left a mark (../../../lib/guard.mjs); a file of ours that is no page has our origin. A site
      // that refuses to be shown here leaves its frame empty, and that stays: a line on the page says why.
      if (frame.dataset.stopped !== undefined || frame.contentWindow?.location.origin === location.origin) onOurs();
    } catch {
      // It is another site, as it should be.
    }
  });
  return frame;
}

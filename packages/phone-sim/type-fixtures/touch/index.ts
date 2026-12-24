// The finger, on an element and on a framed page's window, with no framework or motion types installed.
import { attachFinger, type AttachFingerOptions, type Finger, type FingerPoint } from "@n-uf/phone-sim/touch";

const toLocal = (clientX: number, clientY: number): FingerPoint | null => (clientX < 0 ? null : { x: clientX / 2, y: clientY / 2, pane: "main" });
const options: AttachFingerOptions = { spot: false, toLocal };
const onElement: Finger = attachFinger(document.body, options);
const frame = document.querySelector("iframe")?.contentWindow;
const onWindow: Finger | undefined = frame ? attachFinger(frame) : undefined;
addEventListener("keydown", (event) => {
  const free: boolean = event.key === "Escape" && !onElement.pressed;
  if (free) document.querySelector("dialog")?.close();
});
onElement.stop();
onElement.destroy();
export { onWindow };

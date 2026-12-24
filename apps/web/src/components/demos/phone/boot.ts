// Starts a phone beside or in the text (demo-phone.css says where). On a real phone, and in the phone of the Mobile view, there
// is none, and nothing of it loads.
import type { DevicePresetId, PhoneFinishId } from "@n-uf/phone-sim";

/** What the phone's frame is told. The page puts it into effect at once: React in this very call, an element by itself. */
export interface Shown {
  readonly active?: boolean;
  readonly preset?: DevicePresetId;
  readonly finish?: PhoneFinishId;
}
export interface DemoOptions {
  /** A switch that takes the frame away. */
  readonly frameSwitch?: boolean;
}

/** Room for a phone in the text; the same in demo-phone.css. */
export const ROOM = "(min-width: 601px) and (min-height: 481px)";

/** Returns its end. */
export function startDemo(host: HTMLElement, show: (shown: Shown) => void, options: DemoOptions = {}): () => void {
  const room = matchMedia(ROOM);
  let end = (): void => {};
  let gone = false;
  if (document.documentElement.dataset.framed !== undefined) {
    queueMicrotask(() => show({ active: false }));
    return end;
  }
  const begin = (): void => {
    if (!room.matches) return;
    room.removeEventListener("change", begin);
    void import("./demo-phone").then(({ createDemoPhone }) => {
      if (!gone) end = createDemoPhone(host, show, options);
    });
  };
  room.addEventListener("change", begin);
  if (room.matches) begin();
  else queueMicrotask(() => gone || show({ active: false }));
  return () => {
    gone = true;
    room.removeEventListener("change", begin);
    end();
  };
}

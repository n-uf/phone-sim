// Starts a phone beside or in the text (demo-phone.css says where). On a real phone, and in the phone of the Mobile view, there
// is none, and nothing of it loads.
import type { DevicePresetId, PhoneFinishId, PhoneOrientation } from "@n-uf/phone-sim";
import type { Phone3D, Phone3DOptions } from "@n-uf/phone-sim/3d";
import { fade } from "../../../stage/fade";

/** What the phone's frame is told. The page puts it into effect at once: React in this very call, an element by itself. */
export interface Shown {
  readonly active?: boolean;
  readonly preset?: DevicePresetId;
  readonly orientation?: PhoneOrientation;
  /** A foldable's angle; other phones don't mind it. */
  readonly fold?: number;
  readonly finish?: PhoneFinishId;
}
export interface DemoOptions {
  /** A switch that takes the frame away. */
  readonly frameSwitch?: boolean;
  /** The page has choices of its own ({@link Demo.hold}): no phones by name beside it, and each phone as large as it can be. */
  readonly own?: boolean;
  /** What the page asks of the 3D body, each time it comes or is held another way. Default: turned a little, on its ring. */
  readonly look?: () => Phone3DOptions;
  /** The page puts a grip on the ring itself, or none. */
  readonly ownGrip?: boolean;
  /** Called with the 3D body when it is there, and with `null` when it goes. */
  readonly onPhone?: (phone: Phone3D | null) => void;
  /** Called when no body will come: without WebGL2, or when its file didn't load. The light frame stays. */
  readonly onFlat?: () => void;
}
export interface Demo {
  /** What the page's own choices ask for. */
  hold(held: Omit<Shown, "finish">): void;
  /** Puts another frame of the page's into this one's place: `change` does it, and may be called a moment later. */
  swap(change: () => void): void;
  end(): void;
}

/** Room for a phone in the text; the same in demo-phone.css. */
export const ROOM = "(min-width: 601px) and (min-height: 481px)";

export function startDemo(host: HTMLElement, show: (shown: Shown) => void, options: DemoOptions = {}): Demo {
  const room = matchMedia(ROOM);
  let demo: Demo | null = null;
  let asked: Omit<Shown, "finish"> = {};
  let gone = false;
  const begin = (): void => {
    if (!room.matches) return;
    room.removeEventListener("change", begin);
    void import("./demo-phone").then(({ createDemoPhone }) => {
      if (gone) return;
      demo = createDemoPhone(host, show, options);
      demo.hold(asked);
    });
  };
  if (document.documentElement.dataset.framed === undefined) {
    room.addEventListener("change", begin);
    begin();
  }
  if (document.documentElement.dataset.framed !== undefined || !room.matches) queueMicrotask(() => gone || show({ active: false }));
  return {
    hold(held) {
      asked = { ...asked, ...held };
      demo?.hold(held);
    },
    swap(change) {
      if (demo === null) void fade(change);
      else demo.swap(change);
    },
    end() {
      gone = true;
      room.removeEventListener("change", begin);
      demo?.end();
    },
  };
}

// The torch on the phone's back: a tap on the flash lights it, the pointer over it makes it blink softly three times, and its
// light falls on the wall behind the phone. The library draws the torch and says what was tapped and what is under the mouse;
// what that does, and the light on this room's wall, are the page's, and all of it is in this file.
import type { DevicePresetId } from "@n-uf/phone-sim";
import { createLight } from "./light";
import { still } from "./page";
import type { Phone3D } from "./parts";
import { addStyle } from "./style";
import css from "./torch.css?inline";

type Vec = readonly [number, number, number];

/** A blink is cut off at the first, well before the torch is bright, and the next one waits for the second. */
const [SOFT, DARK] = [0.3, 0.03];
/** Where each phone's torch is, px from its middle as seen from the front. */
const AT: Partial<Record<DevicePresetId, readonly [number, number]>> = { "iphone-18-pro": [-147, -375], "iphone-18-pro-max": [-163, -413], "iphone-air": [-127, -398], android: [57, -391], "iphone-duo": [-18, -255] };
/** How far behind the phone's middle its back and the wall are, and a body's unit in the frame's px. */
const [BACK, WALL, UNIT] = [27, 420, 0.873];

/** `place` holds the frame; the pool of light lies behind everything in it. Give what this returns the phone, once it is there. */
export function createTorch(frame: HTMLElement, place: HTMLElement): (phone: Phone3D) => void {
  addStyle(css);
  const pool = document.createElement("i");
  pool.className = "pool";
  pool.ariaHidden = "true";
  place.prepend(pool);

  let phone: Phone3D | null = null;
  let lit = false;
  let blinks = 0;
  let rising = false;
  /** Not within the phone's own drawing, which is what tells how bright it is. Three times a second at most (./light.ts). */
  const light = createLight((brightness) => queueMicrotask(() => phone?.set({ torch: brightness })), () => still.matches);
  const shine = (on: boolean): void => light.set(on ? 1 : 0);

  frame.addEventListener("phone-sim-tap", ({ detail }) => {
    if (detail.part !== "torch") return;
    blinks = 0;
    lit = !lit;
    shine(lit);
  });

  const blink = ({ torch, weight }: Phone3D["state"]): void => {
    if (blinks === 0) return;
    if (weight === "light" || still.matches) {
      // The body went in the middle of it, and comes back as it was before; or less motion is asked for now.
      blinks = 0;
      shine(lit);
    } else if (rising && torch >= SOFT) {
      rising = false;
      shine(false);
    } else if (!rising && torch <= DARK) {
      blinks -= 1;
      rising = blinks > 0;
      if (rising) shine(true);
    }
  };
  // Once for every time the mouse comes to it.
  frame.addEventListener("phone-sim-hover", ({ detail }) => {
    if (detail.part !== "torch" || lit || blinks > 0 || still.matches) return;
    blinks = 3;
    rising = true;
    shine(true);
  });

  /** The pool its beam throws on the wall: where the beam meets it, drawn out the more it comes in at a slant. */
  const glow = ({ yaw, pitch, fold, torch }: Phone3D["state"]): void => {
    const preset = frame.getAttribute("preset") as DevicePresetId;
    const at = AT[preset];
    let light = 0;
    if (torch > 0 && at !== undefined) {
      const lies = frame.getAttribute("orientation") === "landscape";
      const folds = preset === "iphone-duo";
      const a = ((yaw - (folds && !lies ? Math.sin((fold * Math.PI) / 180) * 45 : 0)) * Math.PI) / 180;
      const b = (pitch * Math.PI) / 180;
      const turn = (x: number, y: number, z: number): Vec => {
        const z1 = z * Math.cos(a) - x * Math.sin(a);
        return [x * Math.cos(a) + z * Math.sin(a), y * Math.cos(b) - z1 * Math.sin(b), y * Math.sin(b) + z1 * Math.cos(b)];
      };
      const side = at[0] + (folds ? (250 * fold) / 180 : 0);
      const from = lies ? turn(at[1], -side, -BACK) : turn(side, at[1], -BACK);
      const [x, y, z] = turn(0, 0, -1);
      light = torch * Math.min(1, Math.max(0, (-z - 0.15) * 2.2));
      if (light > 0) {
        const far = (WALL + from[2]) / -z;
        const angle = Math.atan2(y, x);
        pool.style.transform = `translate(${((from[0] + x * far) * UNIT).toFixed(1)}px,${((from[1] + y * far) * UNIT).toFixed(1)}px) rotate(${angle.toFixed(4)}rad) scale(${Math.min(2, 1 / -z).toFixed(3)},1) rotate(${(-angle).toFixed(4)}rad)`;
      }
    }
    const opacity = light.toFixed(3);
    if (pool.style.opacity !== opacity) pool.style.opacity = opacity;
  };

  return (next) => {
    // A phone that is made anew is dark.
    light.end();
    blinks = 0;
    lit = rising = false;
    phone = next;
    phone.subscribe((state) => {
      blink(state);
      glow(state);
    });
  };
}

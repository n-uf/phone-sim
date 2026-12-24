// Stands in for what `@n-uf/phone-sim/3d` is getting (see ../parts.ts): `weight`, from the body to the light frame and back
// around the same page, and `subscribe`. On the way to the light frame the phone turns to face the viewer, where both look
// alike, and only then the one fades into the other; back the same way. A new wish on the way is followed at once.
import { attachPhone3D as attachBody, type Phone3D, type Phone3DOptions, type Phone3DState } from "@n-uf/phone-sim/3d";
import css from "@n-uf/phone-sim/3d.css?inline";
import { fade } from "../fade.ts";
import { addStyle } from "../style";

addStyle(css);

export interface WeightedPhoneOptions extends Phone3DOptions {
  /** Default `"3d"`. */
  readonly weight?: "light" | "3d";
}
export interface WeightedPhone extends Omit<Phone3D, "set"> {
  set(options: WeightedPhoneOptions): void;
  /** Calls `fn` with the state after every picture; returns its undo. */
  subscribe(fn: (state: Phone3DState) => void): () => void;
}

const FACING = { pose: "front", turnable: false, exploded: false } as const;
/** The longest a phone takes to face the viewer, on a slow computer too, and how long to wait for one that isn't drawn (ms). */
const TURNS = 6000;
const UNSEEN = 1500;

export function attachPhone3D(frame: HTMLElement, options: WeightedPhoneOptions = {}): WeightedPhone {
  let given: WeightedPhoneOptions = { weight: "3d", ...options };
  let body: Phone3D | null = null;
  let state: Phone3DState = { weight: "light", webgl: "ready", moving: false, yaw: 0, pitch: 0, fold: 180, torch: 0, ring: null };
  let asked = 0;
  const hearers = new Set<(state: Phone3DState) => void>();
  let pictures = 0;
  const tell = (next: Phone3DState): void => {
    pictures += 1;
    state = next;
    for (const hear of hearers) hear(next);
    given.onFrame?.(next);
  };
  const put = (): void => {
    const made = attachBody(frame, { ...wanted(), ...FACING, onFrame: tell });
    state = made.state;
    body = state.webgl === "none" ? null : made;
  };
  const drop = (): void => {
    body?.destroy();
    body = null;
    tell({ ...state, weight: "light", moving: false, yaw: 0, pitch: 0, torch: 0, ring: null });
  };
  const wanted = (): WeightedPhoneOptions => {
    const { weight: _weight, onFrame: _onFrame, ...rest } = given;
    return rest;
  };

  const go = async (weight: "light" | "3d"): Promise<void> => {
    const mine = ++asked;
    if (weight === "3d") {
      if (body === null) await fade(() => mine === asked && put());
      if (mine === asked) body?.set(wanted());
      return;
    }
    body?.set(FACING);
    const from = pictures;
    for (const start = performance.now(); body !== null; ) {
      await new Promise((next) => setTimeout(next, 30));
      if (mine !== asked) return;
      // The first picture after that says that it moves, and on a slow computer it is a while till then.
      const drawn = pictures > from;
      if ((drawn && !state.moving) || performance.now() - start > (drawn ? TURNS : UNSEEN)) break;
    }
    // The change may come a moment later: is it still wanted?
    if (mine === asked && body !== null) await fade(() => mine === asked && drop());
  };

  if (given.weight === "3d") {
    put(); // over the light frame, which looks the same from the front: nothing to fade
    (body as Phone3D | null)?.set(wanted());
  }

  return {
    set(next) {
      const before = given.weight;
      given = { ...given, ...next };
      if (given.weight !== before) void go(given.weight ?? "3d");
      else if (given.weight === "3d") {
        const { weight: _weight, onFrame: _onFrame, ...rest } = next;
        body?.set(rest);
      }
    },
    subscribe(fn) {
      hearers.add(fn);
      return () => void hearers.delete(fn);
    },
    hold: (...axes) => body?.hold(...axes),
    turn: (axis, by) => body?.turn(axis, by),
    letGo: (axis, speed, to) => body?.letGo(axis, speed, to),
    toLocal: (x, y) => body?.toLocal(x, y) ?? null,
    toScreen: (x, y, pane) => body?.toScreen(x, y, pane) ?? null,
    get state() {
      return state;
    },
    destroy() {
      asked += 1;
      body?.destroy();
      body = null;
      hearers.clear();
    },
  };
}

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
/**
 * How long to wait for the next picture of the turn to the front, for a phone that isn't drawn at all; and for the turn as a
 * whole, which takes a computer that draws two pictures a second some ten seconds (ms).
 */
const UNSEEN = 1500;
const TURNS = 15_000;
/** So near to the front that nobody sees a difference (degrees). */
const NEARLY = 0.1;

export function attachPhone3D(frame: HTMLElement, options: WeightedPhoneOptions = {}): WeightedPhone {
  let given: WeightedPhoneOptions = { weight: "3d", ...options };
  let body: Phone3D | null = null;
  /** As the last picture showed it. */
  let state: Phone3DState = { weight: "light", webgl: "ready", moving: false, yaw: 0, pitch: 0, fold: 180, torch: 0, ring: null };
  let asked = 0;
  const hearers = new Set<(state: Phone3DState) => void>();
  /** As it is at this moment: a hand may move it more than once between two pictures. */
  const now = (): Phone3DState => body?.state ?? state;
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
    const start = performance.now();
    for (let [drawn, last] = [pictures, start]; body !== null; ) {
      await new Promise((next) => setTimeout(next, 30));
      if (mine !== asked) return;
      const time = performance.now();
      if (pictures !== drawn) [drawn, last] = [pictures, time];
      // "Not moving" isn't enough: until the first picture of the turn, on a slow computer a while, it doesn't say so yet.
      const { moving, yaw, pitch } = now();
      const faces = Math.abs(yaw - 360 * Math.round(yaw / 360)) < NEARLY && Math.abs(pitch) < NEARLY;
      if ((faces && !moving) || time - last > UNSEEN || time - start > TURNS) break;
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
      return now();
    },
    destroy() {
      asked += 1;
      body?.destroy();
      body = null;
      hearers.clear();
    },
  };
}

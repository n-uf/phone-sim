// What every piece shares: its nodes, its options and the phone it follows, and its end.

/** What a piece returns. */
export interface Control<Options> {
  /** Changes what it is given and leaves the rest. */
  set(options: Partial<Options>): void;
  /** Takes everything of it away. May be called twice. */
  destroy(): void;
}

export interface ControlledPhoneState {
  readonly weight: "light" | "3d";
  readonly moving: boolean;
  readonly yaw: number;
  readonly pitch: number;
  readonly ring: ((degrees: number, y: number) => { readonly x: number; readonly y: number; readonly light: number }) | null;
}

/** The phone as the controls see it: anything with these methods of the 3D body's handle. `./3d` is never imported. */
export interface ControlledPhone {
  readonly state: ControlledPhoneState;
  set(options: { readonly pose?: { readonly yaw: number; readonly pitch: number }; readonly exploded?: boolean }): void;
  hold(axis: "yaw" | "pitch"): void;
  turn(axis: "yaw" | "pitch", by: number): void;
  letGo(axis: "yaw" | "pitch", speed?: number, to?: number): void;
  /** Calls `fn` with the state after every picture; returns its undo. */
  subscribe(fn: (state: ControlledPhoneState) => void): () => void;
}

const KIND = "data-phone-sim-control";

/** The first element of `markup`, which holds no word of the page's. */
export function html(markup: string): HTMLElement {
  const box = document.createElement("template");
  box.innerHTML = markup;
  return box.content.firstChild as HTMLElement;
}

/** Writes `aria-*` attributes, and `text` into `into`: only if it is another, since a new text is laid out anew. */
export function say(el: Element, attributes: Readonly<Record<string, string | number | boolean>>, into?: Element, text?: string): void {
  for (const name in attributes) el.setAttribute(`aria-${name}`, `${attributes[name]}`);
  if (into && into.textContent !== text) into.textContent = text as string;
}

export const cos = (degrees: number): number => Math.cos((degrees * Math.PI) / 180);
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export type On = <K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K | "phone-sim-change", run: (event: HTMLElementEventMap[K]) => void, capture?: boolean) => void;

/**
 * The life of a piece in `host`: `parts` are put there, `draw` runs after every change of an option and every picture of
 * the phone. The host is marked with its `kind` unless the page's own markup did so, which gives it its size early.
 */
export function live<Options extends object>(host: Element, kind: string, parts: readonly Element[], options: Options, draw: (state?: ControlledPhoneState) => void, end: () => void) {
  const life = new AbortController();
  const { signal } = life;
  const ours = !host.hasAttribute(KIND);
  let now: Options & { readonly phone?: ControlledPhone | null } = options;
  let followed: ControlledPhone | null | undefined;
  let leave: (() => void) | undefined;
  if (ours) host.setAttribute(KIND, kind);
  host.append(...parts);
  /** Listens until the end. */
  const on: On = (el, type, run, capture) => el.addEventListener(type, run as EventListener, { signal, capture });
  return {
    on,
    now: () => now,
    control: {
      set(next: Partial<Options>): void {
        if (signal.aborted) return;
        now = { ...now, ...next };
        if (now.phone !== followed) {
          leave?.();
          followed = now.phone;
          leave = followed?.subscribe(draw);
        }
        draw();
      },
      destroy(): void {
        if (signal.aborted) return;
        end();
        life.abort();
        leave?.();
        for (const part of parts) part.remove();
        if (ours) host.removeAttribute(KIND);
      },
    },
  };
}

/** Which way an arrow key goes: 1, -1, or 0 for any other key and for one with a modifier. */
export const wayOf = ({ key, altKey, ctrlKey, metaKey }: KeyboardEvent): number =>
  altKey || ctrlKey || metaKey || !key.startsWith("Arrow") ? 0 : /[RU]/.test(key) ? 1 : -1;

/**
 * Turns the phone under a hand. Its state may be the present one or that of its last picture, and a browser may send
 * several moves in one picture: so it is remembered where the phone was sent since.
 */
export function puller(state: () => number, turn: (by: number) => void) {
  let seen = NaN;
  let sent = 0;
  const at = (): number => {
    const v = state();
    return v === seen ? sent : v;
  };
  return {
    /** Where the phone is, as far as one can know. */
    at,
    /** The phone may have a weight of its own and follow only in part: asked for the rest again, it is under the hand. */
    to(v: number): void {
      for (let i = 0; i < 8 && at() !== v; i += 1) {
        const was = state();
        turn(v - at());
        seen = was;
        sent = v;
      }
    },
    /** A new picture: its state counts. */
    drawn(): void {
      seen = NaN;
    },
  };
}

/** The next multiple of `step` after `v` in the direction `way`. */
export const nextStep = (v: number, step: number, way: number): number => (Math.floor((v * way) / step + 1e-3) + 1) * step * way;

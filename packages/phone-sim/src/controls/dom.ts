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
export function live<Options extends object>(host: Element, kind: string, parts: readonly Element[], options: Options, draw: () => void, end: () => void) {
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

/** The next multiple of `step` after `v` in the direction `way`. */
export const nextStep = (v: number, step: number, way: number): number => (Math.floor((v * way) / step + 1e-3) + 1) * step * way;

/** Sends one angle of the phone somewhere. A key pressed on the way counts from where the last one goes. */
export function sender(phone: () => ControlledPhone | null | undefined, axis: "yaw" | "pitch") {
  let goal: number | null = null;
  let start = 0;
  const value = (): number => phone()?.state[axis] ?? 0;
  const aim = (to: number): void => {
    goal = to;
    start = value();
  };
  return {
    from(): number {
      // It says that it moves only from its next picture on.
      return goal !== null && (phone()?.state.moving || value() === start) ? goal : value();
    },
    hold(): void {
      goal = null;
      phone()?.hold(axis);
    },
    /** Something else takes it there. */
    aim,
    /** A spring takes it there; of the hand's own speed it needs less than half. */
    to(value: number, speed = 0): void {
      aim(value);
      phone()?.letGo(axis, speed * 0.4, value);
    },
  };
}

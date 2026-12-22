// Real DOM events for the mouse-swipe tests (pointer, mouse, keyboard and focus events; never touch events), with
// a fixed `timeStamp`, and a spy that counts the listeners on a window.
import type { MouseSwipeCancelReason, MouseSwipeSink } from "../../src/dom.js";

export type Win = Window & typeof globalThis;

const stamp = <E extends Event>(event: E, t: number, trusted = false): E => {
  Object.defineProperty(event, "timeStamp", { value: t, configurable: true });
  // As the browser's own input is; an event made by script is not.
  if (trusted) Object.defineProperty(event, "isTrusted", { value: true, configurable: true });
  return event;
};

const winOf = (target: EventTarget): Win => {
  const node = target as Node & { defaultView?: Win };
  if (node.ownerDocument?.defaultView) return node.ownerDocument.defaultView as Win;
  return (node.defaultView ?? target) as Win;
};

export interface PointerInit {
  readonly x: number;
  readonly y: number;
  readonly t: number;
  readonly buttons?: number;
  readonly button?: number;
  readonly pointerId?: number;
  readonly pointerType?: string;
  /** Default `true`, as a real mouse's events are (happy-dom's own default is `false`). */
  readonly isPrimary?: boolean;
  readonly shiftKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly altKey?: boolean;
  readonly metaKey?: boolean;
  /** Default `false`: made by script. `true`: as if from the browser's own input. */
  readonly trusted?: boolean;
}

export function pointer(target: EventTarget, type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel", init: PointerInit): PointerEvent {
  const W = winOf(target);
  const down = type === "pointerdown" || type === "pointermove";
  const event = new W.PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX: init.x,
    clientY: init.y,
    pointerId: init.pointerId ?? 1,
    pointerType: init.pointerType ?? "mouse",
    isPrimary: init.isPrimary ?? true,
    button: init.button ?? (type === "pointermove" ? -1 : 0),
    buttons: init.buttons ?? (down ? 1 : 0),
    shiftKey: init.shiftKey ?? false,
    ctrlKey: init.ctrlKey ?? false,
    altKey: init.altKey ?? false,
    metaKey: init.metaKey ?? false,
  });
  target.dispatchEvent(stamp(event, init.t, init.trusted));
  return event;
}

/** A mouse press at `t`; `trusted`, as if from the browser's own input. */
export function mouseDown(target: EventTarget, detail: number, t: number, trusted = false): MouseEvent {
  const W = winOf(target);
  const event = new W.MouseEvent("mousedown", { bubbles: true, cancelable: true, composed: true, detail, button: 0, buttons: 1 });
  target.dispatchEvent(stamp(event, t, trusted));
  return event;
}

/** A click at `t`; `trusted`, as if from the browser's own input. */
export function click(target: EventTarget, detail: number, t: number, trusted = false): MouseEvent {
  const W = winOf(target);
  const event = new W.MouseEvent("click", { bubbles: true, cancelable: true, composed: true, detail, button: 0 });
  target.dispatchEvent(stamp(event, t, trusted));
  return event;
}

/** `node` as a listener at `at` sees it: the host of the outermost shadow root holding `node` and not `at`. */
function seenFrom(node: Node, at: EventTarget | null): Node {
  for (let cur = node; ; ) {
    const root = cur.getRootNode() as Node & { readonly host?: Element };
    if (root.host == null) return cur;
    for (let a = (at as Partial<Node> | null)?.nodeType === undefined ? null : (at as Node); a !== null; ) {
      if (root === a || root.contains(a)) return cur;
      a = (a.getRootNode() as Node & { readonly host?: Element }).host ?? null;
    }
    cur = root.host;
  }
}

/** {@link click}, its target retargeted at each shadow root on its way, as a browser does and happy-dom does not. */
export function retargetedClick(target: Node, detail: number, t: number, trusted = false): MouseEvent {
  const W = winOf(target);
  const event = new W.MouseEvent("click", { bubbles: true, cancelable: true, composed: true, detail, button: 0 });
  Object.defineProperty(event, "target", { get: () => seenFrom(target, event.currentTarget), configurable: true });
  target.dispatchEvent(stamp(event, t, trusted));
  return event;
}

export function key(target: EventTarget, name: string, t: number): KeyboardEvent {
  const W = winOf(target);
  const event = new W.KeyboardEvent("keydown", { bubbles: true, cancelable: true, composed: true, key: name });
  target.dispatchEvent(stamp(event, t));
  return event;
}

export function blurWindow(win: Win, t: number): void {
  win.dispatchEvent(stamp(new win.FocusEvent("blur"), t));
}

export function plainEvent(target: EventTarget, type: string, t: number): Event {
  const W = winOf(target);
  const event = new W.Event(type, { bubbles: true, cancelable: true, composed: true });
  target.dispatchEvent(stamp(event, t));
  return event;
}

/** A sink call, with the frame (move event) it happened in. */
export type SinkCall =
  | { readonly kind: "start"; readonly frame: number; readonly x: number; readonly y: number; readonly target: Element }
  | { readonly kind: "move"; readonly frame: number; readonly x: number; readonly y: number; readonly dx: number; readonly dy: number; readonly target: Element }
  | { readonly kind: "end"; readonly frame: number; readonly x: number; readonly y: number; readonly dx: number; readonly dy: number; readonly direction: -1 | 1 }
  | { readonly kind: "cancel"; readonly frame: number; readonly reason: MouseSwipeCancelReason };

/** A sink that records its calls; `frame()` stamps them with the current frame counter. */
export function recordingSink(frame: () => number): { readonly sink: MouseSwipeSink; readonly calls: SinkCall[] } {
  const calls: SinkCall[] = [];
  return {
    calls,
    sink: {
      onStart: (e) => calls.push({ kind: "start", frame: frame(), x: e.x, y: e.y, target: e.target }),
      onMove: (e) => calls.push({ kind: "move", frame: frame(), x: e.x, y: e.y, dx: e.dx, dy: e.dy, target: e.target }),
      onEnd: (e) => calls.push({ kind: "end", frame: frame(), x: e.x, y: e.y, dx: e.dx, dy: e.dy, direction: e.direction }),
      onCancel: (e) => calls.push({ kind: "cancel", frame: frame(), reason: e.reason }),
    },
  };
}

interface Registration {
  readonly type: string;
  readonly listener: unknown;
  readonly capture: boolean;
  readonly signal: AbortSignal | undefined;
  removed: boolean;
}

/** Counts the listeners added to `win` (and not removed or aborted) since the spy was installed. */
export function spyListeners(win: Win): { active(): Registration[]; restore(): void } {
  const records: Registration[] = [];
  const add = win.addEventListener;
  const remove = win.removeEventListener;
  win.addEventListener = function (this: Win, type: string, listener: unknown, options?: boolean | AddEventListenerOptions) {
    const capture = typeof options === "boolean" ? options : options?.capture === true;
    records.push({ type, listener, capture, signal: typeof options === "object" ? options.signal : undefined, removed: false });
    return add.call(this, type, listener as EventListener, options);
  } as typeof win.addEventListener;
  win.removeEventListener = function (this: Win, type: string, listener: unknown, options?: boolean | EventListenerOptions) {
    const capture = typeof options === "boolean" ? options : options?.capture === true;
    for (const r of records) if (!r.removed && r.type === type && r.listener === listener && r.capture === capture) r.removed = true;
    return remove.call(this, type, listener as EventListener, options);
  } as typeof win.removeEventListener;
  return {
    active: () => records.filter((r) => !r.removed && r.signal?.aborted !== true),
    restore: () => {
      win.addEventListener = add;
      win.removeEventListener = remove;
    },
  };
}

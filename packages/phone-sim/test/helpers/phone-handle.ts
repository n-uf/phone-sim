// A stand-in for the 3D body's handle, as the controls see it: it turns at once, tells its listeners and keeps a log.
import type { ControlledPhone, ControlledPhoneState } from "../../src/controls.js";

export interface Handle extends ControlledPhone {
  readonly log: string[];
  readonly listeners: Set<(state: ControlledPhoneState) => void>;
  /** Changes the state as something else would, and tells. */
  put(next: Partial<ControlledPhoneState>): void;
  /** Goes nowhere by itself, and says so: the real one's state before its next picture. */
  slow: boolean;
}

/** A ring 200 px to each side of the middle of a frame 400 px wide and 800 px tall. */
export const RING: NonNullable<ControlledPhoneState["ring"]> = (degrees, y) => ({ x: 200 + 200 * Math.sin((degrees * Math.PI) / 180), y: 900 + 40 * Math.cos((degrees * Math.PI) / 180) + 40 * y, light: 1 });

export function phoneHandle(first: Partial<ControlledPhoneState> = {}): Handle {
  let state: ControlledPhoneState = { weight: "3d", moving: false, yaw: 0, pitch: 0, ring: RING, ...first };
  const listeners: Handle["listeners"] = new Set();
  const log: string[] = [];
  /** What a hand holds stays where it is, whatever pose is asked for, until it is let go. */
  const held = new Set<string>();
  const put = (next: Partial<ControlledPhoneState>): void => {
    state = { ...state, ...next };
    for (const run of [...listeners]) run(state);
  };
  const handle: Handle = {
    slow: false,
    log,
    listeners,
    put,
    get state() {
      return state;
    },
    set(options) {
      log.push(`set ${JSON.stringify(options)}`);
      if (options.pose === undefined) return;
      const { yaw, pitch } = options.pose;
      // The short way round.
      const pose = { yaw: yaw + 360 * Math.round((state.yaw - yaw) / 360), pitch };
      put(Object.fromEntries(Object.entries(pose).filter(([axis]) => !held.has(axis))));
    },
    hold(axis) {
      log.push(`hold ${axis}`);
      held.add(axis);
    },
    // Heavier the further it tips, as the real one.
    turn: (axis, by) => put({ [axis]: state[axis] + (axis === "yaw" ? by : by * Math.max(0, 1 - Math.abs(state.pitch + by) / 80)) }),
    letGo(axis, speed = 0, to) {
      log.push(`letGo ${axis} ${Math.round(speed)} ${to === undefined ? "free" : Math.round(to * 10) / 10}`);
      held.delete(axis);
      if (handle.slow) return;
      if (to !== undefined && !state.moving) put({ [axis]: to });
    },
    subscribe(run) {
      listeners.add(run);
      return () => listeners.delete(run);
    },
  };
  return handle;
}

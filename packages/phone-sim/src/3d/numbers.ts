// The numbers a page gives, before they reach a spring: one that is none would never leave it again. Pure; no DOM.

/** The most any of them may be: far more than anybody turns, and a full turn is still exact in it. */
const MOST = 1e6;

/** `v`, or `other` where it is no number to reckon with. */
export const sound = (v: unknown, other: number): number => (Number.isFinite(v) ? Math.max(-MOST, Math.min(MOST, v as number)) : other);

/** What of the options takes numbers. */
interface Numbers {
  readonly pose?: unknown;
  readonly torch?: boolean | number;
}

/** `given` with what is new in `next`. A torch or a pose with something in it that is no finite number changes nothing. */
export function merged<T extends Numbers>(given: T, next: T): T {
  const all = { ...given, ...next };
  const { pose, torch } = all as Numbers;
  const { yaw, pitch } = (typeof pose === "object" && pose !== null ? pose : { yaw: 0, pitch: 0 }) as Readonly<Record<string, unknown>>;
  return {
    ...all,
    ...(!Number.isFinite(yaw) || !Number.isFinite(pitch) || pose === null ? { pose: given.pose } : null),
    ...(torch !== undefined && typeof torch !== "boolean" && !Number.isFinite(torch) ? { torch: given.torch } : null),
  };
}

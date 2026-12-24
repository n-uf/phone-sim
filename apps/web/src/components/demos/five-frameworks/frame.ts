// What the phone's frame is told (../phone), for the frameworks that draw it: each has its own way to follow a value that
// lives outside of it. And which of them runs by now, since the 3D body goes around a frame only when its framework has it.
import { DEFAULT_FINISH } from "../../../lib/rooms.mjs";
import type { Shown } from "../phone/boot";

/** As the server draws it. */
export const FIRST: Shown = Object.freeze({ active: true, preset: "iphone-18-pro", orientation: "portrait", finish: DEFAULT_FINISH });

let now = FIRST;
const hearers = new Set<() => void>();
const running = new Set<string>();
const waiting = new Map<string, () => void>();

export const shownNow = (): Shown => now;
export function tell(next: Shown): void {
  now = { ...now, ...next };
  for (const hear of hearers) hear();
}
/** Calls `fn` after every change; returns its undo. */
export function hear(fn: () => void): () => void {
  hearers.add(fn);
  return () => void hearers.delete(fn);
}

/** A framework has taken over its frame, and the frame is as {@link shownNow} says. */
export function runs(id: string): void {
  running.add(id);
  waiting.get(id)?.();
  waiting.delete(id);
}
/** Calls `fn` once this framework runs; a later call for the same one takes its place. */
export function onceRuns(id: string, fn: () => void): void {
  if (running.has(id)) fn();
  else waiting.set(id, fn);
}

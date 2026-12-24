// What one sees and feels of a place where a control clicks in: a short light, a tick in the hand where the device has one
// for the web, and a word to the page.

export interface ClickOptions {
  /** Called with the place that was reached or passed: by the hand, by a key, or while a pushed ring still spins. */
  readonly onSnap?: (value: number) => void;
  /** `false`: no vibration. The hold and the light stay. */
  readonly haptic?: boolean;
}

/** Tells the page and the hand; `main` is the place in the middle, or the front, and stronger. */
export function tick({ onSnap, haptic }: ClickOptions, value: number, main: boolean): void {
  // Asked before the visitor has used the page, a browser refuses and says so in the console.
  if (haptic !== false && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(main ? 14 : 8);
  onSnap?.(value);
}

/** Lights `el` up for a moment. What `opens` does so with movement, and not for who wants less of that. */
export function flash(el: Element, frames: Keyframe[], opens = false): void {
  if (!opens || !matchMedia("(prefers-reduced-motion: reduce)").matches) el.animate?.(frames, { duration: opens ? 320 : 560, easing: "ease-out" });
}

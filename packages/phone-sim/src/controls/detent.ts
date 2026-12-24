// Places where a control clicks in, as a good knob does: each holds for a little travel of the hand, tells that it was
// reached, and lets go without a jump. Pure; no DOM.

/** Closer than this it is there. */
const NEAR = 0.4;
/** A ring that spins freely rolls back into a place from this far at most, and from no further by itself. */
const BACK = 10;

/** Who moves the control: a hand; nobody, after a push; or a key, a click or a letting go, towards a value. `null`: the page. */
export type Mover = "hand" | "free" | number | null;

/**
 * Places at every multiple of `gap`. Each holds for `zone` of the hand's travel to either side; over the next `zone` the
 * value catches up. `tell` gets a place once for each time the control comes to it, moved by its user.
 */
export function detents(gap: number, zone: number, tell: (place: number) => void) {
  let last = NaN;
  let mover: Mover = null;
  /** Which way it went last, and where it turned round since it was pushed. */
  let way = 0;
  let turned = NaN;
  const from = (v: number): readonly [place: number, off: number] => {
    const place = Math.round(v / gap) * gap;
    return [place, v - place];
  };
  return {
    /** What a hand at `travel` shows. */
    shown(travel: number): number {
      const [place, off] = from(travel);
      const far = Math.abs(off);
      return far < 2 * zone ? place + Math.sign(off) * Math.max(0, 2 * (far - zone)) : travel;
    },
    /** Where a hand is that takes hold of `v`, so that nothing jumps: the way back from {@link shown}. */
    travel(v: number): number {
      const [place, off] = from(v);
      const far = Math.abs(off);
      return far > 0.05 && far < 2 * zone ? place + Math.sign(off) * (far / 2 + zone) : v;
    },
    moves(by: Mover): void {
      mover = by;
      way = 0;
      turned = NaN;
    },
    /** Where it is being sent, for the next key to count from. */
    goal: (): number | null => (typeof mover === "number" ? mover : null),
    by: (): Mover => mover,
    /** The control is at `v` now, and rests there or not. */
    see(v: number, rests = false): void {
      const now = Math.sign(v - last);
      if (now !== 0 && way !== 0 && now !== way) turned = last;
      way = now || way;
      // The last place on the way here. It counts from outside its own nearness, so once for each arrival.
      const place = now * Math.floor((now * v + NEAR) / gap) * gap + 0;
      const wanted = typeof mover === "number" ? (mover - place) * now >= 0 : mover === "hand" || (mover === "free" && !(Math.abs(turned - place) > BACK));
      const reached = wanted && now * (place - last) > NEAR;
      last = v;
      if (mover !== "hand" && (rests || v === mover)) mover = null;
      if (reached) tell(place); // last: it may call back
    },
  };
}

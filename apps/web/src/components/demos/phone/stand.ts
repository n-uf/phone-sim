import type { WeightedPhone } from "../../../stage/parts";

/** Where the library's pitch gets so heavy that it goes no further (degrees), and as far as it comes to rest. */
const [MOST, REST] = [80, 45];

/** After so many pictures at one angle a phone stands. A single one says nothing: some are drawn twice at the same moment. */
const STANDS = 4;

/**
 * Says whether a phone turns. Its own `moving` is true as well while only the light of its ring comes or its paint changes, so
 * this goes by the angles of its last pictures. `sent`: it was just sent on its way, and turns before it draws the first.
 */
export function turning(phone: Pick<WeightedPhone, "state" | "subscribe">, sent: boolean): () => boolean {
  let last = phone.state;
  let same = sent ? 0 : STANDS;
  phone.subscribe((now) => {
    const turned = Math.abs(now.yaw - last.yaw) + Math.abs(now.pitch - last.pitch) > 0.001;
    same = !now.moving ? STANDS : turned ? 0 : same + 1;
    last = now;
  });
  return () => same < STANDS;
}

/**
 * Puts a phone that was just made where another one stands, at once, and lets go of it: every body begins at the front and
 * would swing there from it. By hand a pitch gets heavier the further it tips, `x += by * (1 - |x + by| / MOST)`, so this
 * asks for as much more as that takes away; a large one needs some steps.
 */
export function standAs(phone: Pick<WeightedPhone, "state" | "hold" | "turn" | "letGo">, { yaw, pitch }: { readonly yaw: number; readonly pitch: number }): void {
  const to = Math.max(-REST, Math.min(REST, pitch));
  phone.hold("yaw", "pitch");
  phone.turn("yaw", yaw - phone.state.yaw);
  for (let i = 0; i < 12 && Math.abs(to - phone.state.pitch) > 0.01; i += 1) {
    const sign = Math.sign(to - phone.state.pitch);
    // From here on in the direction it goes: x is where it is, p where it should be, t what the hand has to ask for.
    const [x, p] = [phone.state.pitch * sign, to * sign];
    const left = (MOST + x) ** 2 - 4 * MOST * p;
    phone.turn("pitch", sign * ((left > 0 ? (MOST + x - Math.sqrt(left)) / 2 : (MOST + x) / 2) - x));
  }
  phone.letGo("yaw", 0, yaw);
  phone.letGo("pitch", 0, to);
}

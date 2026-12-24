import type { WeightedPhone } from "../../../stage/parts";

/** Waits until the phone is the light frame. The wish it belongs to may end before: then nothing goes on listening. */
export function untilLight(phone: Pick<WeightedPhone, "state" | "subscribe">, wish: AbortSignal): Promise<void> {
  return new Promise((done) => {
    if (phone.state.weight === "light" || wish.aborted) return done();
    const end = (): void => {
      leave();
      wish.removeEventListener("abort", end);
      done();
    };
    const leave = phone.subscribe(({ weight }) => weight === "light" && end());
    wish.addEventListener("abort", end, { once: true });
  });
}

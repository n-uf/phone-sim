// The one way this site switches a flash: however fast somebody presses, or how long a key is held, it lights up at most three
// times in any second, since faster flashes can bring on a seizure (WCAG 2.3.1). The library leaves that to the page. Pure but
// for the clock, which a test brings itself.

/** So many times it may light up within so long (ms): a second, and a little more, since a picture may come late or early. */
const [MOST, WITHIN] = [3, 1150];
/** How long it takes to light up or go out where less motion is asked for: there nothing is there at once (ms). */
export const SOFTLY = 800;

export interface Clock {
  now(): number;
  later(run: () => void, ms: number): unknown;
  forget(id: never): void;
  picture(run: () => void): unknown;
  dismiss(id: never): void;
}
const CLOCK: Clock = {
  now: () => performance.now(),
  later: (run, ms) => setTimeout(run, ms),
  forget: (id) => clearTimeout(id),
  picture: (run) => requestAnimationFrame(run),
  dismiss: (id) => cancelAnimationFrame(id),
};

export interface Light {
  /** Asks for a brightness from 0 to 1. The last wish counts: one that comes too soon waits, and may be overtaken. */
  set(to: number): void;
  end(): void;
}

/** `shine` gets each brightness; `calm` says whether less motion is asked for. */
export function createLight(shine: (brightness: number) => void, calm: () => boolean, clock: Clock = CLOCK): Light {
  /** When it lit up last. */
  let rises: number[] = [];
  let [is, wish] = [0, 0];
  let waits: unknown = null;
  let glides: unknown = null;

  const go = (): void => {
    if (waits !== null) clock.forget(waits as never);
    waits = null;
    if (wish === is) return;
    const now = clock.now();
    if (wish > is) {
      rises = rises.filter((at) => now - at < WITHIN);
      if (rises.length >= MOST) {
        waits = clock.later(go, rises[0] + WITHIN - now);
        return;
      }
      rises.push(now);
    }
    is = wish;
    glide(is, now);
  };
  let bright = 0;
  /** A flash at a hundredth of its light is bright to the eye already, so a soft way goes by the cube of the time. */
  const glide = (to: number, start: number): void => {
    if (glides !== null) clock.dismiss(glides as never);
    glides = null;
    const [from, goal] = [Math.cbrt(bright), Math.cbrt(to)];
    if (!calm()) return shine((bright = to));
    const step = (): void => {
      const part = Math.min(1, (clock.now() - start) / SOFTLY);
      shine((bright = part === 1 ? to : (from + (goal - from) * part) ** 3));
      glides = part < 1 ? clock.picture(step) : null;
    };
    glides = clock.picture(step);
  };

  return {
    set(to) {
      wish = to;
      go();
    },
    end() {
      if (waits !== null) clock.forget(waits as never);
      if (glides !== null) clock.dismiss(glides as never);
      waits = glides = null;
    },
  };
}

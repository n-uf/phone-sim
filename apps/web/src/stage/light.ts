// The one way this site switches a flash: however fast somebody presses, or how long a key is held, the lights of a page
// together light up at most three times in any second, since faster flashes can bring on a seizure (WCAG 2.3.1). The library
// leaves that to the page. Pure but for the clock, which a test brings itself.

/** So many times they may light up within so long (ms): a second, and a little more, since a picture may come late or early. */
const [MOST, WITHIN] = [3, 1150];
/** How long it takes to light up or go out where less motion is asked for: there nothing is there at once (ms). */
export const SOFTLY = 800;
/** So long a picture may count at most (ms): after a tab was hidden, or on a slow computer, the way goes on from where it was. */
const PICTURE = 50;

/** One time that a light has lit up: when it was bright, or `Infinity` while it is on its way there. */
export interface Rise {
  at: number;
}
/** What the lights of this page have done of late, whichever phone they are on. */
const RISES: Rise[] = [];

export interface Clock {
  now(): number;
  /** Each of these three gives back what calls it off. */
  later(run: () => void, ms: number): () => void;
  picture(run: () => void): () => void;
  /** Runs once the page can be seen: `null` when it can already. */
  seen(run: () => void): (() => void) | null;
}
const CLOCK: Clock = {
  now: () => performance.now(),
  later(run, ms) {
    const id = setTimeout(run, ms);
    return () => clearTimeout(id);
  },
  picture(run) {
    const id = requestAnimationFrame(run);
    return () => cancelAnimationFrame(id);
  },
  seen(run) {
    if (!document.hidden) return null;
    const look = (): void => {
      if (document.hidden) return;
      off();
      run();
    };
    const off = (): void => document.removeEventListener("visibilitychange", look);
    document.addEventListener("visibilitychange", look);
    return off;
  },
};

export interface Light {
  /** Asks for a brightness from 0 to 1. The last wish counts: one that comes too soon waits, and may be overtaken. */
  set(to: number): void;
  /** Its phone has gone: what comes next begins in the dark. */
  end(): void;
}

/** `shine` gets each brightness; `calm` says whether less motion is asked for. */
export function createLight(shine: (brightness: number) => void, calm: () => boolean, clock: Clock = CLOCK, rises: Rise[] = RISES): Light {
  let [is, wish, bright] = [0, 0, 0];
  /** What a wish waits for, and the way it is on. */
  let waits: (() => void) | null = null;
  let glides: (() => void) | null = null;
  /** The rise that this light is on. */
  let rise: Rise | null = null;

  /** It is bright now, or has turned back: from here on it counts. */
  const risen = (): void => {
    if (rise !== null) rise.at = clock.now();
    rise = null;
  };
  const stop = (): void => {
    waits?.();
    glides?.();
    waits = glides = null;
    risen();
  };
  const go = (): void => {
    waits?.();
    waits = null;
    if (wish === is) return;
    if (wish > is) {
      // Nobody sees it in a hidden tab, and all at once when it is seen again.
      waits = clock.seen(go);
      if (waits !== null) return;
      const now = clock.now();
      for (let i = rises.length - 1; i >= 0; i -= 1) if (now - rises[i].at >= WITHIN) rises.splice(i, 1);
      if (rises.length >= MOST) {
        waits = clock.later(go, Math.min(WITHIN, ...rises.map(({ at }) => at + WITHIN - now)));
        return;
      }
    }
    stop();
    if (wish > is) rises.push((rise = { at: Infinity }));
    is = wish;
    if (calm()) return glide(is);
    shine((bright = is));
    risen();
  };
  /** A flash at a hundredth of its light is bright to the eye already, so a soft way goes by the cube of the time. */
  const glide = (to: number): void => {
    const [from, goal] = [Math.cbrt(bright), Math.cbrt(to)];
    let [gone, last] = [0, clock.now()];
    const step = (): void => {
      const now = clock.now();
      gone += Math.min(PICTURE, now - last);
      last = now;
      const part = Math.min(1, gone / SOFTLY);
      shine((bright = part === 1 ? to : (from + (goal - from) * part) ** 3));
      glides = part < 1 ? clock.picture(step) : null;
      if (part === 1) risen();
    };
    glides = clock.picture(step);
  };

  return {
    set(to) {
      wish = to;
      go();
    },
    end() {
      stop();
      is = wish = bright = 0;
    },
  };
}

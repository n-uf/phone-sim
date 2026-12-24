/** How long to wait before the second try, and for an answer to either (ms). */
const [MOMENT, PATIENCE] = [800, 15_000];

/**
 * Loads a part of the script, and once more after a moment if it doesn't come. The second time it is asked for at `address`,
 * with something new behind it: Chromium holds a file that failed for failed as long as the page is open. `whole` says
 * whether what came is the part: a host may answer with something else. No answer at all counts as none after a while.
 */
export async function again<Part>(load: () => Promise<Part>, address: string, whole: (part: Part) => boolean, [moment, patience] = [MOMENT, PATIENCE]): Promise<Part> {
  const get = async (from: () => Promise<Part>): Promise<Part> => {
    let clock: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, fail) => (clock = setTimeout(() => fail(new Error(`${address} doesn't answer`)), patience)));
    const part = await Promise.race([from(), late]).finally(() => clearTimeout(clock));
    if (!whole(part)) throw new TypeError(`${address} is something else`);
    return part;
  };
  try {
    return await get(load);
  } catch {
    await new Promise((next) => setTimeout(next, moment));
    return get(() => import(/* @vite-ignore */ `${address}?again=${Date.now()}`) as Promise<Part>);
  }
}

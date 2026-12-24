/**
 * Loads a part of the script, and once more after a moment if it doesn't come. The second time it is asked for at `address`,
 * with something new behind it: Chromium holds a file that failed for failed as long as the page is open. `whole` says
 * whether what came is the part: a host may answer with something else.
 */
export async function again<Part>(load: () => Promise<Part>, address: string, whole: (part: Part) => boolean, moment = 800): Promise<Part> {
  const get = async (from: () => Promise<Part>): Promise<Part> => {
    const part = await from();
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

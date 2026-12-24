/**
 * Loads a part of the script, and once more after a moment if it doesn't come. Chromium holds a module that failed for failed
 * as long as the page is open, so the second time the file is asked for under another address, if the error names it.
 */
export async function again<Part>(load: () => Promise<Part>, moment = 800): Promise<Part> {
  try {
    return await load();
  } catch (error) {
    await new Promise((next) => setTimeout(next, moment));
    const address = /https?:\/\/\S+\.js\b/.exec(String(error))?.[0];
    return address === undefined ? load() : import(/* @vite-ignore */ `${address}?again=${Date.now()}`);
  }
}

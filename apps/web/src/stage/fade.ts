/**
 * Lets the browser fade from the page as it is to the page after `change`, and waits for the end of it. The change may be made
 * a moment later. A browser that can't or won't fade, in a hidden tab for example, makes it all the same; that it says so in
 * two promises is no fault of the page.
 */
export async function fade(change: () => void): Promise<void> {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || typeof document.startViewTransition !== "function" || document.hidden) return change();
  const { ready, finished } = document.startViewTransition(change);
  await Promise.allSettled([ready, finished]);
}

/**
 * How many of the page's own px one of the window's is. The light frame is drawn smaller than it is, and the mouse goes by the
 * window's px; the 3D body does this sum itself.
 */
export const pagePx = (frame: HTMLElement | null | undefined): number =>
  frame == null || frame.dataset.phoneSimWeight === "3d" ? 1 : frame.offsetWidth / frame.getBoundingClientRect().width;

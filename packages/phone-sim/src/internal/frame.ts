// The client side every renderer shares: the mouse swipe, the overscroll lock and `fit="scale"` on the root element,
// kept in step with the props. Internal: renderers import it by relative path.
import { attachMouseSwipe } from "../dom/attach.js";
import { lockOverscroll } from "../dom/markers.js";
import { liveSwipeOptions } from "./live.js";
import { normalizeAxis, overscrollLock, resolvePhoneView, type PhoneSimOptions } from "./view.js";

export interface FrameController {
  /** Brings the root in step with `options`. Cheap when nothing changed. */
  update(options: PhoneSimOptions): void;
  destroy(): void;
}

export function createFrameController(root: HTMLElement): FrameController {
  let options: PhoneSimOptions = {};
  let detach: (() => void) | null = null;
  let unlock: (() => void) | null = null;
  let locked: string | null = null;
  let observer: ResizeObserver | null = null;
  let scale = 1;
  let size: { readonly width: number; readonly height: number } | null = null;

  // Read at each press, so prop changes apply without re-attaching.
  const live = liveSwipeOptions(() => ({ ...options.thresholds, axis: normalizeAxis(options.axis), exclusions: options.exclusions, sink: options.sink, getScale: () => scale }));

  const applyScale = (): void => {
    if (size === null) return;
    const parent = root.parentElement;
    let next = 1;
    if (parent !== null) {
      const style = root.ownerDocument.defaultView?.getComputedStyle(parent);
      const pad = (value: string | undefined): number => Number.parseFloat(value ?? "") || 0;
      const width = parent.clientWidth - pad(style?.paddingLeft) - pad(style?.paddingRight);
      const height = parent.clientHeight - pad(style?.paddingTop) - pad(style?.paddingBottom);
      next = Math.min(1, width > 0 ? width / size.width : 1, height > 0 ? height / size.height : 1);
    }
    scale = Number.isFinite(next) && next > 0 ? next : 1;
    root.style.setProperty("--phone-sim-scale", String(scale));
  };

  const stopScaling = (): void => {
    observer?.disconnect();
    observer = null;
    size = null;
    if (scale !== 1 || root.style.getPropertyValue("--phone-sim-scale") !== "") root.style.removeProperty("--phone-sim-scale");
    scale = 1;
  };

  /** Set for good by `destroy`. */
  let destroyed = false;
  /** Counts `update` and `destroy` calls, so one resumed after a reentrant call made inside it stops. */
  let generation = 0;

  return {
    update(next: PhoneSimOptions): void {
      if (destroyed) return;
      const mine = ++generation;
      const active = next.active !== false;
      const wantSwipe = active && next.interactive !== false && next.sink != null;
      // A swipe under way keeps the sink it read at its press, so the new options can apply first.
      options = next;
      if (!wantSwipe && detach !== null) {
        // Published before the swipe's teardown cancel runs: the sink may update or destroy this controller inside it,
        // and then that call has the last word.
        const stopSwipe = detach;
        detach = null;
        stopSwipe();
        if (destroyed || generation !== mine) return;
      }
      if (wantSwipe && detach === null) detach = attachMouseSwipe(root, live);

      const lock = active ? overscrollLock(next) : null;
      if (lock !== locked) {
        const stopOverscroll = unlock;
        unlock = null;
        locked = null;
        stopOverscroll?.();
        unlock = lock === null ? null : lockOverscroll(lock, root.ownerDocument);
        locked = lock;
      }

      const geometry = active && next.fit === "scale" ? resolvePhoneView(next).geometry : null;
      if (geometry === null) stopScaling();
      else {
        size = { width: geometry.width, height: geometry.height };
        const Observer = root.ownerDocument.defaultView?.ResizeObserver;
        if (observer === null && Observer !== undefined && root.parentElement !== null) {
          observer = new Observer(applyScale);
          observer.observe(root.parentElement);
        }
        applyScale();
      }
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      generation += 1;
      const stopSwipe = detach;
      const stopOverscroll = unlock;
      detach = null;
      unlock = null;
      locked = null;
      stopScaling();
      stopOverscroll?.();
      // Last: its teardown cancel may call back into this controller, which is already gone.
      stopSwipe?.();
    },
  };
}

// The client side every renderer shares: the mouse swipe, the overscroll lock and `fit="scale"` on the root element,
// kept in step with the props, and the `phone-sim-change` event. Internal: renderers import it by relative path.
import { resolveDevicePreset, resolvePhoneGeometry, safeOf } from "../core/geometry.js";
import { attachMouseSwipe } from "../dom/attach.js";
import { lockOverscroll } from "../dom/markers.js";
import { liveSwipeOptions } from "./live.js";
import { entryOf } from "./registry.js";
import { normalizeAxis, overscrollLock, type PhoneSimChangeDetail, type PhoneSimOptions } from "./view.js";

/** On a root whose frame has been drawn: styles.css moves only those. */
const DRAWN = "data-phone-sim-drawn";
const WEIGHT = "data-phone-sim-weight";
/** `a` and `b` in turn: the cutout, or the time and icons, have another place now (see the end of styles.css). */
const MOVED = "data-phone-sim-moved";
/** A finish has just been taken away. */
const UNDRESSED = "data-phone-sim-undressed";
/** `a` and `b` in turn: the body in its finish has just got other corners. */
const RESHAPED = "data-phone-sim-reshaped";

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
  const entry = entryOf(root);

  // Read at each press, so prop changes apply without re-attaching. An entry that draws the frame another way maps the
  // mouse onto the glass itself.
  const live = liveSwipeOptions(() => ({
    ...options.thresholds,
    axis: normalizeAxis(options.axis),
    exclusions: options.exclusions,
    sink: options.sink,
    getScale: () => scale,
    toLocal: entry.link?.toLocal,
  }));

  const fitScale = (): number => {
    if (size === null) return 1;
    const parent = root.parentElement;
    let next = 1;
    if (parent !== null) {
      const style = root.ownerDocument.defaultView?.getComputedStyle(parent);
      const pad = (value: string | undefined): number => Number.parseFloat(value ?? "") || 0;
      const width = parent.clientWidth - pad(style?.paddingLeft) - pad(style?.paddingRight);
      const height = parent.clientHeight - pad(style?.paddingTop) - pad(style?.paddingBottom);
      next = Math.min(1, width > 0 ? width / size.width : 1, height > 0 ? height / size.height : 1);
    }
    return Number.isFinite(next) && next > 0 ? next : 1;
  };

  const applyScale = (): void => {
    scale = fitScale();
    root.style.setProperty("--phone-sim-scale", String(scale));
  };

  /**
   * Marks a drawn frame, which turns its transitions on. The style is settled first, so the frame itself appears at once
   * and only what changes later moves.
   */
  const markDrawn = (active: boolean): void => {
    if (root.hasAttribute(DRAWN) === active) return;
    if (!active) {
      for (const mark of [DRAWN, MOVED, UNDRESSED, RESHAPED]) root.removeAttribute(mark);
    } else {
      void root.ownerDocument.defaultView?.getComputedStyle(root).opacity;
      root.setAttribute(DRAWN, "");
    }
  };

  /** Where the cutout was, and where the time and the icons were, as styles.css places them; "" for what is not drawn. */
  let places: readonly string[] = [];
  /** The body's corners; "" without a finish. */
  let corners = "";
  /** The other letter starts the animation again. */
  const mark = (name: string): void => root.setAttribute(name, root.getAttribute(name) === "a" ? "b" : "a");

  /** Marks a part that is there before and after, but not in the same place. What only comes or goes fades by itself. */
  const markMoved = (): void => {
    const read = (part: string, names: string): string => names.split(" ").map((name) => root.style.getPropertyValue(`--phone-sim-${part}-${name}`)).join("");
    const before = places;
    places = [read("cutout", "left top width height"), read("status", "height track start end time")];
    if (root.hasAttribute(DRAWN) && places.some((place, i) => place && before[i] && place !== before[i])) mark(MOVED);
  };

  /** The container changed size: the frame follows it at once, without the transition a new geometry gets. */
  const followContainer = (): void => {
    if (size === null || fitScale() === scale) return;
    markDrawn(false);
    applyScale();
    markDrawn(true);
  };

  const stopScaling = (): void => {
    observer?.disconnect();
    observer = null;
    size = null;
    root.style.removeProperty("--phone-sim-scale");
    scale = 1;
  };

  /** What the last `phone-sim-change`, or the first drawing, told. */
  let told: string | null = null;

  /** Brings the root and the registry in step, and tells the page when the phone it sees is another one. */
  const announce = (): void => {
    const { link } = entry;
    const active = options.active !== false;
    const drawn = resolvePhoneGeometry(options.preset ?? "iphone", options);
    markMoved();
    entry.state = { options, preset: resolveDevicePreset(options.preset), geometry: active ? drawn : null };
    const weight = link?.weight ?? "light";
    if (active && root.getAttribute(WEIGHT) !== weight) root.setAttribute(WEIGHT, weight);
    const { orientation, width, height } = drawn;
    const detail: PhoneSimChangeDetail = { preset: drawn.presetId, orientation, fold: drawn.fold ?? 180, pose: link?.pose ?? null, weight, width, height, safe: safeOf(drawn) };
    const now = JSON.stringify([active, detail, options.preset, drawn.band?.finish, drawn.viewportFit]);
    const before = told;
    told = now;
    // Until the next change: only one that takes the finish away, or gives its body other corners, waits for the metal to go dark.
    if (before !== now) {
      const was = root.hasAttribute(DRAWN) ? corners : "";
      corners = root.style.getPropertyValue("--phone-sim-curve");
      root.toggleAttribute(UNDRESSED, was !== "" && corners === "");
      if (was !== "" && corners !== "" && was !== corners) mark(RESHAPED);
      else root.removeAttribute(RESHAPED);
    }
    const view = root.ownerDocument.defaultView as (Window & typeof globalThis) | null;
    if (before !== null && before !== now && view !== null) root.dispatchEvent(new view.CustomEvent("phone-sim-change", { bubbles: true, detail }));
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

      const geometry = active && next.fit === "scale" ? resolvePhoneGeometry(next.preset ?? "iphone", next) : null;
      if (geometry === null) stopScaling();
      else {
        size = { width: geometry.width, height: geometry.height };
        const Observer = root.ownerDocument.defaultView?.ResizeObserver;
        if (observer === null && Observer !== undefined && root.parentElement !== null) {
          observer = new Observer(followContainer);
          observer.observe(root.parentElement);
        }
        applyScale();
      }
      markDrawn(active);
      entry.announce = announce;
      // Last: a listener may update or destroy this controller.
      announce();
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      generation += 1;
      if (entry.announce === announce) entry.announce = entry.state = null;
      const stopSwipe = detach;
      const stopOverscroll = unlock;
      detach = null;
      unlock = null;
      locked = null;
      stopScaling();
      markDrawn(false);
      stopOverscroll?.();
      // Last: its teardown cancel may call back into this controller, which is already gone.
      stopSwipe?.();
    },
  };
}

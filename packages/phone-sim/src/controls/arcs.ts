// Two fine arcs beside the phone, each a slider with a bead: how far it is tipped, and how far a foldable is open. The arc
// is part of a wide circle, so the bead is placed by one turn about that circle's middle; controls.css has its measures.
import { detents } from "./detent.js";
import { clamp, html, live, nextStep, say, wayOf, type Control, type ControlledPhone, type ControlledPhoneState } from "./dom.js";
import { drag } from "./drag.js";
import { flash, tick, type ClickOptions } from "./tick.js";

/** The drawing's measures: its height, the circle's radius, and the angle from the middle to either end. */
const TALL = 260;
const RADIUS = 330;
const HALF = Math.asin(116 / RADIUS);
/**
 * The arc, and outside it the marks: dashes of wider lines on the same circle, 18 steps and the two halves, each path a
 * mark longer than its steps. The last line lights a mark up: it is turned there.
 */
const DRAWING = `<svg viewBox="0 0 64 260"><path d="M9 246A330 330 0 0 0 9 14"/><path data-phone-sim-part="ticks" d="M15.3 248.9A337 337 0 0 0 15.3 11.1" stroke-width="4" pathLength="18.08" stroke-dasharray=".08 .92"/><path data-phone-sim-part="notches" d="M17.6 249.9A339.5 339.5 0 0 0 17.6 10.1" stroke-width="9" pathLength="2.01" stroke-dasharray=".01 .99"/><path data-phone-sim-part="flash" d="M32 130h17"/></svg>`;

export interface TiltArcOptions extends ClickOptions {
  /** The word under the arc, and its name. */
  readonly label: string;
  /** Can't be used now, as while the phone is fixed: dimmed in its place. */
  readonly disabled?: boolean;
  /** Another phone, or `null` for none. */
  readonly phone?: ControlledPhone | null;
}
export interface FoldArcOptions extends TiltArcOptions {
  /**
   * The fold, while it is changed and, with `done`, once it is let go. A `<phone-sim>` is folded by the arc itself; the
   * frame of a framework has its fold from the page, which sets it here.
   */
  readonly onFold?: (fold: number, done: boolean) => void;
}

interface Rules {
  /** Where the bead is. */
  value(): number;
  usable(): boolean;
  hold(): void;
  /** Follows the hand. */
  follow(value: number): void;
  /** Goes there and stays, at the `speed` it was let go with. */
  to(value: number, speed: number): void;
}

/** `stops` are the arc's low end, its middle and its high end: the long marks, and where a click goes. */
function arc<Options extends TiltArcOptions>(host: HTMLElement, kind: string, options: Options, stops: readonly [number, number, number], rulesOf: (now: () => Options) => Rules) {
  const [lo, middle, hi] = stops;
  const half = hi - middle;
  const slider = html(`<div data-phone-sim-part="arc" role="slider" tabindex="0" aria-orientation="vertical" aria-valuemin="${lo}" aria-valuemax="${hi}">${DRAWING}<i data-phone-sim-part="bead"><b><span></span></b></i></div>`);
  const name = html(`<span data-phone-sim-part="name" aria-hidden="true"></span>`);
  const bead = slider.lastChild as HTMLElement;
  const turn = bead.firstChild as HTMLElement;

  /** The long marks hold the bead for about 6 px of the hand. */
  const places = detents(half, half * 0.06, (place) => {
    const light = slider.querySelector("[data-phone-sim-part=flash]") as Element;
    light.setAttribute("transform", `rotate(${turnOf(place)} -300 130)`);
    flash(light, [{ opacity: 1 }, { opacity: 0 }]);
    flash(bead, [{ outline: "2px solid currentColor", outlineOffset: "0px" }, { outline: "2px solid transparent", outlineOffset: "0.5em" }], true);
    tick(now(), place, place === middle);
  });
  /** How far the arc's circle is turned to have `v` in its middle, in degrees. */
  const turnOf = (v: number): number => (((middle - v) / half) * HALF * 180) / Math.PI;

  /** How far the hand has gone and what that shows, while it holds the bead; and how far from its middle it took it. */
  let travel = 0;
  let held: number | null = null;
  let off = 0;
  const usable = (): boolean => !now().disabled && rules.usable();
  const value = (): number => clamp(held ?? rules.value(), lo, hi);
  const draw = (state?: ControlledPhoneState): void => {
    places.see(value(), state?.moving === false);
    const { label } = now();
    const n = Math.round(value());
    const degrees = turnOf(value());
    say(slider, { label, disabled: !usable(), valuenow: n, valuetext: `${n}°` }, name, label);
    (turn.firstChild as Element).textContent = `${n}°`;
    bead.style.rotate = `${degrees}deg`;
    turn.style.rotate = `${-degrees}deg`;
  };
  /** The value under a point of the window. */
  const under = (y: number): number => {
    const { top, height } = slider.getBoundingClientRect();
    return middle - (Math.asin(clamp((((y - top) / height - 0.5) * TALL) / RADIUS, -1, 1)) / HALF) * half;
  };
  const go = (v: number, speed = 0): void => {
    const to = Math.round(clamp(v, lo, hi));
    held = null;
    places.moves(to);
    rules.to(to, speed);
    draw();
  };
  const { on, now, control } = live(host, kind, [slider, name], options, draw, () => drop());
  const rules = rulesOf(now);
  const drop = drag(on, slider, "clientY", (from) => {
    if (!usable()) return false;
    held = value();
    travel = places.travel(held);
    off = travel - under(from);
    places.moves("hand");
    rules.hold();
    return true;
  }, (_, y) => {
    const was = travel;
    travel = clamp(under(y) + off, lo, hi);
    held = places.shown(travel);
    rules.follow(held);
    draw();
    return travel - was;
  }, (speed) => {
    // It runs on a little, and the last bit to a long mark by itself.
    const end = clamp(value() + speed * 0.12, lo, hi);
    go(stops.find((stop) => Math.abs(end - stop) < half / 12) ?? end, speed);
  });
  /** By a click or a key. */
  const send = (v: number): void => {
    rules.hold();
    go(v);
  };
  on(slider, "click", ({ clientY }) => {
    const at = under(clientY);
    const far = (v: number): number => Math.abs(v - at);
    const stop = stops.reduce((a, b) => (far(b) < far(a) ? b : a));
    // Nearer to the bead than to a mark, it was the bead that was pressed.
    if (usable() && far(value()) > far(stop)) send(stop);
  });
  on(slider, "keydown", (event) => {
    const way = wayOf(event);
    // The marks are steps too, so a key never leaps over one.
    const v = way ? nextStep(places.goal() ?? rules.value(), half / 9, way) : { Home: lo, End: hi }[event.key];
    if (v === undefined || !usable()) return;
    event.preventDefault();
    send(v);
  });
  // What it wasn't told of (a phone that went over to the light frame) shows before it is used.
  on(slider, "pointerenter", () => draw());
  on(slider, "focus", () => draw());
  control.set({});
  return { control, on, draw };
}

/**
 * How far the phone is tipped, as a fine arc with a bead: drag it, click one of its three long marks, or use the arrow
 * keys, Home and End. Without a phone, and while that one has no 3D body, it waits, dimmed.
 */
export function tiltArc(host: HTMLElement, phone: ControlledPhone | null, options: TiltArcOptions): Control<TiltArcOptions> {
  return arc<TiltArcOptions>(host, "tilt", { phone, ...options }, [-45, 0, 45], (now) => {
    const value = (): number => now().phone?.state.pitch ?? 0;
    return {
      value,
      usable: () => now().phone?.state.weight === "3d",
      hold: () => now().phone?.hold("pitch"),
      // A spring takes it there; of the hand's own speed it needs less than half.
      to: (v, speed) => now().phone?.letGo("pitch", speed * 0.4, v),
      follow(v) {
        // The phone gets heavier the further it tips, by a rule of its own: asked for the rest again, it is under the hand.
        for (let i = 0; i < 8; i += 1) now().phone?.turn("pitch", v - value());
      },
    };
  }).control;
}

/**
 * How far a foldable is open, as a fine arc with a bead. It folds the `<phone-sim>` it is given, in either weight, and
 * tells `onFold`. For a phone that doesn't fold it waits, dimmed.
 */
export function foldArc(host: HTMLElement, frame: HTMLElement, phone: ControlledPhone | null | undefined, options: FoldArcOptions): Control<FoldArcOptions> {
  const value = (): number => parseFloat(frame.style.getPropertyValue("--phone-sim-fold") || "180");
  const { control, on, draw } = arc<FoldArcOptions>(host, "fold", { phone, ...options }, [0, 90, 180], (now) => {
    const put = (v: number, done: boolean): void => {
      if ("fold" in frame) frame.fold = v;
      now().onFold?.(v, done);
    };
    return {
      value,
      usable: () => frame.hasAttribute("data-phone-sim-hinge"),
      hold: () => now().phone?.set({ exploded: false }),
      follow: (v) => put(Math.round(v * 10) / 10, false),
      to: (v) => put(Math.round(v), true),
    };
  });
  on(frame, "phone-sim-change", () => draw());
  return control;
}

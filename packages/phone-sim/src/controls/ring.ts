// Words and a grip on the ring of light round the 3D phone's foot. The body draws the ring; this lies over its near side,
// in a node of its own beside the frame, and looks up on the ring what the pointer is over.
import { detents } from "./detent.js";
import { clamp, cos, html, live, nextStep, puller, say, wayOf, type Control, type ControlledPhone, type ControlledPhoneState } from "./dom.js";
import { drag } from "./drag.js";
import { flash, tick, type ClickOptions } from "./tick.js";

/** What the phone shows of itself, written on the ring where it turns to the viewer. */
export interface RingWords {
  readonly front: string;
  readonly side: string;
  readonly back: string;
}
/** `onSnap` gets how far the phone is turned, in degrees: 0 the front, 180 the back, -90 and 90 the sides. */
export interface RingGripOptions extends ClickOptions {
  /** Names the grip. */
  readonly label: string;
  readonly words: RingWords;
  /** Can't be used now: dimmed in its place. */
  readonly disabled?: boolean;
  /** Another phone, or `null` for none. */
  readonly phone?: ControlledPhone | null;
}

/** What the quarters of the ring say, from the front on. */
const QUARTERS = ["front", "side", "back", "side"] as const;
const STEP = 15;
/** The node's own width, by which it knows how far the page around it is scaled. controls.css has it too. */
const RULER = 100;
const wrap = (degrees: number): number => ((((degrees + 180) % 360) + 360) % 360) - 180;

/**
 * Puts the words and a grip on the ring of `./3d`: drag it and let it fly, click a word, or use the arrow keys, Home (the
 * front) and End (the back). Without a ring (no phone, one that is fixed, the light frame) it waits, dimmed.
 */
export function ringGrip(frame: HTMLElement, phone: ControlledPhone | null, options: RingGripOptions): Control<RingGripOptions> {
  const node = html(`<div><div data-phone-sim-part="near" role="slider" tabindex="0" aria-valuemin="-180" aria-valuemax="180"></div><i data-phone-sim-part="nub" aria-hidden="true"><svg viewBox="0 0 44 14"><path d="M7 2 2 7l5 5M37 2l5 5-5 5M14 7h16"/></svg></i>${`<button type="button" tabindex="-1"></button>`.repeat(4)}</div>`);
  const [near, nub, ...buttons] = node.children as unknown as HTMLElement[];
  // The Tab key goes down the page: the phone, then its ring. `./3d` puts what it has right after the frame, so before a
  // ring that is there already; one that comes later steps past it. So nobody moves, which would take the focus away.
  let last: Element = frame;
  while (last.nextElementSibling?.hasAttribute("data-phone-sim-3d")) last = last.nextElementSibling;
  last.after(node);

  /** The ring, while it can be used. */
  const ring = (): ControlledPhone["state"]["ring"] | undefined => {
    const { disabled, phone: of } = now();
    return disabled || of?.state.weight !== "3d" ? null : of.state.ring;
  };
  const { at: yaw, to: pull, drawn } = puller(() => now().phone?.state.yaw ?? 0, (by) => now().phone?.turn("yaw", by));
  /** Front, side and back hold the ring for a moment. The words are written there. */
  const places = detents(90, 3, (place) => {
    const word = buttons[(((-place / 90) % 4) + 4) % 4];
    flash(word, [{ textShadow: "0 0 0.3em currentColor, 0 0 1.4em currentColor" }, {}]);
    flash(nub, [{ backgroundColor: "var(--_line)", boxShadow: "0 0 2em 0.3em var(--_line)" }, {}]);
    flash(nub.firstChild as Element, [{ scale: "1" }, { scale: "1.22 1", offset: 0.3 }, { scale: "1" }], true);
    const turned = wrap(place);
    tick(now(), turned === -180 ? 180 : turned, turned === 0);
  });
  /** We turn the phone ourselves: the frame's word of it is no page's. */
  let ours = false;
  const face = (to: number): void => {
    places.moves(to + 360 * Math.round((yaw() - to) / 360)); // the phone goes the short way round
    ours = true;
    now().phone?.set({ pose: { yaw: to, pitch: to && 6 } });
    ours = false;
  };

  /** Half the near side's width, and its top and its foot under the frame's box: the last ring's, or about any ring's. */
  let [half, top, low] = [240, 130, 188];
  const draw = (state?: ControlledPhoneState): void => {
    const { label, words: says, phone: of } = now();
    const shown = of?.state.ring;
    if (state) drawn();
    const turned = yaw();
    places.see(turned, state?.moving === false);
    const { offsetWidth: width, offsetHeight: height } = frame;
    if (shown) [half, top, low] = [shown(80, 0.5).x - shown(0, 1).x, shown(66, 0).y - height, shown(0, 1).y - height].map(Math.round);
    // The words keep the size of the page's own, however far the phone is scaled.
    node.style.cssText = `left:${frame.offsetLeft + width / 2}px;top:${frame.offsetTop + height}px;font-size:${RULER / (node.getBoundingClientRect().width || RULER)}em`;
    near.style.cssText = `left:${-half}px;top:calc(${top}px - 1em);width:${2 * half}px;height:calc(${low - top}px + 3.5em)`;
    nub.style.top = `calc(${low}px + 1.4em)`;
    /** How far a short piece of the band goes to the right and down. */
    const piece = (degrees: number): readonly number[] => {
      const [a, b] = [-2, 2].map((by) => (shown as NonNullable<typeof shown>)(degrees + by, 0.46));
      return [b.x - a.x, b.y - a.y];
    };
    const disabled = !ring();
    const valuenow = Math.round(wrap(turned));
    let valuetext = `${valuenow}°`;
    buttons.forEach((word, i) => {
      const degrees = wrap(turned + i * 90);
      const name = says[QUARTERS[i]];
      const c = cos(degrees);
      const p = c > 0.12 && shown?.(degrees, 0.46);
      const straight = Math.abs(degrees) < 8;
      // It lies on the band: as short and as slanted as the piece of it under the word, whose uprights stay upright.
      word.style.cssText = p ? `left:${p.x - width / 2}px;top:${p.y - height}px;opacity:${clamp(c * 1.6 - 0.25, 0, 1) * p.light};transform:matrix(${piece(degrees).map((v) => v / piece(0)[0])},0,1,0,0)` : "visibility:hidden";
      word.toggleAttribute("data-phone-sim-near", straight);
      say(word, { disabled }, word, name);
      if (straight) valuetext = name;
    });
    say(near, { label, disabled, valuenow, valuetext });
  };
  /** The angle on the near side under a point of the window. */
  const under = (x: number): number => {
    const { left, width } = node.getBoundingClientRect();
    const to = frame.offsetWidth / 2 + ((x - left) * RULER) / width;
    let at = 0;
    for (let by = 39; by > 0.001; by /= 2) at += (ring()?.(at, 0.5).x ?? 0) < to ? by : -by;
    return at;
  };

  const { on, now, control } = live<RingGripOptions>(node, "ring", [], { phone, ...options }, draw, () => {
    drop();
    node.remove();
  });
  /** How far the hand has turned it; the phone shows what the places make of that. */
  let travel = 0;
  const drop = drag(on, node, "clientX", () => {
    if (!ring()) return false;
    travel = places.travel(yaw());
    places.moves("hand");
    now().phone?.hold("yaw");
    return true;
  }, (from, to) => {
    if (!ring()) return 0;
    const by = under(to) - under(from);
    travel += by;
    pull(places.shown(travel));
    return by;
  }, (speed) => {
    places.moves("free");
    now().phone?.letGo("yaw", speed);
  });
  on(node, "click", ({ target }) => {
    const i = buttons.indexOf(target as HTMLElement);
    if (i < 0 || !ring()) return;
    face(-90 * i);
    near.focus({ preventScroll: true }); // the word turns away with the ring, and would take the focus with it
  });
  on(near, "keydown", (event) => {
    const way = wayOf(event);
    const end = { Home: 0, End: 180 }[event.key];
    if (!ring() || (!way && end === undefined)) return;
    event.preventDefault();
    if (end !== undefined) {
      face(end);
      return;
    }
    // The quarters are steps too, so a key never leaps over one.
    const to = nextStep(places.goal() ?? yaw(), STEP, way);
    places.moves(to);
    now().phone?.letGo("yaw", 0, to);
  });
  on(frame, "phone-sim-change", () => {
    // Somebody else may be turning it now.
    if (!ours && places.by() !== "hand") places.moves(null);
    draw();
  });
  on(near, "pointerenter", () => draw());
  on(near, "focus", () => draw());
  control.set({});
  return control;
}

// `attachPhone3D`: a body drawn around the live page of a light frame. The page is a flat element under a transparent
// canvas; the canvas draws the body, leaves the display open and adds only the glass's reflection. One matrix and one
// perspective place both. The frame says which phone it is and how it is held; this module only looks at it.
import { frameStateOf, linkFrame } from "../internal/registry.js";
import { biasOf, hinge } from "./hinge.js";
import { chromeOf, copyOf, ended, holdLayout, letLayout, make, movesOf, OURS, wallpaperOf } from "./layers.js";
import { drawMark, type PhoneMark } from "./mark.js";
import { add, apply, mul, rotate, type Mat3 } from "./matrix.js";
import { BLOOM, buildMesh } from "./mesh.js";
import { mix, modelOf, torchOf, type Display, type PhoneModel } from "./models.js";
import { paintOf, type Rgb } from "./paint.js";
import { faces, placePlane, project, toMatrix3d, unproject, type Face, type Plane, type Region } from "./plane.js";
import { merged, sound } from "./numbers.js";
import { anglesOf, type PhoneAngles, type PhonePose } from "./poses.js";
import { joinRenderer, type Uniforms } from "./renderer.js";
import { ringOf, type Ring } from "./ring.js";
import { advance, jump, shine, spring, type Spring } from "./springs.js";
import { partAt, torchSeen, type Drawn } from "./tap.js";
import { attachTurning, createHand, type Hand, type PhoneTapPart } from "./turning.js";

export interface Phone3DOptions {
  /**
   * The body, or the light frame around the same page. Default `"3d"`. On the way to `"light"` the phone turns to face the
   * viewer, where both look alike, and the body fades; on the way back it fades in and turns to its pose. This is the wish:
   * {@link Phone3DState.weight} says which one is there.
   */
  readonly weight?: "light" | "3d";
  /** How one looks at the phone. Default `"angle"`. */
  readonly pose?: PhonePose | PhoneAngles;
  /** Takes the page, the frame's chrome and the glass apart. Default `false`. */
  readonly exploded?: boolean;
  /** Text or a picture for the back; a picture's opacity is what is drawn. */
  readonly mark?: PhoneMark | null;
  /**
   * Turn it by dragging the body, and with the arrow keys while the body has the focus. Default `true`. With `false` and
   * the pose `"front"` the phone is fixed: {@link Phone3D.turn} doesn't turn it either.
   */
  readonly turnable?: boolean;
  /**
   * An element for the other half of a foldable, shown while it is folded with its inner display in use. One that is on
   * the page already stays where it is in the DOM; otherwise it is put beside the frame. A time that lies on it has the
   * colour of its text; what it keeps clear of there is in its `--phone-sim-safe-top` and `-right`.
   */
  readonly second?: HTMLElement | null;
  /**
   * A thin ring of light round the phone's foot, that turns with it and passes behind it. Its colour is
   * `--phone-sim-ring` on the frame; `--phone-sim-ring-cover: 1` makes it ink, for a light page. It goes while the phone is
   * fixed. Default `false`.
   */
  readonly ring?: boolean;
  /**
   * Lights the flash next to the cameras, as bright as a number from 0 to 1 says; `true` is 1. Default `false`. A phone
   * without a flash stays dark. A tap on it doesn't turn it on by itself: that is up to the page, which hears
   * `phone-sim-tap` and `phone-sim-hover`. Never more than three flashes in a second, of all phones of a page together.
   */
  readonly torch?: boolean | number;
  /** Called with the state after every picture that was drawn, when there is no body any more to draw, and when `turnable` changes. */
  readonly onFrame?: (state: Phone3DState) => void;
}

/** What `phone-sim-tap` says, which the frame's root fires and which bubbles. */
export interface PhoneTapDetail {
  /**
   * What of the body was pressed and let go without a drag, turnable or not. Also `"torch"` for Enter, while the body has
   * the focus and its back faces the viewer. A tap on the glass is the page's own click.
   */
  readonly part: PhoneTapPart;
}

/**
 * What `phone-sim-hover` says, which the frame's root fires and which bubbles: once for every change of what is under a
 * mouse without a pressed button.
 */
export interface PhoneHoverDetail {
  /** `null` beside the body and on its glass, when a drag begins, and when the phone has turned away under the pointer. */
  readonly part: PhoneTapPart | null;
}

/**
 * What `phone-sim-shape` says, which the frame's root fires and which bubbles: once for every change of the box, the insets
 * or the weight, when it is in the layout.
 */
export interface PhoneShapeDetail {
  /** The frame's box in its own px: a body's with a finish, and before `fit="scale"`. */
  readonly width: number;
  readonly height: number;
  /** What the page is told as `--phone-sim-safe-*`. */
  readonly safe: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };
}

declare global {
  interface HTMLElementEventMap {
    "phone-sim-tap": CustomEvent<PhoneTapDetail>;
    "phone-sim-hover": CustomEvent<PhoneHoverDetail>;
    "phone-sim-shape": CustomEvent<PhoneShapeDetail>;
  }
}

export type PhonePaneId = "main" | "second";

export interface Phone3DState {
  /** What is drawn now: `"light"` also without WebGL2 and while its context is lost. */
  readonly weight: "light" | "3d";
  /** `"lost"`: the browser took the context; the phone comes back by itself. */
  readonly webgl: "ready" | "lost" | "none";
  readonly moving: boolean;
  /** Whether a hand may turn it: the option, for a control beside the phone. */
  readonly turnable: boolean;
  /** Degrees now; `yaw` counts full turns. */
  readonly yaw: number;
  readonly pitch: number;
  /** How far a foldable is open now, on its way to the frame's `fold`; in the light frame, which has no other, 0 or 180. */
  readonly fold: number;
  /** How bright the torch is now, 0 to 1: for a page that lights its room with it. */
  readonly torch: number;
  /**
   * Where a point of the ring's near side appears: `degrees` to the right of its middle, `y` from 0 at its top to 1 at its
   * foot. In the frame's px from the top left corner of its box, as an element beside the frame is placed. `null` while
   * there is no ring; `light` says how much of it is there, for what a page fades with it.
   */
  readonly ring: ((degrees: number, y: number) => { readonly x: number; readonly y: number; readonly light: number }) | null;
}

export interface Phone3D extends Hand {
  /** Changes what it is given and leaves the rest. Giving a pose, also the same one again, turns the phone to it. */
  set(options: Phone3DOptions): void;
  /** The point of a pane, in its CSS px from its top left corner, under a point of the window; `null` off the glass. */
  toLocal(clientX: number, clientY: number): { readonly x: number; readonly y: number; readonly pane: PhonePaneId } | null;
  /** Where a pane's point appears in the window; `null` for a pane that is not shown. */
  toScreen(x: number, y: number, pane?: PhonePaneId): { readonly x: number; readonly y: number } | null;
  readonly state: Phone3DState;
  /**
   * Calls `listener` whenever `onFrame` is called, with the same state, for as many listeners as there are; not at once.
   * What it returns ends that, and so does `destroy()`.
   */
  subscribe(listener: (state: Phone3DState) => void): () => void;
  /** Gives the light frame back as it was. May be called twice. */
  destroy(): void;
}

/** The viewer's distance in the body's units: the same picture at every size. */
const DISTANCE = 2905;
const MAX_RATIO = 2;
/** The picture grows and shrinks in these steps, and a hand can take hold of the body this far around it (px). */
const STEP = 48;
const AROUND = 24;
/** Where the shadow falls, in the body's units, how far it is blurred (px), and its picture's scale. */
const SHADOW = [34, 70] as const;
const BLUR = 90;
const COARSE = 1 / 12;
/** The distance between two layers taken apart, in the body's units. */
const GAP = 88;
/** A page across both halves goes over to the left one between these folds. */
const FLAT = 180;
const BENT = 166;
const SHOWN = "data-phone-sim-shown";
const GROUND = "data-phone-sim-ground";
const ACROSS = "data-phone-sim-across";
/** The frame stands between our two points, whatever a framework puts beside it. */
const BETWEEN = "data-phone-sim-between";
/** How long the body fades over the light frame, ms. */
const FADE = 220;
/** A display that lets less than this through is dark, and one that hides more than the rest hides everything. */
const DARK = 0.03;

/** How many phones need a scroller to stay marked. */
const grounds = new WeakMap<Element, number>();
const markGround = (el: Element, by: 1 | -1): void => {
  const phones = (grounds.get(el) ?? 0) + by;
  grounds.set(el, phones);
  el.toggleAttribute(GROUND, phones > 0);
};

const clamp01 =(v: number): number => Math.min(1, Math.max(0, v));
const still = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Half of a glass in whole px, as the light frame has it. */
const halved = (px: number): number => Math.floor(px / 2 + 0.01);
/** The second pane, whose px are those of the half it lies on, turned by `quarter`. */
const paneOf = (quarter: number, { w, h, q }: Display): Region => {
  const [across, along] = [halved((2 * w) / q), h / q];
  return { x: 0, y: 0, w: quarter === 0 ? across : along, h: quarter === 0 ? along : across };
};
/** The half of the glass that `half` leaves. */
const otherHalf = (half: Region, glass: Region): Region => ({ ...half, x: 2 * glass.x + glass.w - half.x - half.w, y: 2 * glass.y + glass.h - half.y - half.h });
/** Writes `--phone-sim-3d-*` properties, numbers in px; the stylesheet says what they do. */
const put = (el: HTMLElement, values: Readonly<Record<string, string | number>>): void => {
  for (const [name, value] of Object.entries(values)) el.style.setProperty(`--phone-sim-3d-${name}`, typeof value === "number" ? `${value}px` : value);
};
const clean = (el: HTMLElement): void => {
  for (const name of [...el.style]) if (/^--phone-sim-(3d|bleed)/.test(name)) el.style.removeProperty(name);
};

/**
 * Draws a 3D body around the light frame whose root is `frame`. Without WebGL2 the frame stays as it is. What the frame is
 * told (preset, orientation, fold, finish) is followed; when that gives the page a new shape, the body turns at once and
 * the page changes once its content has faded into its own wallpaper, or once it is out of sight. So the frame's box has
 * its new size a moment after it was asked for: watch it with a `ResizeObserver`.
 *
 * The frame may stand in anything that moves, scales or scrolls it, but not in something that is rotated. A scroller
 * around it that isn't positioned is marked `data-phone-sim-ground`, which makes it `position: relative`.
 */
export function attachPhone3D(frame: HTMLElement, options: Phone3DOptions = {}): Phone3D {
  let given: Phone3DOptions = merged<Phone3DOptions>({ pose: "angle" }, options);
  let weight: Phone3DState["weight"] = "light";
  let gone = false;
  /** The body fades in over the light frame, which still has the page. */
  let entering = false;
  /** Nothing is left to do on the way to the light frame. */
  let faced = given.weight === "light";
  /** Counts the changes of weight, so that one whose fade is waited for knows when it is no longer wanted. */
  let changes = 0;
  /** Both look alike only while the phone faces the viewer, flat or shut: there one becomes the other. */
  const facing = (): boolean => given.weight === "light" || entering;
  /** Its signal takes every listener that isn't on an element of ours away with `destroy()`. */
  const life = new AbortController();
  let moving = false;

  /* ---------- what the frame says ---------- */
  const ink = document.createElement("canvas").getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  const said = (name: string): string => frame.getAttribute(`data-phone-sim${name}`) ?? "";
  const read = () => {
    const css = getComputedStyle(frame);
    const px = (name: string, other: number): number => {
      return sound(Number.parseFloat(css.getPropertyValue(name)), other);
    };
    /** A colour in whatever words, as sRGB, over `other`: that is what stays of one that is not set or clear. */
    const colour = (name: string, other: string): Rgb => {
      for (const words of [other, css.getPropertyValue(name)]) {
        ink.fillStyle = words;
        ink.fillRect(0, 0, 1, 1);
      }
      const [r, g, b] = ink.getImageData(0, 0, 1, 1).data;
      return [r, g, b];
    };
    const orientation = said("-orientation");
    const preset = said("-preset");
    /** A quarter turn of the phone: -1 with its top at the left, 1 at the right. */
    const quarter = !orientation.startsWith("landscape") ? 0 : orientation.endsWith("secondary") ? 1 : -1;
    const fold = px("--phone-sim-fold", FLAT);
    /** What the page lies on: 0 the cover, 1 the left half of the inner display, 2 all of it. */
    const part = fold >= FLAT ? 2 : fold < 90 ? 0 : 1; // only a foldable's frame names a fold
    const { clientLeft: x, clientTop: y, clientWidth: w, clientHeight: h, offsetWidth: width, offsetHeight: height } = frame;
    /** What the frame's renderer wrote last; the computed value may still be the one before. */
    const told = (name: string, other: number): number => Number.parseFloat(frame.style.getPropertyValue(name)) || px(name, other);
    const edge = told("--phone-sim-bezel", x);
    const own = frameStateOf(frame)?.preset;
    return {
      preset, quarter, fold, part, edge,
      /** The preset itself, where the light frame knows it: one of the page's own says what its body is like. */
      own,
      /** `side` or `top` while it has its time at the side. */
      rail: said("-rail"),
      /** What decides the page's shape. A preset of the page's own may keep its name and be another in what the page has of it. */
      shape: [
        preset, quarter, part, ...["-viewport-fit", "-status", "-home"].map(said),
        JSON.stringify(own && [own.width, own.height, own.cornerRadius, own.bezelWidth, own.insetPadding, own.statusBarHeight, own.rail, own.cutout, own.homeIndicator, own.landscape, own.body?.cover]),
      ].join(),
      colours: [colour("--phone-sim-metal", "#3a3a3d"), colour("--phone-sim-back", "#222224"), colour("--phone-sim-ring", "#fff"), clamp01(px("--phone-sim-ring-cover", 0.3))] as const,
      scale: px("--phone-sim-scale", 1),
      /** The frame's box and the glass in it, without the border, as they are laid out now. */
      width, height, glass: { x, y, w, h } as Region,
      safe: { top: px("--phone-sim-safe-top", 0), right: px("--phone-sim-safe-right", 0), bottom: px("--phone-sim-safe-bottom", 0), left: px("--phone-sim-safe-left", 0) },
      /** The glass the frame asks for, whose layout may still be held back. */
      asked: [told("--phone-sim-width", width) - 2 * edge, told("--phone-sim-height", height) - 2 * edge] as const,
      radius: Math.max(0, px("--phone-sim-radius", 0) - edge),
    };
  };
  let now = read();
  /** What the page's present layout was made for; it lags behind `now` while a change of shape is held back. */
  let laid = now;
  let key = "";
  let named = "";
  /** The phone the frame asks for; the same one while nothing about it changes. */
  const modelNow = (): PhoneModel => {
    const { preset, own, quarter, part, radius, glass, asked } = now;
    const [w, h] = now.shape === laid.shape ? [glass.w, glass.h] : asked;
    const next = [preset, quarter, part, w, h, radius].join();
    const known = own === undefined ? preset : JSON.stringify(own); // in words: a page may make the same one anew
    if (next === key && known === named) return to;
    key = next;
    const m = modelOf(preset, { w: quarter === 0 ? w : h, h: quarter === 0 ? h : w, r: radius, cover: part === 0 }, own);
    const same = known === named && Math.abs(m.w - to.w) < 1 && Math.abs(m.h - to.h) < 1; // to a rounded border
    named = known;
    return same ? to : m;
  };

  /* ---------- what moves ---------- */
  let to: PhoneModel = modelNow();
  let from = to;
  let model = to;
  /** The morph the mesh was built at; -1 for none. */
  let built = -1;
  let paint = paintOf(...now.colours);
  let paintFrom = paint;
  const s = {
    yaw: spring(0, 80, 0.02), pitch: spring(0, 80, 0.02), roll: spring(0, 70, 0.02), fold: spring(FLAT, 62, 0.02), bias: spring(0, 62), lift: spring(0, 90),
    unit: spring(1, 80), x: spring(0, 80, 0.02), y: spring(0, 80, 0.02), morph: spring(1, 60), paint: spring(1, 70),
    // How far each display lets through what lies on it: the inner one's halves and the cover.
    left: spring(1, 260), right: spring(0, 700), cover: spring(0, 260),
    // How far the wallpaper hides the page, how far the second pane is there, the ring, and the whole phone while one
    // kind gives way to the other.
    veil: spring(0, 900), beside: spring(0, 1400), halo: spring(0, 90), show: spring(1, 420),
    torch: spring(0, 400),
  };
  /** Sends a spring somewhere; with reduced motion it is there. */
  const send = (one: Spring, x: number): void => {
    one.to = x;
    if (still()) jump(one, x);
  };

  /** Tells the light frame how the phone is drawn and looked at; it tells the page if that is new. */
  const say = (): void =>
    linkFrame(frame, gone ? null : { weight, pose: given.pose ?? { yaw: s.yaw.x, pitch: s.pitch.x }, toLocal: weight === "3d" ? toLocal : undefined });

  let ring: Ring | null = null;
  /** The body as it was drawn last; `null` while there is none. */
  let body: Drawn | null = null;
  const state = (): Phone3DState => {
    const shown = ring; // a page may ask a state it still holds when the ring has gone
    return {
      weight, webgl: gl === null ? "none" : gl.lost ? "lost" : "ready", moving, turnable: given.turnable !== false, yaw: s.yaw.x, pitch: s.pitch.x,
      fold: weight === "3d" || body !== null ? s.fold.x : now.part === 0 ? 0 : FLAT, // the light frame lies shut or flat
      torch: body === null ? 0 : clamp01(s.torch.x),
      ring: shown && ((degrees, y) => {
        const [px, py] = shown.at(degrees, y);
        return { x: px + s.x.x + (now.width * laid.scale) / 2, y: py + s.y.x + (now.height * laid.scale) / 2, light: s.halo.x };
      }),
    };
  };

  const listeners = new Set<{ readonly run: (state: Phone3DState) => void }>();
  /**
   * Set while the weight changes: whatever would reach the page then waits here until all is done. It may answer with
   * another wish, or with the end of it all.
   */
  let hushed = 0;
  const later: (() => unknown)[] = [];
  /** An error of the page's own goes where its others go, and stops nothing here. */
  const complain = (error: unknown): unknown =>
    hushed ? later.push(() => complain(error)) : typeof reportError === "function" ? reportError(error) : setTimeout(() => { throw error; });
  /** Tells whoever listens how the phone is now. An error of one of them is the page's, and nobody else's. */
  const report = (): void => {
    if (hushed && !later.includes(report)) later.push(report);
    if (hushed || gone) return;
    const is = state();
    const tell = (run: Phone3DOptions["onFrame"]): void => {
      try {
        run?.(is);
      } catch (error) {
        complain(error);
      }
    };
    tell(given.onFrame);
    for (const { run } of listeners) tell(run);
  };
  const fire = (name: string, detail: unknown): unknown =>
    hushed ? later.push(() => fire(name, detail)) : frame.dispatchEvent(new CustomEvent(name, { bubbles: true, detail }));
  /** The shape the page was told last. */
  let told = "";
  const tellShape = (): void => {
    const { width, height, safe } = now;
    const next = JSON.stringify([weight, width, height, safe]);
    if (next === told) return;
    told = next;
    fire("phone-sim-shape", { width, height, safe });
  };

  let onContext = (): void => {};
  const gl = joinRenderer(() => onContext());
  if (gl === null) {
    return { set() {}, toLocal: () => null, toScreen: () => null, hold() {}, turn() {}, letGo() {}, state: state(), subscribe: () => () => {}, destroy() {} };
  }

  /* ---------- our own elements, beside the frame: one point under it and one over it ---------- */
  const under = make("div", "under");
  const over = make("div", "over");
  const shade = make("canvas", "shadow");
  const grip = make("div", "grip");
  const canvas = make("canvas", "body");
  under.hidden = over.hidden = true; // until there is a body to draw
  over.ariaHidden = shade.ariaHidden = "true";
  grip.role = "group";
  under.append(shade, grip);
  over.append(canvas);
  frame.after(under, over); // right after it: `ringGrip` counts on that, for the order of the Tab key
  const target = canvas.getContext("2d") as CanvasRenderingContext2D;
  const shadeTarget = shade.getContext("2d") as CanvasRenderingContext2D;

  // They scroll with whatever positions them. A scroller between the two that isn't positioned would leave them behind.
  let ground = frame.parentElement;
  while (ground !== null && ground !== document.body && getComputedStyle(ground).position === "static" && !/auto|scroll|hidden/.test(getComputedStyle(ground).overflow)) ground = ground.parentElement;
  if (ground === document.body || (ground !== null && !ground.hasAttribute(GROUND) && getComputedStyle(ground).position !== "static")) ground = null;
  if (ground !== null) markGround(ground, 1);

  let second: HTMLElement | null = null;
  let guest = false;
  /** How the second pane's own shape was made; it changes while nobody sees it, or together with the page. */
  let secondQuarter = now.quarter;
  const takeSecond = (el: HTMLElement | null): void => {
    if (second !== null) {
      second.removeAttribute(OURS);
      second.removeAttribute(SHOWN);
      clean(second);
      if (guest) second.remove();
    }
    second = el;
    if (el === null) return;
    guest = !el.isConnected;
    if (guest) over.before(el);
    el.setAttribute(OURS, "second");
  };

  /* ---------- where the frame is ---------- */
  /** The phone's middle, from our own points and from the second pane's corner, in its own px. */
  let at = { x: 0, y: 0, secondX: 0, secondY: 0 };
  /** Lays the frame flat to see where it is, and says where its middle is in the window: draw again right after. */
  const measure = (): readonly [number, number] => {
    for (const el of [frame, second]) if (el !== null) put(el, { transform: "none" });
    const box = frame.getBoundingClientRect();
    const a = under.getBoundingClientRect();
    const b = second?.getBoundingClientRect() ?? a;
    // What the page around it scales it by. The light frame scales itself too, from its top left corner.
    const k = box.width / now.width / (weight === "light" && said("-fit") === "scale" ? now.scale : 1) || 1;
    const x = box.left / k + (now.width * laid.scale) / 2; // a new scale waits for its box
    const y = box.top / k + (now.height * laid.scale) / 2;
    at = { x: x - a.left / k, y: y - a.top / k, secondX: b.left / k - x, secondY: b.top / k - y };
    return [x, y];
  };

  /* ---------- moving ---------- */
  let raf = 0;
  let last = 0;
  let visible = true;
  const wake = (): void => {
    if (weight === "3d" && visible && raf === 0) raf = requestAnimationFrame(tick);
  };
  const tick = (time: number): void => {
    raf = 0;
    if (weight === "light") return;
    moving = advance(Object.values(s), last === 0 ? 1 / 60 : Math.min((time - last) / 1000, 0.05));
    if (s.show.to === 0 && (s.show.x < DARK || still())) swap();
    draw();
    if (weight !== "3d") return; // whoever heard of the picture has sent the body away
    // Drawing may have sent a display somewhere.
    moving ||= Object.values(s).some((one) => one.x !== one.to && !one.held);
    last = moving ? time : 0;
    if (moving) wake();
    else if (given.weight === "light") {
      faced = true;
      settle();
    } else if (!s.yaw.held && !s.pitch.held) say(); // a hand has turned it: now it is known where to
  };

  const fixed = (): boolean => facing() || (given.pose === "front" && given.turnable === false);
  /** Aims every spring at what the frame and the options ask for; `look` turns the phone to its pose too. */
  const go = (look: boolean, atOnce = still()): void => {
    const { quarter, scale, part } = now;
    const { folds, cover, inner } = to;
    const front = facing();
    const fold = !front ? now.fold : part === 0 ? 0 : FLAT;
    const goals: Partial<Record<keyof typeof s, number>> = {
      roll: quarter * 90, fold, bias: biasOf(fold, quarter), lift: given.exploded === true && !front ? 1 : 0, unit: scale / (part === 0 ? cover : inner).q, x: 0, y: 0,
      halo: given.ring === true && !fixed() ? 1 : 0, torch: front || torchOf(to) === null ? 0 : clamp01(Number(given.torch ?? 0)),
    };
    const pose = front ? "front" : given.pose;
    if (look && pose !== undefined) {
      const { yaw, pitch } = anglesOf(pose, quarter !== 0, folds ? fold : null);
      const side = sound(yaw, s.yaw.x);
      goals.yaw = side + 360 * Math.round((s.yaw.x - side) / 360); // the short way round
      goals.pitch = sound(pitch, s.pitch.x);
    }
    if (fixed()) s.yaw.held = s.pitch.held = false; // it leaves the hand it is in
    shine(s.torch, goals.torch ?? 0);
    for (const [name, x] of Object.entries(goals)) {
      const one = s[name as keyof typeof s];
      if (atOnce) jump(one, x);
      else one.to = x;
    }
  };
  /** Whether the second pane has the other half. The light frame knows none, so there that half is dark. */
  const paired = (): boolean => second !== null && now.part === 1 && !facing();
  /** One kind of phone can't be mixed into the other: the old one has faded out, the new one fades in. */
  const swap = (): void => {
    lay(false);
    from = model = to;
    built = -1;
    jump(s.morph, 1);
    paint = paintFrom = paintOf(...now.colours);
    go(true, true);
    const pair = paired();
    for (const [one, x] of [[s.veil, false], [s.left, now.part !== 0], [s.cover, now.part === 0], [s.right, pair || now.part === 2], [s.beside, pair]] as const) jump(one, x ? 1 : 0);
    s.show.to = 1;
  };

  /* ---------- a change of shape ---------- */
  /** Wallpaper over a pane, where the pane was when its content began to fade. */
  interface Paper {
    readonly el: HTMLElement;
    readonly on: "left" | "right" | "cover";
    readonly quarter: number;
    /** What of it lies on that display, and what of it shows. */
    readonly region: Region;
    readonly seen: Region;
    readonly size: readonly [number, number];
  }
  let papers: Paper[] = [];
  /** The wallpaper on the other half, for a page that reaches across the hinge. */
  let wall: Paper | null = null;
  const clearPapers = (): void => {
    for (const { el } of papers) el.remove();
    papers = [];
  };
  /** Takes a spring from 0 to 1, or there `atOnce`. */
  const restart = (one: Spring, atOnce = false): void => {
    jump(one, atOnce || still() ? 1 : 0);
    one.to = 1;
  };
  /**
   * Lets the page take the shape the frame asks for, in one go. `seen` says whether the display it lay on still faces the
   * viewer: that one then fades out; any other is as it should be before anybody sees it.
   */
  const lay = (seen: boolean): void => {
    const [x, y] = measure();
    const old = laid;
    letLayout(frame);
    now = read();
    laid = now;
    const [nextX, nextY] = measure();
    // The frame's box has a new middle at once; the phone glides to it.
    if (!still()) {
      s.x.x += x - nextX;
      s.y.x += y - nextY;
    }
    if ((old.part === 0) !== (now.part === 0)) {
      jump(now.part === 0 ? s.cover : s.left, 1);
      if (!seen) jump(old.part === 0 ? s.cover : s.left, 0);
    }
    if (now.part === 1) secondQuarter = now.quarter;
    takeApart(false); // the copies of the chrome are made anew
    const next = modelNow();
    if (next !== to) {
      // Only a frame clamped by its container, or a phone of one's own: its real size is known now.
      to = next;
      from = model;
      built = -1;
      restart(s.morph);
    }
  };

  /* ---------- layers taken apart ---------- */
  let sheets: HTMLElement[] = [];
  /** Lays a copy of the frame's chrome over the page, a sheet of glass over that, and the body under it all; or undoes it. */
  const takeApart = (apart: boolean): void => {
    if (apart === sheets.length > 0) return;
    for (const sheet of sheets) sheet.remove();
    sheets = apart ? ["chrome", "glass"].map((name) => copyOf(frame, name)) : [];
    frame.toggleAttribute("data-phone-sim-exploded", apart);
    (apart ? under : over).append(canvas);
    if (!apart) return;
    over.append(...sheets);
    for (const sheet of sheets) put(sheet, { width: laid.width, height: laid.height });
    sheets[0].style.color = getComputedStyle(frame).color;
    for (const part of chromeOf(frame)) sheets[0].append(part.cloneNode(true));
  };

  /**
   * The status bar of a phone that has it at its side, while the phone is folded: then it is on the half that isn't the
   * page's, unless the phone was turned to the right. A copy lies there, made anew with whatever the frame says anew.
   */
  let barCopy: HTMLElement | null = null;
  let barFor: typeof laid | null = null;
  const barOf = (): HTMLElement | null => frame.querySelector<HTMLElement>(":scope > [data-phone-sim-status-bar]");
  const farBar = (): HTMLElement | null => {
    if (barFor === laid) return barCopy;
    barFor = laid;
    barCopy?.remove();
    barCopy = null;
    const bar = laid.rail && laid.part === 1 && laid.quarter !== 1 ? barOf() : null;
    if (bar === null) return null;
    const copy = bar.cloneNode(true) as HTMLElement;
    barCopy = copyOf(frame, "chrome");
    barCopy.removeAttribute("data-phone-sim-exploded");
    put(barCopy, { width: laid.width, height: laid.height });
    // White on the dark glass, as the frame's own stylesheet has it; on a pane with a ground of its own, the ink of its text.
    for (const one of [second, second?.firstElementChild]) {
      if (one == null) continue;
      const { backgroundColor, backgroundImage, color } = getComputedStyle(one);
      if (backgroundImage + backgroundColor !== "nonergba(0, 0, 0, 0)") copy.style.color = color;
    }
    barCopy.append(copy);
    over.append(barCopy);
    return barCopy;
  };

  /* ---------- drawing ---------- */
  interface OnGlass {
    readonly plane: Plane;
    readonly region: Region;
  }
  /** What is on the glass now, how far away the viewer is, and half the picture's width: the phone is in its middle. */
  let panes: Partial<Record<PhonePaneId, OnGlass>> = {};
  let depth = 1;
  let halfW = 1;
  const draw = (): void => {
    if (under.hidden) return;
    if (s.morph.x !== built) {
      model = s.morph.x === 1 ? to : mix(from, to, s.morph.x);
      built = s.morph.x;
      gl.upload(buildMesh(model));
    }
    const { folds, w, h, d, inner, cover } = model;
    const { glass, width, height } = now;
    const { quarter, part, scale } = laid;
    const unit = s.unit.x;
    const lift = Math.max(0, s.lift.x);
    depth = DISTANCE * unit;
    const root = mul(mul(rotate(0, s.pitch.x), rotate(1, s.yaw.x)), rotate(2, s.roll.x));
    const bend = folds ? hinge(s.fold.x, s.bias.x, w) : null;
    const turns: readonly Mat3[] = bend === null ? [root] : bend.turns.map((turn) => mul(root, turn));
    // Seen from the front the glass lies in the frame's own plane, so there the page is where the light frame has it.
    const front = folds ? d * clamp01(1 - s.fold.x / 90) : d / 2;
    const T = add([s.x.x, s.y.x, -front * unit], bend === null ? [0, 0, 0] : apply(root, bend.shift), unit);

    body = { model, turns, T, unit, depth };

    /** Each display: the solid part it is on, its measures and its place there; the hinge is at its left (-1) or right (1). */
    const places = {
      left: { turn: 0, face: { ...inner, at: [folds ? -inner.w / 2 : 0, 0, folds ? 0 : d / 2], out: 1 }, side: folds ? 1 : 0 },
      right: { turn: 1, face: { ...inner, at: [inner.w / 2, 0, 0], out: 1 }, side: -1 },
      cover: { turn: 0, face: { ...cover, at: [-w / 2, 0, -d - 0.35], out: -1 }, side: -1 },
    } as const satisfies Record<string, { readonly turn: number; readonly face: Face & Display; readonly side: number }>;
    const planeOn = (name: keyof typeof places, region: Region, turned: number, up: number): Plane =>
      placePlane(turns[places[name].turn] ?? root, T, unit, places[name].face, region, -turned, up * GAP);

    /* The page lies on the display its layout was made for. */
    const main = folds && part === 0 ? "cover" : "left";
    // The half that holds the page: the phone's left one, wherever that is now. A page of its own has whole px there.
    const halfOf = part === 1 ? halved : (px: number): number => px / 2;
    const half: Region = !folds || part === 0
      ? glass
      : quarter === 0
        ? { ...glass, w: halfOf(glass.w) }
        : { ...glass, y: glass.y + (quarter < 0 ? glass.h - halfOf(glass.h) : 0), h: halfOf(glass.h) };
    const plane = planeOn(main, half, quarter, lift);
    const waits = now.shape !== laid.shape && s.show.to !== 0;
    /** It has to go to the other side of the phone: it does when nobody can see it, or when the phone has come to rest. */
    const crosses = waits && folds && (part === 0) !== (now.part === 0);
    const rests = Math.abs(s.fold.x - (s.fold.to ?? 0)) < 1;
    if (waits) {
      const seen = faces(plane, depth);
      if (!seen || !visible || still() || (s.veil.x > 1 - DARK && (!crosses || rests))) {
        lay(seen && !still());
        draw();
        return;
      }
    }
    // The page keeps its old shape for as long as that shape fits: opening, until the halves are nearly flat.
    const veiled = waits && (now.quarter !== quarter || (crosses ? rests : !folds || now.part <= part || s.fold.x > BENT));
    if (veiled && s.veil.to !== 1) {
      clearPapers();
      const whole = folds && part === 2 && now.part === 2;
      papers.push({ el: wallpaperOf(frame), on: main, quarter, region: half, seen: whole ? glass : half, size: [width, height] });
      if (second !== null && part === 1 && now.part === 1 && secondQuarter !== now.quarter) {
        const own = paneOf(secondQuarter, inner);
        papers.push({ el: wallpaperOf(second), on: "right", quarter: secondQuarter, region: own, seen: own, size: [own.w, own.h] });
      }
      over.prepend(...papers.map(({ el }) => el));
    }
    // A display that goes dark while one looks at it does so under its wallpaper.
    const left = papers[0]?.on;
    send(s.veil, veiled || (left !== undefined && left !== main && s[left].x > DARK) ? 1 : 0);
    if (s.veil.x === 0 && s.veil.to === 0) clearPapers();

    /* What each display lets through. */
    const flat = folds && part === 2 ? clamp01((s.fold.x - BENT) / (FLAT - BENT)) : 0;
    const pair = paired();
    send(s.left, main === "left" ? 1 : 0);
    send(s.cover, main === "cover" ? 1 : 0);
    // One page lies across both halves while they are flat; folded, the other half is the second pane's, or plain glass.
    send(s.right, part !== 0 && ((second !== null && !facing()) || (part === 2 && now.part !== 1)) ? 1 : 0);
    // The second pane comes over the page that reaches across, and goes from over it; behind a dark display it is just there.
    send(s.beside, second !== null && (pair || part === 1 || (part === 0 && s.right.x > DARK && s.beside.to === 1)) ? 1 : 0);
    if (s.right.x < DARK) jump(s.beside, s.beside.to ?? 0);
    if (s.right.x < DARK || s.beside.x === 0) secondQuarter = now.quarter;
    // A page can't bend. Where it reaches across a hinge that does, its other half gives way to its wallpaper.
    if (folds && part === 2 && flat < 1) {
      if (wall === null) {
        const region = otherHalf(half, glass);
        wall = { el: wallpaperOf(frame), on: "right", quarter, region, seen: region, size: [width, height] };
        over.prepend(wall.el);
      }
    } else if (part === 2 || s.right.x < DARK || s.beside.x === 1) {
      wall?.el.remove();
      wall = null;
    }
    // The home bar lies across the hinge then, and goes for as long.
    for (const el of [frame, ...sheets]) el.toggleAttribute(ACROSS, folds && part === 2 && flat < 0.9);
    // With the page on the cover the left half lies over the right one, and so does the page over what is there.
    if (part === 0 && wall !== null && wall.el.parentElement === over) under.append(wall.el);

    /**
     * Lays an element on its plane, cut down to what shows of it. From behind it is cut away rather than hidden: a hidden
     * page would lose the focus.
     */
    const lie = (el: HTMLElement, name: keyof typeof places, on: Plane, from: readonly [number, number], { x, y, w: rw, h: rh }: Region, [ew, eh]: readonly number[], turned: number, side: number, opacity: number): void => {
      const { r, q, hr } = places[name].face;
      const far = (r / q) * (lift > 0 ? 0.95 : 0.7);
      const near = side === 0 ? far : hr / 2;
      const corners = [near, far, far, near].map((_, i, all) => `${all[(i + 4 - turned + (side > 0 ? 2 : 0)) % 4]}px`).join(" ");
      const clip = faces(on, depth) ? `${y}px ${ew - x - rw}px ${eh - y - rh}px ${x}px round ${corners}` : "50%";
      put(el, { transform: toMatrix3d(on, depth, from), clip: `inset(${clip})`, opacity: String(opacity) });
    };
    const show = clamp01(s.show.x);
    const [cornerX, cornerY] = [(-width * scale) / 2, (-height * scale) / 2];
    const region = flat > 0 ? glass : half;
    const side = region === half ? places[main].side : 0;
    lie(frame, main, plane, [cornerX, cornerY], region, [width, height], quarter, side, show);
    panes = { main: { plane, region } };
    takeApart(lift > 0);
    const chrome = show * (1 - clamp01(s.veil.x));
    sheets.forEach((sheet, i) => lie(sheet, main, planeOn(main, half, quarter, lift * (i + 2)), [-at.x, -at.y], region, [width, height], quarter, side, i === 0 ? chrome : show));
    const hang = ({ el, on, quarter: turned, region: own, seen, size }: Paper, opacity: number): void =>
      lie(el, on, planeOn(on, own, turned, lift), [-at.x, -at.y], seen, size, turned, seen === own ? places[on].side : 0, show * opacity);
    for (const paper of papers) hang(paper, clamp01(s.veil.x));
    if (wall !== null) hang(wall, (part === 2 ? 1 - flat : 1) * (1 - clamp01(s.beside.x)));
    const bar = farBar();
    if (bar !== null) {
      const there = otherHalf(half, glass);
      lie(bar, "right", planeOn("right", there, quarter, 2 * lift), [-at.x, -at.y], there, [width, height], quarter, 0, chrome);
    }

    if (second !== null) {
      const own = paneOf(secondQuarter, inner);
      const there = planeOn("right", own, secondQuarter, lift);
      const lit = folds && s.right.x > DARK && s.beside.x > DARK;
      second.toggleAttribute(SHOWN, lit);
      lie(second, "right", there, [at.secondX, at.secondY], own, [own.w, own.h], secondQuarter, -1, show * clamp01(s.beside.x));
      const { rail, statusBarHeight } = (laid.rail && laid.own) || {};
      put(second, { width: own.w, height: own.h, order: part === 0 ? "0" : "1", top: (secondQuarter < 0 && statusBarHeight) || 0, right: (secondQuarter === 0 && rail?.width) || 0 });
      if (lit) panes.second = { plane: there, region: own };
    }

    /* The picture: about as large as the body looks. */
    let [reachX, reachY] = [0, 0];
    turns.slice(0, 2).forEach((R, i) => {
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [front, front - d - 14]) {
        const p = add(T, apply(R, [((folds ? 2 * i - 1 : 0) + x) * (w / 2), (y * h) / 2, folds ? z - front : z]), unit);
        const k = depth / (depth - p[2]);
        reachX = Math.max(reachX, Math.abs(p[0] * k));
        reachY = Math.max(reachY, Math.abs(p[1] * k));
      }
    });
    const [c, n] = rotate(2, s.roll.x).map(Math.abs); // how far it stands and how far it lies
    const wide = (bend?.width ?? w) / 2;
    ring = s.halo.x > 0.004 ? ringOf(wide * c + (h / 2) * n, (h / 2) * c + wide * n, s.yaw.x, unit, depth) : null;
    const place = (el: HTMLElement, hw: number, hh: number, move = 0): void =>
      put(el, { left: at.x - hw + SHADOW[0] * move, top: at.y - hh + SHADOW[1] * move, width: 2 * hw, height: 2 * hh, opacity: String(show) });
    /** Lays a canvas over the picture's middle, `ratio` pixels to the px, and draws. */
    const paintOnto = (on: CanvasRenderingContext2D, hw: number, hh: number, ratio: number, uniforms: readonly Uniforms[], move = 0): void => {
      const [pw, ph] = [Math.ceil(2 * hw * ratio), Math.ceil(2 * hh * ratio)];
      if (on.canvas.width !== pw) on.canvas.width = pw;
      if (on.canvas.height !== ph) on.canvas.height = ph;
      place(on.canvas, hw, hh, move);
      gl.draw({ ...all, H: [hw, hh] }, uniforms, on);
    };
    const around = grip.tabIndex < 0 ? 0 : AROUND;
    place(grip, reachX + around, reachY + around);

    const closed = 1 - clamp01(lift * 4);
    const bright = s.torch.x; // a little over 1 for a moment
    const all: Uniforms = {
      torch: [bright, ...(torchOf(model)?.[0] ?? [0, 0, 0])],
      ...mix(paintFrom, paint, clamp01(s.paint.x)),
      T, S: unit, P: depth, crease: folds ? 1 : 0,
      scA: [0, folds ? inner.w : inner.w / 2, inner.h / 2, inner.r], scB: [-w / 2, cover.w / 2, cover.h / 2, cover.r], rB: cover.hr,
    };
    const parts = turns.map((R, i): Uniforms => ({
      R,
      open: i === 1 ? [clamp01(s.right.x) * closed, 0] : [clamp01(s.left.x) * closed, clamp01(s.cover.x) * closed],
      body: [w / 2, h / 2, folds ? (i === 0 ? -w / 2 : w / 2) : 0, model.r + 6],
      port: folds ? [-d / 2, i === 1 ? 1 : 0, i === 2 ? 0 : 1] : [0, 1, 1],
    }));
    // The shadow is the same picture with the displays shut, small, blurred and moved: right for any shape.
    paintOnto(shadeTarget, reachX + BLUR, reachY + BLUR, COARSE, parts.map((part) => ({ ...part, open: [0, 0] })), unit);
    if (ring !== null) {
      reachX = Math.max(reachX, ring.reach[0] + Math.abs(s.x.x));
      reachY = Math.max(reachY, ring.reach[1] + Math.abs(s.y.x));
    }
    parts.push(ring === null ? { halo: 0 } : { R: ring.R, T: add(ring.T, [s.x.x, s.y.x, 0]), S: 1, halo: clamp01(s.halo.x) });
    const beam = bright > 0 ? torchSeen(body) : null;
    if (beam !== null) {
      // Its light goes over the body's edge.
      reachX = Math.max(reachX, Math.abs(beam[0]) + BLOOM * unit);
      reachY = Math.max(reachY, Math.abs(beam[1]) + BLOOM * unit);
      parts.push({ R: turns[folds ? 1 : 0], T, S: unit, halo: bright });
    }
    halfW = Math.ceil((reachX + 8) / STEP) * STEP;
    const halfH = Math.ceil((reachY + 8) / STEP) * STEP;
    frame.style.setProperty("--phone-sim-bleed", `${Math.max(0, halfW + cornerX, halfH + cornerY)}px`);
    paintOnto(target, halfW, halfH, Math.min(devicePixelRatio, MAX_RATIO), parts);
    watch.takeRecords(); // our own
    report();
    feel();
    if (now === laid && weight === "3d") tellShape();
  };

  /* ---------- between the window and the glass ---------- */
  /** Where the phone's middle is in the window, and how far the page around it is scaled. */
  const middle = (): readonly [number, number, number] => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    return [left + width / 2, top + height / 2, width / 2 / halfW];
  };
  const toLocal: Phone3D["toLocal"] = (clientX, clientY) => {
    const [x0, y0, k] = middle();
    for (const pane of ["main", "second"] as const) {
      const on = panes[pane];
      if (on === undefined || !faces(on.plane, depth)) continue;
      const [px, py] = unproject(on.plane, depth, (clientX - x0) / k, (clientY - y0) / k);
      const [x, y] = [px - on.region.x, py - on.region.y];
      if (x >= 0 && y >= 0 && x <= on.region.w && y <= on.region.h) return { x, y, pane };
    }
    return null;
  };

  /* ---------- light and 3D ---------- */
  let markCanvas = document.createElement("canvas");
  /** The picture that is waited for. */
  let coming: Phone3DOptions["mark"] = null;
  const mark = (): void => {
    const { mark: of } = given;
    if (of instanceof HTMLImageElement && !of.complete && of !== coming) {
      coming = of;
      of.addEventListener("load", () => {
        if (coming === of) coming = null;
        if (given.mark !== of) return;
        mark();
        wake();
      }, { once: true, signal: life.signal });
    }
    try {
      drawMark(markCanvas, of);
      if (!gl.lost) gl.paint(markCanvas);
    } catch (error) {
      // A picture from another origin, or a broken one: no mark, then, and a canvas that has never seen it.
      markCanvas = document.createElement("canvas");
      given = { ...given, mark: null };
      if (of !== null) mark();
      complain(error);
    }
  };
  /** How much of what is ours is there, over the light frame, and the next picture of a fade. */
  let shown = 0;
  let fading = 0;
  const reveal = (part: number): void => {
    shown = clamp01(part);
    under.style.opacity = over.style.opacity = String(shown);
  };
  /**
   * Fades it there or away, from where it is, and then runs `then`. Counted in pictures, as the springs are: a transition's
   * time also runs while a slow computer draws one, and nothing would be seen of it.
   */
  const fade = (there: 0 | 1, then: () => void): void => {
    cancelAnimationFrame(fading);
    reveal(shown);
    let before = Infinity;
    const step = (time: number): void => {
      reveal(shown + ((there ? 1 : -1) * Math.min(Math.max(time - before, 0), 50)) / FADE);
      before = time;
      if (shown === there) then();
      else fading = requestAnimationFrame(step);
    };
    fading = requestAnimationFrame(step);
  };
  /** Puts what is ours on the page, with the frame between, or takes it off. */
  const ours = (on: boolean): void => {
    under.hidden = over.hidden = !on;
    frame.toggleAttribute(BETWEEN, on);
  };
  /** Out of sight it costs nothing: no picture is kept. */
  const hide = (): void => {
    cancelAnimationFrame(fading);
    ours(false);
    canvas.width = shade.width = 0;
    reveal(0);
  };
  const sized = (): boolean => now.glass.w > 0 && now.glass.h > 0;
  /**
   * Shows what is ours, or hides it while the light frame is there and while the frame has no size: says which. `fades`
   * takes it away by its opacity.
   */
  const shows = (fades = false): boolean => {
    const hidden = (weight === "light" && !entering) || !sized();
    if (!hidden) {
      ours(true);
      if (!entering) reveal(1);
    } else if (fades && !under.hidden) fade(0, hide);
    else hide();
    if (hidden) {
      panes = {};
      ring = null;
      second?.removeAttribute(SHOWN);
      const was = body;
      body = null;
      moving = false;
      if (was !== null) report(); // so its light goes from the page's room too
      feel();
    }
    return !hidden;
  };
  /** Draws the phone as it is asked for, at rest, whatever it was before. */
  const stand = (): void => {
    mark();
    swap();
    jump(s.show, 1);
    draw();
  };
  /** Fades the body in over the light frame, which first ends what it is at. The page is the body's only after that. */
  const enter = async (): Promise<void> => {
    const mine = (changes += 1);
    entering = true;
    allowTurning(); // not yet: the keys are the page's for as long
    if (!under.hidden) fade(0, hide);
    await ended(frame);
    if (mine !== changes) return;
    if (!shows()) return become("3d"); // without a size there is nothing to fade
    stand();
    // Who listens to that first picture may have wished for something else.
    if (mine === changes) fade(1, () => become("3d"));
  };
  /** Goes over to 3D, or back to the light frame, and says so. */
  const settle = (): void => {
    const able = !gone && !gl.lost && said("") !== "inactive";
    if (able && given.weight !== "light") {
      if (weight === "3d" || entering) return;
      if (faced && visible && sized() && !still()) void enter();
      else become("3d");
    } else if (entering || (weight === "3d" && (!able || faced))) become("light", able && visible && !still()); // else it is on its way
  };
  const become = (next: Phone3DState["weight"], fades = false): void => {
    const [changed, entered] = [next !== weight, entering];
    changes += 1;
    cancelAnimationFrame(fading);
    weight = next;
    letLayout(frame);
    // Before the frame's own word, for the picture that is drawn first; a frame turned off has no weight.
    if (said("") !== "inactive") frame.setAttribute("data-phone-sim-weight", next);
    if (next === "light") entering = false;
    faced = next === "light" && given.weight === "light";
    hushed += 1;
    try {
      shows(fades);
      clearPapers();
      wall?.el.remove();
      wall = null;
      if (next === "3d") {
        stand();
        entering = false;
        allowTurning();
        if (entered) {
          go(true);
          wake();
        }
      } else {
        last = 0;
        takeApart(false);
        barCopy?.remove();
        barCopy = barFor = null;
        frame.removeAttribute(ACROSS);
        clean(frame);
        // Under the body that fades it has its corners and its rim at once, rather than on the way from none.
        if (fades && changed) for (const one of movesOf(frame)) one.finish();
        now = read();
        if (changed && sized() && said("") !== "inactive") tellShape();
      }
    } finally {
      hushed -= 1;
    }
    // From here on the page has the word: a change it asks for now begins where this one has ended.
    say();
    while (!hushed && later.length > 0) later.shift()?.();
  };
  onContext = settle;

  /** Follows whatever changed on the frame or around it. */
  const follow = (): void => {
    // React writes the attributes first and tells its frame a moment later, which then says so by `phone-sim-change`.
    const [id, known] = [said("-preset"), frameStateOf(frame)?.preset.id];
    if (id !== "" && known !== undefined && known !== id) return;
    const was = now;
    now = read();
    // The time is in no attribute.
    const bar = barOf();
    if (bar !== null) watch.observe(bar, { childList: true, characterData: true, subtree: true });
    settle();
    if (weight === "light") {
      // The light frame changes by itself first.
      if (entering && JSON.stringify(now) !== JSON.stringify(was)) void enter();
      return;
    }
    const unseen = under.hidden;
    if (!shows()) return;
    if (unseen) {
      // It has a size now. Nobody saw what changed in between.
      swap();
      jump(s.show, 1);
    }
    if (now.shape !== laid.shape) holdLayout(frame);
    else {
      // With a finish or without, the page is the same and only the frame's border is another.
      if (now.edge !== laid.edge) lay(true);
      laid = now;
      takeApart(false);
    }
    measure();
    const held = now.shape !== was.shape || now.fold !== was.fold;
    const before = named;
    const next = modelNow();
    if (next !== to) {
      to = next;
      if (to.folds !== model.folds) s.show.to = 0;
      else {
        from = model;
        built = -1;
        restart(s.morph, named === before);
        s.show.to = 1;
      }
    }
    if (now.colours.join() !== was.colours.join()) {
      paintFrom = mix(paintFrom, paint, clamp01(s.paint.x));
      paint = paintOf(...now.colours);
      restart(s.paint);
    }
    // While the old phone fades out it stays as it is; `swap` aims the new one.
    if (s.show.to !== 0) {
      go(held);
      if (!held) jump(s.unit, s.unit.to ?? 1);
    }
    draw(); // before the browser paints the frame's box with the old matrix
    wake();
  };

  const watch = new MutationObserver(follow);
  watch.observe(frame, { attributes: true });
  // What changes in a preset of the page's own need not show in any attribute.
  frame.addEventListener("phone-sim-change", () => {
    if (frameStateOf(frame)?.preset !== now.own) follow();
  }, { signal: life.signal });
  // Whatever sits around the frame can push it; that shows as a change of size, or of who is there.
  const sizes = new ResizeObserver(follow);
  const { parentElement: parent } = frame;
  if (parent !== null) {
    watch.observe(parent, { childList: true });
    for (const el of [parent, ...parent.children]) sizes.observe(el);
  }
  /** What is in view of the frame and of the body, of which one may be hidden and the other stick out. */
  const inView = new Set<Element>();
  const view = new IntersectionObserver((entries) => {
    for (const { target: el, isIntersecting } of entries) inView[isIntersecting ? "add" : "delete"](el);
    visible = inView.size > 0;
    leave();
    wake();
  });
  /** Out of view nothing moves, nor with reduced motion, so there it is the light frame at once. */
  const leave = (): void => {
    if (given.weight !== "light" || (visible && !under.hidden && !still())) return;
    faced = true;
    settle();
  };

  const hand = createHand(s, fixed, still, () => {
    given = { ...given, pose: undefined };
    wake();
  });
  /** What of the body is under the pointer. */
  const partUnder = ({ clientX, clientY }: PointerEvent): PhoneTapPart | null => {
    const [x0, y0, k] = middle();
    return body === null ? null : partAt((clientX - x0) / k, (clientY - y0) / k, body, 1 / k);
  };
  /** The mouse, while it rests on the body or moves over it, and what the page was told of it last. */
  let pointer: PointerEvent | null = null;
  let felt: PhoneTapPart | null = null;
  /** Asked when the pointer moves and after every picture: neither happens while both are at rest. */
  const feel = (): void => {
    const part = pointer && partUnder(pointer);
    if (part === felt) return;
    felt = part;
    grip.style.cursor = part === "torch" ? "pointer" : "";
    fire("phone-sim-hover", { part });
  };
  /** The side buttons will have an event of their own, `phone-sim-button`; until then they are part of the side. */
  const tell = (part: PhoneTapPart | null): unknown => part && fire("phone-sim-tap", { part });
  const allow = attachTurning(
    grip, s, hand,
    (event) => {
      wake(); // it was held for as long as it was pressed
      tell(event && partUnder(event));
    },
    (event) => {
      pointer = event;
      feel();
    },
    () => tell(body && torchSeen(body) && "torch"),
  );
  /** Not left to the next picture: out of view there is none, and the keys are the page's at once. */
  const allowTurning = (): void => allow(given.turnable !== false && !facing(), given.pose !== undefined);
  allowTurning();
  /** Another display, or a zoom, has other pixels, and the picture is drawn for them. */
  const sharpen = (): void => {
    const pixels = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    pixels.addEventListener("change", () => {
      sharpen();
      wake();
    }, { once: true, signal: life.signal });
  };
  sharpen();

  /* ---------- start ---------- */
  takeSecond(given.second ?? null);
  view.observe(grip);
  view.observe(frame);
  settle();
  if (!under.hidden && !still()) {
    // It starts as the light frame it was, and turns from there.
    jump(s.yaw, 0);
    jump(s.pitch, 0);
    draw();
    go(true);
  }
  wake();

  return {
    ...hand,
    set(next) {
      if (watch.takeRecords().length > 0) follow(); // drawing at once would take them for our own
      if (gone) return; // also by whoever has just heard of that picture
      const { mark: old, turnable, weight: before } = given;
      given = merged(given, next);
      const goes = (given.weight === "light") !== (before === "light");
      // Turned by hand it comes back to where it was.
      if (goes && weight === "3d") given = { ...given, pose: given.pose ?? { yaw: s.yaw.x, pitch: s.pitch.x } };
      allowTurning();
      if (given.mark !== old) mark();
      barFor = null; // the other half may have other colours
      if (next.second !== undefined) {
        takeSecond(next.second);
        if (weight === "3d") {
          measure();
          draw();
        }
      }
      if (s.show.to !== 0) go(next.pose !== undefined || goes);
      if (goes) {
        settle();
        leave();
      }
      if (next.pose !== undefined) say();
      if (given.turnable !== turnable) report(); // out of view, or without a body, no picture would tell it
      wake();
    },
    toLocal,
    toScreen(x, y, pane = "main") {
      const on = panes[pane];
      if (on === undefined) return null;
      const [x0, y0, k] = middle();
      const [X, Y] = project(on.plane, depth, x + on.region.x, y + on.region.y);
      return { x: x0 + X * k, y: y0 + Y * k };
    },
    get state() {
      return state();
    },
    subscribe(run) {
      const one = { run }; // the same function may listen twice
      if (!gone) listeners.add(one);
      return () => void listeners.delete(one);
    },
    destroy() {
      if (gone) return;
      gone = true;
      listeners.clear();
      life.abort();
      for (const observer of [watch, sizes, view]) observer.disconnect();
      settle();
      say();
      takeSecond(null);
      hide();
      under.remove();
      over.remove();
      if (ground !== null) markGround(ground, -1);
      gl.free();
    },
  };
}

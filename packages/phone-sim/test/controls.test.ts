// @vitest-environment happy-dom
// The controls' bookkeeping with a stand-in for the 3D phone: roles, keys, drags and clicks, what can't be used, a phone
// that comes and goes, and letting go. How they look, their boxes and real pointers need a browser:
// `playground/scripts/controls-spec.mjs`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { foldArc, modelSwitch, posturePicker, posturesFor, ringGrip, tiltArc, type Control, type ControlledPhone, type PostureItem } from "../src/controls.js";
import { phoneHandle, RING, type Handle } from "./helpers/phone-handle.js";
import { click, pointer, spyListeners, type Win } from "./helpers/pointer.js";

let host: HTMLElement;
let frame: HTMLElement;
let phone: Handle;
let before: string;
let spy: ReturnType<typeof spyListeners>;
const pieces: Pick<Control<object>, "destroy">[] = [];
const keep = <C extends Pick<Control<object>, "destroy">>(piece: C): C => (pieces.push(piece), piece);

const box = (el: Element, left: number, top: number, width: number, height: number): void => {
  el.getBoundingClientRect = () => ({ left, top, width, height, x: left, y: top, right: left + width, bottom: top + height }) as DOMRect;
};
const press = (el: Element, key: string, init: KeyboardEventInit = {}): boolean => el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
const drag = (el: Element, path: readonly (readonly [number, number])[], { t = 0, step = 16, wait = 0 } = {}): void => {
  const at = ([x, y]: readonly [number, number], i: number) => ({ x, y, t: t + i * step });
  pointer(el, "pointerdown", at(path[0], 0));
  path.slice(1).forEach((point, i) => pointer(el, "pointermove", at(point, i + 1)));
  const last = path.length - 1;
  pointer(el, "pointerup", { ...at(path[last], last), t: t + last * step + wait });
};
const attr = (el: Element, name: string): string | null => el.getAttribute(`aria-${name}`);

beforeEach(() => {
  document.body.innerHTML = `<div id="host" data-phone-sim-control="here"></div><p><b id="frame" style="--phone-sim-fold: 180" data-phone-sim-hinge="vertical"></b></p>`;
  host = document.querySelector("#host")!;
  host.removeAttribute("data-phone-sim-control");
  frame = document.querySelector("#frame")!;
  phone = phoneHandle();
  before = document.body.innerHTML;
  HTMLElement.prototype.setPointerCapture = () => {};
  spy = spyListeners(window as unknown as Win);
});
afterEach(() => {
  expect(spy.active(), "nothing listens on the window").toEqual([]);
  for (const piece of pieces.splice(0)) {
    piece.destroy();
    piece.destroy();
  }
  expect(phone.listeners.size).toBe(0);
  spy.restore();
});

const NAMES: Readonly<Record<string, string>> = { front: "Front", angle: "Upright", landscape: "On its side", layers: "Layers" };
const itemsOf = (preset: string, weight: "light" | "3d" = "3d"): PostureItem[] => posturesFor(preset, weight).map((posture) => ({ ...posture, label: NAMES[posture.id] ?? posture.id }));
const radios = (): HTMLElement[] => [...host.querySelectorAll<HTMLElement>("[role=radio]")];

describe("an arrow key on a phone that something else has brought back", () => {
  const near = (): HTMLElement => document.querySelector<HTMLElement>("[role=slider]")!;
  const sent = (): string[] => phone.log.splice(0).filter((line) => line.startsWith("letGo"));
  const start = { yaw: 0, pitch: 0 };
  it.each<[string, "yaw" | "pitch", number, () => Control<never>]>([
    ["ringGrip", "yaw", 15, () => ringGrip(frame, phone, { label: "Turn", words: { front: "Front", side: "Side", back: "Back" } })],
    ["tiltArc", "pitch", 5, () => tiltArc(host, phone, { label: "Tilt" })],
  ])("%s goes one step from where it is, after a posture and after a drag", (_name, axis, step, make) => {
    keep(make());
    press(near(), "ArrowRight");
    expect([sent(), phone.state[axis]]).toEqual([[`letGo ${axis} 0 ${step}`], step]);
    // A posture brings it back: on the way, and at rest.
    phone.put({ [axis]: step / 2, moving: true });
    phone.put({ ...start, moving: false });
    press(near(), "ArrowRight");
    expect(sent()).toEqual([`letGo ${axis} 0 ${step}`]);
    // So does one that is there at once, as with less motion.
    phone.put(start);
    press(near(), "ArrowRight");
    expect(sent()).toEqual([`letGo ${axis} 0 ${step}`]);
    // Taken away before it got there.
    phone.put(start);
    phone.slow = true;
    press(near(), "ArrowRight");
    phone.slow = false;
    phone.put({ [axis]: step / 2, moving: true });
    phone.put({ ...start, moving: false });
    press(near(), "ArrowRight");
    expect(sent()).toEqual([`letGo ${axis} 0 ${step}`, `letGo ${axis} 0 ${step}`]);
    // By a hand on the phone itself.
    phone.put({ [axis]: -step / 2, moving: false });
    phone.put({ ...start, moving: false });
    press(near(), "ArrowLeft");
    expect(sent()).toEqual([`letGo ${axis} 0 ${-step}`]);
  });
});

describe("a phone whose state is that of its last picture", () => {
  /** The stand-in, whose listeners and state wait for `draw`. */
  const pictured = () => {
    let state = phone.state;
    const hear = new Set<(next: typeof state) => void>();
    const late: ControlledPhone = {
      get state() {
        return state;
      },
      set: (options) => phone.set(options),
      hold: (axis) => phone.hold(axis),
      turn: (axis, by) => phone.turn(axis, by),
      letGo: (axis, speed, to) => phone.letGo(axis, speed, to),
      subscribe: (run) => (hear.add(run), () => hear.delete(run)),
    };
    return {
      late,
      draw: () => {
        state = phone.state;
        for (const run of hear) run(state);
      },
    };
  };

  it("is not turned twice for two moves in one picture, and ticks once", () => {
    phone.put({ yaw: -20, pitch: -20 });
    const { late, draw } = pictured();
    const snaps: string[] = [];
    keep(ringGrip(frame, late, { label: "Turn", words: { front: "Front", side: "Side", back: "Back" }, onSnap: (v) => snaps.push(`ring ${v}`) }));
    keep(tiltArc(host, late, { label: "Tilt", onSnap: (v) => snaps.push(`tilt ${v}`) }));
    const ring = frame.parentElement!.querySelector<HTMLElement>("[role=slider]")!;
    const tilt = host.querySelector<HTMLElement>("[role=slider]")!;
    box(ring.parentElement!, 0, 0, 100, 0);
    box(tilt, 0, 0, 54, 220);
    for (const [el, axis, name] of [[ring, "yaw", "ring"], [tilt, "pitch", "tilt"]] as const) {
      const at = (i: number) => (axis === "yaw" ? { x: 130 + i, y: 930 } : { x: 30, y: 160 - i });
      const shown: number[] = [phone.state[axis]];
      pointer(el, "pointerdown", { ...at(0), t: 0 });
      for (let i = 1; i <= 90; i += 1) {
        pointer(el, "pointermove", { ...at(i), t: i * 10 });
        if (i % 3 === 0) {
          draw();
          shown.push(phone.state[axis]);
        }
      }
      expect(Math.min(...shown.map((v, i) => (i === 0 ? 0 : v - shown[i - 1]))), `${name} never goes back`).toBeGreaterThan(-0.05);
      expect(Math.max(...shown.map((v, i) => (i === 0 ? 0 : v - shown[i - 1]))), `${name} never leaps`).toBeLessThan(3.2);
      expect(shown.at(-1)).toBeGreaterThan(3);
      // Let go between two pictures.
      pointer(el, "pointermove", { ...at(92), t: 920 });
      pointer(el, "pointerup", { ...at(92), t: 1200 });
      draw();
      draw();
      expect(snaps.splice(0), name).toEqual([`${name} 0`]);
    }
  });
});

describe("posturePicker", () => {
  const picked = vi.fn();
  beforeEach(() => picked.mockClear());

  it("is a radio group with one tab stop, on the one in use", () => {
    keep(posturePicker(host, { items: itemsOf("iphone-18-pro"), value: "angle", onPick: picked, label: "Hold it" }));
    expect([host.getAttribute("role"), attr(host, "label")]).toEqual(["radiogroup", "Hold it"]);
    expect(radios().map((el) => el.textContent)).toEqual(["Front", "Upright", "On its side", "Layers"]);
    expect(radios().map((el) => attr(el, "checked"))).toEqual(["false", "true", "false", "false"]);
    expect(radios().map((el) => el.tabIndex)).toEqual([-1, 0, -1, -1]);
  });

  it("picks by a click and by the arrow keys, round the end and past what waits", () => {
    const items = itemsOf("iphone-18-pro", "light");
    const picker = keep(posturePicker(host, { items, value: "front", onPick: picked }));
    radios()[0].focus();
    press(radios()[0], "ArrowDown");
    expect([picked.mock.lastCall, document.activeElement]).toEqual([["landscape"], radios()[2]]);
    press(radios()[2], "ArrowRight");
    expect([picked.mock.lastCall, document.activeElement]).toEqual([["front"], radios()[0]]);
    press(radios()[0], "ArrowUp");
    expect(picked.mock.lastCall).toEqual(["landscape"]);
    picked.mockClear();
    press(radios()[2], "ArrowUp", { altKey: true });
    press(radios()[2], "Tab");
    radios()[1].click();
    expect(picked).not.toHaveBeenCalled();
    picker.set({ items: itemsOf("iphone-18-pro") });
    (radios()[3].firstChild as HTMLElement).click();
    expect(picked.mock.calls).toEqual([["layers"]]);
    expect(attr(radios()[3], "checked")).toBe("true");
  });

  it("goes the other way with left and right where one reads from the right", () => {
    host.style.direction = "rtl";
    keep(posturePicker(host, { items: itemsOf("iphone-18-pro"), value: "angle", onPick: picked }));
    press(radios()[1], "ArrowRight");
    press(radios()[0], "ArrowLeft");
    press(radios()[1], "ArrowDown");
    expect(picked.mock.calls).toEqual([["front"], ["angle"], ["landscape"]]);
  });

  it("dims in place and keeps its buttons and the focus", () => {
    const picker = keep(posturePicker(host, { items: itemsOf("iphone-18-pro"), value: "angle", onPick: picked }));
    const [, angle] = radios();
    angle.focus();
    picker.set({ items: itemsOf("iphone-18-pro", "light"), value: "front" });
    expect(radios()[1]).toBe(angle);
    expect(document.activeElement).toBe(angle);
    expect(attr(angle, "disabled")).toBe("true");
    press(angle, "ArrowDown");
    expect(picked.mock.lastCall).toEqual(["landscape"]);
  });

  it("keeps the focus in the group when the phone becomes one of the other kind", () => {
    const picker = keep(posturePicker(host, { items: itemsOf("iphone-18-pro"), value: "front", onPick: picked }));
    radios()[0].focus();
    picker.set({ items: itemsOf("iphone-duo"), value: "front" });
    expect(radios()).toHaveLength(7);
    // "front" is on both, and drawn with two halves on a foldable.
    expect(radios()[0].querySelectorAll("i")).toHaveLength(2);
    expect(document.activeElement).toBe(radios()[0]);
  });

  it("draws a posture of the page's own from its numbers", () => {
    keep(posturePicker(host, { items: [...itemsOf("iphone-duo"), { id: "book", label: "Book", fold: 90, orientation: "portrait", pose: { yaw: 10, pitch: 0 } }], value: null, onPick: picked }));
    const { style } = radios()[7].querySelector<HTMLElement>("span > span")!;
    expect([style.getPropertyValue("--_y"), Number.parseFloat(style.getPropertyValue("--_l")) - Number.parseFloat(style.getPropertyValue("--_r"))]).toEqual(["10", 90]);
    expect(radios()[0].tabIndex).toBe(0);
  });

  it("gives the host back as it was", () => {
    const picker = posturePicker(host, { items: itemsOf("iphone-duo"), value: "open", onPick: picked, label: "Hold it" });
    host.remove();
    picker.destroy();
    picker.destroy();
    document.body.prepend(host);
    expect(document.body.innerHTML).toBe(before);
    picker.set({ value: "half" });
    host.click();
    expect(host.childElementCount).toBe(0);
  });
});

describe("modelSwitch", () => {
  it("switches between two models, its own or the page's", () => {
    const picked = vi.fn();
    const mine = document.createElement("em");
    const other = document.createElement("em");
    const label = "View";
    const view = keep(modelSwitch(host, { label, items: [{ id: "light", label: "2D" }, { id: "3d", label: "3D" }], value: "3d", onPick: picked }));
    expect(radios().map((el) => el.querySelectorAll("i").length)).toEqual([1, 3]);
    press(radios()[1], "ArrowLeft");
    expect(picked.mock.calls).toEqual([["light"]]);
    const [first] = radios();
    view.set({ items: [{ id: "light", label: "2D" }, { id: "phone", label: "Phone", element: mine }] });
    expect([radios()[1].contains(mine), mine.isConnected]).toEqual([true, true]);
    view.set({ items: [{ id: "light", label: "2D" }, { id: "phone", label: "Phone", element: other }] });
    expect([radios()[1].contains(other), mine.isConnected]).toEqual([true, false]);
    expect(first.isConnected).toBe(false);
    // The stylesheet's phones are not drawn into it, and no two of them left to use is no fault.
    expect(mine.closest("[data-phone-sim-part~=model]") ?? other.closest("[data-phone-sim-part~=model]")).toBeNull();
    radios()[1].focus();
    view.set({ value: null, items: [{ id: "light", label: "2D", disabled: true }, { id: "3d", label: "3D", disabled: true }] });
    expect(radios().map((el) => attr(el, "disabled"))).toEqual(["true", "true"]);
  });
});

describe("tiltArc", () => {
  const slider = (): HTMLElement => host.querySelector<HTMLElement>("[role=slider]")!;
  const make = (of: Handle | null = phone) => {
    const tilt = keep(tiltArc(host, of, { label: "Tilt" }));
    box(slider(), 0, 0, 64, 260);
    return tilt;
  };

  it("is a slider that follows the phone", () => {
    make();
    expect(["label", "orientation", "valuemin", "valuemax", "valuenow", "valuetext", "disabled"].map((name) => attr(slider(), name))).toEqual(["Tilt", "vertical", "-45", "45", "0", "0°", "false"]);
    phone.put({ pitch: 12.4 });
    expect([attr(slider(), "valuenow"), attr(slider(), "valuetext"), slider().textContent]).toEqual(["12", "12°", "12°"]);
  });

  it("goes by keys to round numbers, and counts on while the phone is on its way", () => {
    make();
    phone.put({ pitch: 6 });
    press(slider(), "ArrowUp");
    expect(phone.state.pitch).toBe(10);
    press(slider(), "ArrowLeft");
    expect(phone.state.pitch).toBe(5);
    press(slider(), "Home");
    press(slider(), "ArrowDown");
    expect(phone.state.pitch).toBe(-45);
    press(slider(), "End");
    expect(phone.state.pitch).toBe(45);
    phone.put({ pitch: 0 });
    phone.log.length = 0;
    // Before its first picture the phone neither moves nor says that it will.
    phone.slow = true;
    for (let i = 0; i < 3; i += 1) press(slider(), "ArrowUp");
    expect(phone.log.filter((line) => line.startsWith("letGo"))).toEqual([5, 10, 15].map((to) => `letGo pitch 0 ${to}`));
    press(slider(), "End");
    phone.put({ moving: true, pitch: 2 });
    phone.log.length = 0;
    for (let i = 0; i < 3; i += 1) press(slider(), "ArrowUp");
    // Something else has moved it meanwhile and it has come to rest: the key counts from there.
    phone.put({ moving: false, pitch: 30 });
    press(slider(), "ArrowUp");
    expect(phone.log.filter((line) => line.startsWith("letGo"))).toEqual([45, 45, 45, 35].map((to) => `letGo pitch 0 ${to}`));
    expect(press(slider(), "a") && press(slider(), "ArrowUp", { ctrlKey: true })).toBe(true);
  });

  it("keeps the bead under the hand, however heavy the phone is", () => {
    make();
    phone.put({ pitch: 20 });
    const [half] = [Math.asin(116 / 330)];
    const at = (v: number) => 130 - 330 * Math.sin((v / 45) * half);
    // The first 4 px make it a drag, and it begins behind them.
    pointer(slider(), "pointerdown", { x: 30, y: at(20) + 7, t: 0 });
    pointer(slider(), "pointermove", { x: 30, y: at(20) + 5, t: 16 });
    expect(phone.log).toEqual([]);
    for (const [i, v] of [30, 38, -20, 10].entries()) {
      pointer(slider(), "pointermove", { x: 30, y: at(v) + 3, t: 32 + i * 16 });
      expect(Math.abs(phone.state.pitch - v), String(v)).toBeLessThan(0.6);
    }
    pointer(slider(), "pointerup", { x: 30, y: at(10) + 3, t: 300 });
    expect(phone.log).toEqual(["hold pitch", "letGo pitch 0 10"]);
  });

  it("holds the bead on a long mark for some px, ticks there once, and never where the page moves it", () => {
    const ticks: number[] = [];
    const snaps: number[] = [];
    Object.assign(navigator, { vibrate: (ms: number) => ticks.push(ms), userActivation: { hasBeenActive: false } });
    const tilt = keep(tiltArc(host, phone, { label: "Tilt", onSnap: (v) => snaps.push(v) }));
    box(slider(), 0, 0, 54, 220);
    phone.put({ pitch: 30 });
    phone.put({ pitch: -10 });
    expect([ticks, snaps]).toEqual([[], []]);
    phone.put({ pitch: 12 });
    const seen: number[] = [];
    const y = 110 - 279 * Math.sin((12 / 45) * Math.asin(116 / 330));
    pointer(slider(), "pointerdown", { x: 30, y, t: 0 });
    for (let i = 1; i <= 140; i += 1) {
      pointer(slider(), "pointermove", { x: 30, y: y + i, t: i * 10 });
      seen.push(phone.state.pitch);
    }
    expect(snaps).toEqual([0, -45]);
    expect(ticks, "nobody has used the page yet").toEqual([]);
    expect(seen.filter((v) => Math.abs(v) < 0.06).length).toBeGreaterThanOrEqual(10);
    expect(seen.filter((v) => Math.abs(v) < 0.06).length).toBeLessThanOrEqual(14);
    // Nowhere a leap, not where the drag begins either.
    expect(Math.max(...seen.map((v, i) => (i === 0 ? 12 : seen[i - 1]) - v))).toBeLessThan(1.1);
    pointer(slider(), "pointerup", { x: 30, y: y + 140, t: 1600 });
    Object.assign(navigator, { userActivation: { hasBeenActive: true } });
    press(slider(), "End");
    press(slider(), "ArrowDown");
    tilt.set({ haptic: false });
    press(slider(), "ArrowUp");
    expect([snaps.splice(0), ticks.splice(0)]).toEqual([[0, -45, 45, 45], [8]]);
    Reflect.deleteProperty(navigator, "vibrate");
    press(slider(), "Home");
    expect(snaps).toEqual([-45]);
    Reflect.deleteProperty(navigator, "userActivation");
  });

  it("flies on a little, clicks into level, and a rest before the release takes the speed away", () => {
    make();
    drag(slider(), [[30, 130], [30, 124], [30, 100], [30, 76]]);
    const [, thrown] = phone.log;
    expect(Number(thrown.split(" ")[2])).toBeGreaterThan(50);
    phone.log.length = 0;
    phone.put({ pitch: 0 });
    drag(slider(), [[30, 130], [30, 122], [30, 126]], { wait: 200 });
    expect(phone.log.at(-1)).toBe("letGo pitch 0 0");
  });

  it("goes to the nearest long mark by a click, but not by one on the bead or after a drag", () => {
    make();
    const at = (y: number, detail = 1) => {
      const event = new MouseEvent("click", { bubbles: true, clientY: y, detail });
      slider().dispatchEvent(event);
    };
    at(20);
    expect(phone.state.pitch).toBe(45);
    at(135);
    expect(phone.state.pitch).toBe(0);
    phone.put({ pitch: 20 });
    at(80);
    expect(phone.state.pitch).toBe(20);
    drag(slider(), [[30, 80], [30, 90]]);
    const { pitch } = phone.state;
    at(250);
    expect(phone.state.pitch).toBe(pitch);
    at(250);
    expect(phone.state.pitch).toBe(-45);
  });

  it("waits without a phone, in the light frame and when it is told to, and keeps the focus", () => {
    const tilt = make(null);
    slider().focus();
    const uses = () => {
      phone.log.length = 0;
      press(slider(), "ArrowUp");
      slider().dispatchEvent(new MouseEvent("click", { bubbles: true, clientY: 10, detail: 1 }));
      drag(slider(), [[30, 130], [30, 100], [30, 60]]);
      return phone.log.length > 0;
    };
    const says = () => [attr(slider(), "disabled"), document.activeElement === slider(), slider().tabIndex, uses()];
    expect(says()).toEqual(["true", true, 0, false]);
    tilt.set({ phone });
    expect(says()).toEqual(["false", true, 0, true]);
    phone.put({ weight: "light" });
    expect(says()).toEqual(["true", true, 0, false]);
    phone.put({ weight: "3d" });
    tilt.set({ disabled: true });
    expect(says()).toEqual(["true", true, 0, false]);
    const other = phoneHandle({ pitch: 9 });
    tilt.set({ disabled: false, phone: other });
    expect([attr(slider(), "valuenow"), phone.listeners.size, other.listeners.size]).toEqual(["9", 0, 1]);
    tilt.set({ phone: null });
    expect(other.listeners.size).toBe(0);
  });

  it("lets go of the phone when it is taken away under the hand", () => {
    const tilt = make();
    pointer(slider(), "pointerdown", { x: 30, y: 130, t: 0 });
    pointer(slider(), "pointermove", { x: 30, y: 100, t: 16 });
    const el = slider();
    tilt.destroy();
    expect(phone.log.at(-1)).toMatch(/^letGo pitch 0/);
    phone.log.length = 0;
    pointer(el, "pointermove", { x: 30, y: 60, t: 32 });
    press(el, "ArrowUp");
    expect(phone.log).toEqual([]);
    expect(document.body.innerHTML).toBe(before);
  });

  it("lets go at once of a press that can't be captured, and takes the next one", () => {
    make();
    const pull = (): void => {
      pointer(slider(), "pointerdown", { x: 30, y: 130, t: 0 });
      pointer(slider(), "pointermove", { x: 30, y: 100, t: 16 });
    };
    // A press by script, or one that is over already: the browser knows no such pointer, and nobody tells of its end.
    const refuses = vi.spyOn(HTMLElement.prototype, "setPointerCapture").mockImplementation(() => {
      throw new DOMException("no such pointer", "NotFoundError");
    });
    pull();
    refuses.mockRestore();
    expect([phone.log.splice(0), slider().hasAttribute("data-phone-sim-held")]).toEqual([["hold pitch", "letGo pitch 0 0"], false]);
    pull();
    expect(phone.log).toEqual(["hold pitch"]);
    pointer(slider(), "pointerup", { x: 30, y: 100, t: 300 });
  });
});

describe("foldArc", () => {
  const slider = (): HTMLElement => host.querySelector<HTMLElement>("[role=slider]")!;
  const put = (fold: number) => {
    frame.style.setProperty("--phone-sim-fold", String(fold));
    frame.dispatchEvent(new CustomEvent("phone-sim-change", { bubbles: true }));
  };
  const heard: [number, boolean][] = [];
  const make = (given: Parameters<typeof foldArc>[2] = undefined) => {
    heard.length = 0;
    const fold = keep(foldArc(host, frame, given, { label: "Fold", onFold: (degrees, done) => (heard.push([degrees, done]), put(degrees)) }));
    box(slider(), 0, 0, 64, 260);
    return fold;
  };

  it("folds the frame by keys, one step at a time from either end, and by a click on a long mark", () => {
    make();
    for (const key of ["ArrowDown", "ArrowDown", "Home", "ArrowUp", "End"]) press(slider(), key);
    slider().dispatchEvent(new MouseEvent("click", { bubbles: true, clientY: 130, detail: 1 }));
    expect(heard).toEqual([170, 160, 0, 10, 180, 90].map((fold) => [fold, true]));
    expect(attr(slider(), "valuenow")).toBe("90");
  });

  it("follows the hand, tells when it is let go, and closes or opens the last bit by itself", () => {
    make(phone);
    drag(slider(), [[30, 14], [30, 20], [30, 60], [30, 105]], { wait: 200 });
    expect(phone.log).toEqual([`set {"exploded":false}`]);
    expect(heard.map(([, done]) => done)).toEqual([false, false, false, true]);
    expect(heard[3][0]).toBeGreaterThan(90);
    expect(Number.isInteger(heard[3][0])).toBe(true);
    drag(slider(), [[30, 105], [30, 200], [30, 254]], { wait: 200 });
    expect(heard.at(-1)).toEqual([0, true]);
  });

  it("clicks in half open, and not for a posture", () => {
    const snaps: number[] = [];
    make(phone).set({ onSnap: (v) => snaps.push(v) });
    drag(slider(), [[30, 14], [30, 40], [30, 90], [30, 131], [30, 133], [30, 170]], { wait: 200 });
    expect(snaps).toEqual([90]);
    for (const fold of [180, 122, 56, 180, 0]) put(fold);
    expect(snaps).toEqual([90]);
    press(slider(), "End");
    expect(snaps).toEqual([90, 180]);
  });

  it("sets the fold of a <phone-sim> itself", () => {
    const element = Object.assign(frame, { fold: 180 });
    keep(foldArc(host, element, undefined, { label: "Fold" }));
    press(slider(), "Home");
    expect(element.fold).toBe(0);
  });

  it("waits while the phone doesn't fold, and comes back with one that does", () => {
    make();
    slider().focus();
    frame.removeAttribute("data-phone-sim-hinge");
    put(180);
    press(slider(), "Home");
    expect([heard, attr(slider(), "disabled"), document.activeElement]).toEqual([[], "true", slider()]);
    frame.setAttribute("data-phone-sim-hinge", "vertical");
    put(122);
    expect([attr(slider(), "disabled"), attr(slider(), "valuenow")]).toEqual(["false", "122"]);
  });
});

describe("ringGrip", () => {
  const WORDS = { front: "Front", side: "Side", back: "Back" };
  const slider = (): HTMLElement => frame.parentElement!.querySelector<HTMLElement>("[role=slider]")!;
  const words = (): HTMLElement[] => [...frame.parentElement!.querySelectorAll("button")];
  const seen = (): string[] => words().filter((el) => el.style.visibility !== "hidden").map((el) => el.textContent);
  const make = (of: Handle | null = phone) => {
    const ring = keep(ringGrip(frame, of, { label: "Turn", words: WORDS }));
    box(slider().parentElement!, 0, 0, 100, 0);
    return ring;
  };

  it("stands beside the frame, with the words the ring turns to the viewer", () => {
    make();
    expect(frame.nextElementSibling).toBe(slider().parentElement);
    expect(seen()).toEqual(["Front"]);
    phone.put({ yaw: -45 });
    expect(seen()).toEqual(["Front", "Side"]);
    phone.put({ yaw: 180 });
    expect([seen(), attr(slider(), "valuetext"), attr(slider(), "valuenow")]).toEqual([["Back"], "Back", "-180"]);
    phone.put({ yaw: 380 });
    expect([attr(slider(), "valuetext"), attr(slider(), "valuenow")]).toEqual(["20°", "20"]);
  });

  it("comes after the 3D body's elements, whichever was made first, and none of them moves", () => {
    /** As `./3d` puts them. */
    const body = (): Element[] => {
      const parts = ["under", "over"].map((part) => {
        const el = document.createElement("div");
        el.setAttribute("data-phone-sim-3d", part);
        return el;
      });
      frame.after(...parts);
      return parts;
    };
    const next = document.createElement("a");
    frame.after(next);
    const order = (): Element[] => [...frame.parentElement!.children];

    const first = body();
    const late = make();
    expect(order(), "the ring last").toEqual([frame, ...first, slider().parentElement, next]);
    late.destroy();
    for (const el of first) el.remove();

    make();
    const node = slider().parentElement;
    slider().focus();
    expect(order(), "no body").toEqual([frame, node, next]);
    const second = body();
    expect(order(), "the body last").toEqual([frame, ...second, node, next]);
    expect(document.activeElement).toBe(slider());
  });

  it("lays the words on the band: as slanted as it is under them, and shorter to the sides", () => {
    make();
    const matrix = (): number[] => (/matrix\((.*)\)/.exec(words()[0].style.transform)?.[1] ?? "").split(",").map(Number);
    const slants: number[] = [];
    for (const yaw of [-60, -30, 0, 30, 60]) {
      phone.put({ yaw });
      const [a, b, c, d] = matrix();
      const [from, to] = [RING(yaw - 1, 0.46), RING(yaw + 1, 0.46)];
      expect((Math.atan2(b, a) * 180) / Math.PI, String(yaw)).toBeCloseTo((Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI, 1);
      expect([a, c, d]).toEqual([expect.closeTo(Math.cos((yaw * Math.PI) / 180), 6), 0, 1]);
      slants.push(Math.sign(Math.round(b * 1e6)));
    }
    // Down on the way to the front, up on the way from it.
    expect(slants).toEqual([1, 1, 0, -1, -1]);
  });

  it("turns the phone by what the pointer moved on the ring, and lets it fly", () => {
    make();
    drag(slider(), [[196, 930], [220, 930], [300, 934]]);
    expect(phone.state.yaw).toBeCloseTo(30, 1);
    expect(phone.log[0]).toBe("hold yaw");
    expect(phone.log[1]).toMatch(/^letGo yaw \d{3,} free$/);
  });

  it("throws as far on a slow computer, where few moves arrive in a throw", () => {
    /** 120 px in 130 ms, seen every `every` ms, from a press that rested for `rest` ms. */
    const thrown = (every: number, rest = 0): number => {
      phone.put({ yaw: 0 });
      phone.log.length = 0;
      pointer(slider(), "pointerdown", { x: 140, y: 930, t: 0 });
      for (let t = every; t <= 130; t += every) pointer(slider(), "pointermove", { x: 140 + (120 * t) / 130, y: 930, t: rest + t });
      pointer(slider(), "pointerup", { x: 260, y: 930, t: rest + 134 });
      return Number(phone.log.at(-1)!.split(" ")[2]);
    };
    make();
    /** On the stand-in's ring, 200 px to each side of its middle: degrees per second. */
    const hand = (2 * Math.asin(60 / 200) * 180) / Math.PI / 0.13;
    for (const every of [8, 16, 33, 65, 130]) {
      for (const rest of [0, 900]) {
        const share = thrown(every, rest) / hand;
        expect(share, `every ${every} ms, after ${rest} ms`).toBeGreaterThan(0.8);
        expect(share, `every ${every} ms, after ${rest} ms`).toBeLessThan(1.15);
      }
    }
    // And who rests at the end doesn't throw.
    pointer(slider(), "pointerdown", { x: 140, y: 930, t: 0 });
    pointer(slider(), "pointermove", { x: 200, y: 930, t: 65 });
    pointer(slider(), "pointerup", { x: 200, y: 930, t: 200 });
    expect(phone.log.at(-1)).toBe("letGo yaw 0 free");
  });

  it("goes on under a finger that what it touched has to give up first", () => {
    make();
    const lost = (on: Element): boolean => on.dispatchEvent(Object.assign(new Event("lostpointercapture", { bubbles: true }), { pointerId: 1 }));
    pointer(slider(), "pointerdown", { x: 196, y: 930, t: 0 });
    pointer(slider(), "pointermove", { x: 220, y: 930, t: 16 });
    lost(slider());
    pointer(slider(), "pointermove", { x: 300, y: 930, t: 32 });
    expect(phone.state.yaw).toBeCloseTo(30, 1);
    lost(slider().parentElement!);
    pointer(slider(), "pointermove", { x: 200, y: 930, t: 48 });
    expect(phone.state.yaw).toBeCloseTo(30, 1);
  });

  it("brings a word to the front by a click, keeps the focus on the slider, and takes none after a drag", () => {
    make();
    phone.put({ yaw: -45 });
    words()[1].focus();
    click(words()[1], 1, 0);
    expect([phone.state.yaw, phone.state.pitch, document.activeElement]).toEqual([-90, 6, slider()]);
    click(words()[0], 1, 0);
    expect([phone.state.yaw, phone.state.pitch].map(Math.abs)).toEqual([0, 0]);
    phone.log.length = 0;
    drag(words()[0], [[200, 930], [240, 930]]);
    click(words()[0], 1, 40);
    expect(phone.log.some((line) => line.startsWith("set"))).toBe(false);
    drag(words()[0], [[200, 930], [240, 930]]);
    click(words()[0], 0, 80); // by a key
    expect(phone.log.some((line) => line.startsWith("set"))).toBe(true);
  });

  it("turns by keys", () => {
    make();
    phone.put({ yaw: -32 });
    press(slider(), "ArrowRight");
    press(slider(), "ArrowRight");
    press(slider(), "ArrowLeft");
    press(slider(), "End");
    press(slider(), "Home");
    expect(phone.log.filter((line) => !line.startsWith("hold"))).toEqual(["letGo yaw 0 -30", "letGo yaw 0 -15", "letGo yaw 0 -30", `set {"pose":{"yaw":180,"pitch":6}}`, `set {"pose":{"yaw":0,"pitch":0}}`]);
  });

  it("clicks in at the front, the sides and the back: under the hand, by keys and words, and while it spins", () => {
    const snaps: number[] = [];
    make().set({ onSnap: (v) => snaps.push(v) });
    const change = () => frame.dispatchEvent(new CustomEvent("phone-sim-change", { bubbles: true }));
    phone.put({ yaw: -32 });
    phone.put({ yaw: 20 });
    phone.put({ yaw: -10 });
    expect(snaps.splice(0)).toEqual([]);
    const held: number[] = [];
    pointer(slider(), "pointerdown", { x: 200, y: 930, t: 0 });
    for (let i = 1; i <= 80; i += 1) {
      pointer(slider(), "pointermove", { x: 200 + i, y: 930, t: i * 10 });
      held.push(phone.state.yaw);
    }
    expect(snaps.splice(0)).toEqual([0]);
    expect(held.filter((v) => Math.abs(v) < 0.06).length).toBeGreaterThan(15);
    pointer(slider(), "pointerup", { x: 280, y: 930, t: 820 });
    // Pushed, it spins on: once for each quarter, and once more where it rolls back into one.
    for (const yaw of [30, 60, 88, 95, 140, 200, 262, 275, 272, 270]) phone.put({ yaw, moving: true });
    expect(snaps.splice(0)).toEqual([90, 180, -90, -90]);
    phone.put({ moving: false });
    phone.put({ yaw: 0 });
    expect(snaps.splice(0)).toEqual([]);
    press(slider(), "End");
    words()[1].click();
    expect(snaps.splice(0)).toEqual([180, -90]);
    // The page takes the spinning phone over: the frame says so.
    drag(slider(), [[200, 930], [220, 930], [240, 930]]);
    snaps.length = 0;
    change();
    for (const yaw of [-40, 20, 100]) phone.put({ yaw, moving: true });
    expect(snaps).toEqual([]);
  });

  it("waits in its place while there is no ring, and keeps the focus", () => {
    const ring = make();
    slider().focus();
    const { cssText } = slider().style;
    phone.put({ ring: null });
    press(slider(), "ArrowRight");
    drag(slider(), [[200, 930], [260, 930]]);
    expect([phone.log, attr(slider(), "disabled"), slider().style.cssText, document.activeElement, seen()]).toEqual([[], "true", cssText, slider(), []]);
    phone.put({ weight: "light" });
    ring.set({ phone: null });
    expect(attr(slider(), "disabled")).toBe("true");
  });

  it("goes when the frame has left the document too", () => {
    const ring = make();
    frame.parentElement!.remove();
    ring.destroy();
    ring.destroy();
    phone.put({ yaw: 5 });
    expect([frame.nextElementSibling, phone.listeners.size]).toEqual([null, 0]);
  });
});

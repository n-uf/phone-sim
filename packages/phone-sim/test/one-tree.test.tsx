// @vitest-environment happy-dom
// One tree for every phone: turning it, folding it, changing its preset, finish, status bar or viewport fit keeps every
// node of the frame (the cutout, the system layer with what an entry put in it, the bars) and of the page, for React, Vue
// and <phone-sim>, on the built package. And what the root says of it: its attributes and `phone-sim-change`.
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { createApp, h, nextTick, shallowRef } from "vue";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { definePhoneSimElement, type PhoneSimChangeDetail, type PhoneSimElement } from "../dist/element.js";
import { DEVICE_PRESETS, defineDevicePreset } from "../dist/index.js";
import { frameStateOf, linkFrame } from "../dist/internal/registry.js";
import { PhoneSim as ReactPhoneSim, type PhoneSimOptions } from "../dist/react.js";
import { PhoneSim as VuePhoneSim } from "../dist/vue.js";
import { expectedStructure, rootStructure } from "./helpers/structure.js";

const STEPS: readonly PhoneSimOptions[] = [
  {},
  { orientation: "landscape" },
  { orientation: "landscape-secondary", finish: "black" },
  { orientation: "landscape", finish: "black", statusBar: true, viewportFit: "cover" },
  { preset: "iphone-se" },
  { preset: "iphone-notch", statusBar: false },
  { preset: "android", finish: { id: "mint", label: "Mint", metal: "#aaccbb", back: "#99bbaa" }, homeIndicator: false },
  { preset: "iphone-duo", finish: "navy" },
  { preset: "iphone-duo", finish: "navy", fold: 120 },
  { preset: "iphone-duo", finish: "navy", fold: 0, surface: "dark" },
  { preset: "iphone-18-pro", time: "10:10" },
  {},
];

const PARTS = ["[data-phone-sim-status-bar]", "[data-phone-sim-home-indicator]", '[data-phone-sim-layer="system"]', "[data-phone-sim-cutout]", "#page"];

/** Draws every step with `draw` and checks the nodes and the markup after each. */
async function walk(host: HTMLElement, draw: (options: PhoneSimOptions) => Promise<void> | void): Promise<void> {
  await draw({});
  const root = host.querySelector("[data-phone-sim]") as HTMLElement;
  const nodes = PARTS.map((part) => root.querySelector(part));
  expect(nodes.every((node) => node !== null)).toBe(true);
  const guest = document.createElement("b");
  root.querySelector("[data-phone-sim-layer]")!.append(guest);
  for (const step of STEPS) {
    await draw(step);
    expect(PARTS.map((part, i) => [part, root.querySelector(part) === nodes[i]])).toEqual(PARTS.map((part) => [part, true]));
    expect(guest.isConnected).toBe(true);
    guest.remove();
    expect(rootStructure(root)).toBe(expectedStructure(step));
    root.querySelector("[data-phone-sim-layer]")!.append(guest);
  }
}

/** The element drawn by its properties; `undefined` where a step says nothing. */
function setAll(el: PhoneSimElement, options: PhoneSimOptions): void {
  for (const name of ["preset", "orientation", "fold", "surface", "finish", "viewportFit", "time", "statusBar", "homeIndicator"] as const) (el as unknown as Record<string, unknown>)[name] = options[name];
}

const mountElement = (): PhoneSimElement => {
  document.body.innerHTML = `<phone-sim><p id="page">page</p></phone-sim>`;
  return document.querySelector("phone-sim") as unknown as PhoneSimElement;
};

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  definePhoneSimElement();
});

afterEach(() => {
  document.body.innerHTML = "";
});

describe("one tree", () => {
  it("React", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await walk(host, (options) => act(async () => root.render(<ReactPhoneSim {...options}><p id="page">page</p></ReactPhoneSim>)));
    await act(async () => root.unmount());
  });

  it("Vue", async () => {
    const options = shallowRef<PhoneSimOptions>({});
    const host = document.body.appendChild(document.createElement("div"));
    const app = createApp({ render: () => h(VuePhoneSim, options.value as never, { default: () => h("p", { id: "page" }, "page") }) });
    app.mount(host);
    await walk(host, async (next) => {
      options.value = next;
      await nextTick();
    });
    app.unmount();
  });

  it("<phone-sim>", async () => {
    const el = mountElement();
    await walk(document.body, (options) => setAll(el, options));
  });
});

/** The shape of the default phone. */
const IPHONE = { width: 390, height: 844, safe: { top: 0, right: 0, bottom: 0, left: 0 } };

describe("the root says what is drawn", () => {
  const listen = (): PhoneSimChangeDetail[] => {
    const heard: PhoneSimChangeDetail[] = [];
    const on = (event: Event): void => void heard.push((event as CustomEvent<PhoneSimChangeDetail>).detail);
    document.body.addEventListener("phone-sim-change", on);
    return heard;
  };

  it("attributes: posture and hinge in the web's words, the weight, the orientation without aliases", () => {
    const el = mountElement();
    const read = () => ["preset", "orientation", "weight", "posture", "hinge"].map((name) => el.getAttribute(`data-phone-sim-${name}`));
    expect(read()).toEqual(["iphone", "portrait", "light", "continuous", null]);
    setAll(el, { preset: "iphone-duo", fold: 100, orientation: "landscape-primary" });
    expect(read()).toEqual(["iphone-duo", "landscape", "light", "folded", "horizontal"]);
    expect(el.style.getPropertyValue("--phone-sim-fold")).toBe("100");
    el.orientation = "portrait-secondary";
    el.fold = 20;
    expect(read()).toEqual(["iphone-duo", "portrait", "light", "continuous", "vertical"]);
  });

  it("phone-sim-change: once for each new phone, not for the first, the time or the same one again", () => {
    const heard = listen();
    const el = mountElement();
    el.time = "10:10";
    el.orientation = "portrait";
    expect(heard).toEqual([]);
    el.orientation = "landscape";
    expect(heard).toEqual([{ preset: "iphone", orientation: "landscape", fold: 180, pose: null, weight: "light", ...IPHONE, width: 844, height: 390 }]);
    el.orientation = "landscape-primary";
    expect(heard).toHaveLength(1);
    el.finish = "black";
    el.viewportFit = "cover";
    el.active = false;
    expect(heard).toHaveLength(4);
  });

  it("phone-sim-change carries the shape the root has, and is fired for new insets too", () => {
    const el = mountElement();
    setAll(el, { preset: "iphone-18-pro", finish: "black", viewportFit: "cover" });
    const heard = listen();
    const root = () => ["width", "height", "safe-top", "safe-right", "safe-bottom", "safe-left"].map((name) => Number.parseFloat(el.style.getPropertyValue(`--phone-sim-${name}`)));
    for (const next of [{ orientation: "landscape" }, { statusBar: true }, { viewportFit: "contain" }, { orientation: "portrait" }]) {
      Object.assign(el, next);
      const { width, height, safe } = heard.at(-1)!;
      expect([width, height, safe.top, safe.right, safe.bottom, safe.left]).toEqual(root());
    }
    expect(heard).toHaveLength(4);
    expect(heard[0].safe.left).toBeGreaterThan(0);
    expect(heard[2].safe).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });

  it("marks each change of place of the cutout, the time and the icons, and nothing else", () => {
    const el = mountElement();
    const mark = () => el.getAttribute("data-phone-sim-moved");
    el.finish = "black";
    el.surface = "dark";
    el.statusBar = false;
    expect(mark()).toBeNull();
    el.orientation = "landscape";
    expect(mark()).toBe("a");
    el.time = "10:10";
    expect(mark()).toBe("a");
    el.orientation = "portrait";
    expect(mark()).toBe("b");
    // One that goes away fades by itself.
    el.preset = "iphone-se";
    expect(mark()).toBe("b");
    el.active = false;
    el.active = true;
    expect(mark()).toBeNull();
  });

  it("marks the change that takes a finish away, and only that one", () => {
    const el = mountElement();
    const mark = () => el.hasAttribute("data-phone-sim-undressed");
    el.finish = "black";
    el.finish = "silver";
    expect(mark()).toBe(false);
    el.finish = undefined;
    expect(mark()).toBe(true);
    // Not another phone: what moves, moves on.
    el.time = "10:10";
    expect(mark()).toBe(true);
    // The next one doesn't wait for metal that is no longer there.
    el.orientation = "landscape";
    expect(mark()).toBe(false);
  });

  it("marks each change that gives a body in a finish other corners, and nothing else", () => {
    const el = mountElement();
    const mark = () => el.getAttribute("data-phone-sim-reshaped");
    el.preset = "iphone-duo";
    el.finish = "black";
    expect(mark()).toBeNull();
    el.fold = 0;
    expect(mark()).toBe("a");
    el.time = "10:10";
    expect(mark()).toBe("a");
    el.preset = "android";
    expect(mark()).toBe("b");
    // A turn of a phone with four like corners, and another finish, are no other shape.
    el.orientation = "landscape";
    expect(mark()).toBeNull();
    el.finish = "silver";
    expect(mark()).toBeNull();
    el.preset = "iphone-duo";
    el.finish = undefined;
    expect(mark()).toBeNull();
  });

  it("a listener that changes the frame has the last word", () => {
    const el = mountElement();
    el.addEventListener("phone-sim-change", () => {
      el.orientation = "portrait";
    });
    el.orientation = "landscape";
    expect(el.getAttribute("data-phone-sim-orientation")).toBe("portrait");
  });

  it("an entry linked to the frame gives its weight and pose, and reads what the frame draws", () => {
    const el = mountElement();
    const heard = listen();
    linkFrame(el, { weight: "3d", pose: { yaw: 10, pitch: 0 } });
    expect(el.getAttribute("data-phone-sim-weight")).toBe("3d");
    linkFrame(el, { weight: "3d", pose: { yaw: 10, pitch: 0 } });
    expect(heard).toEqual([{ preset: "iphone", orientation: "portrait", fold: 180, pose: { yaw: 10, pitch: 0 }, weight: "3d", ...IPHONE }]);
    // The frame drawing itself again doesn't take the weight back.
    el.finish = "sage";
    el.active = false;
    el.active = true;
    expect(el.getAttribute("data-phone-sim-weight")).toBe("3d");
    expect(frameStateOf(el)?.options.finish).toBe("sage");
    expect(frameStateOf(el)?.geometry?.band?.finish.id).toBe("sage");
    expect([el.style.getPropertyValue("--phone-sim-metal"), el.style.getPropertyValue("--phone-sim-back")]).toEqual(["#a4b38c", "#a3b28f"]);
    // The preset as an object, whether it was given as one or by its id: what only the 3D body needs comes along.
    expect(frameStateOf(el)?.preset).toBe(DEVICE_PRESETS.iphone);
    const body3d = { depth: 40, lens: [1, 2, 3] };
    el.preset = defineDevicePreset({ id: "own", width: 300, height: 600, body3d });
    expect(frameStateOf(el)?.preset.body3d).toBe(body3d);
    linkFrame(el, null);
    expect(el.getAttribute("data-phone-sim-weight")).toBe("light");
    expect(heard.at(-1)).toMatchObject({ weight: "light", pose: null });
    el.remove();
    expect(frameStateOf(el)).toBeNull();
  });
});

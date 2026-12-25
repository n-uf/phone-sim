/** One SVG shape: its element name and attributes, in the order they are written. */
export interface PhoneIconShape {
  readonly tag: "rect" | "path" | "circle";
  readonly attrs: Readonly<Record<string, string>>;
}

/** One status bar icon: its size, view box, the paint on its `<svg>` element, and its shapes. */
export interface PhoneIcon {
  readonly width: number;
  readonly height: number;
  readonly viewBox: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly shapes: readonly PhoneIconShape[];
}

/** The status bar's clock text. Fixed so server and client render the same markup; pass `time` to change it. */
export const DEFAULT_PHONE_TIME = "9:41";

const ICONS: Readonly<Record<"signal" | "wifi" | "battery" | "ring", PhoneIcon>> = {
  signal: {
    width: 17,
    height: 11,
    viewBox: "0 0 17 11",
    attrs: { fill: "currentColor" },
    shapes: [
      { tag: "rect", attrs: { x: "0", y: "7", width: "3", height: "4", rx: "0.8" } },
      { tag: "rect", attrs: { x: "4.6", y: "5", width: "3", height: "6", rx: "0.8" } },
      { tag: "rect", attrs: { x: "9.2", y: "2.5", width: "3", height: "8.5", rx: "0.8" } },
      { tag: "rect", attrs: { x: "13.8", y: "0", width: "3", height: "11", rx: "0.8" } },
    ],
  },
  wifi: {
    width: 16,
    height: 12,
    viewBox: "0 0 16 12",
    attrs: { fill: "none", stroke: "currentColor" },
    shapes: [
      { tag: "path", attrs: { d: "M1.2 4.3A9.7 9.7 0 0 1 14.8 4.3M3.7 6.9A6.1 6.1 0 0 1 12.3 6.9", "stroke-width": "1.7", "stroke-linecap": "round" } },
      { tag: "circle", attrs: { cx: "8", cy: "9.8", r: "1.5", fill: "currentColor", stroke: "none" } },
    ],
  },
  battery: {
    width: 26,
    height: 12,
    viewBox: "0 0 26 12",
    attrs: { fill: "currentColor" },
    shapes: [
      { tag: "rect", attrs: { x: "0.5", y: "0.5", width: "22", height: "11", rx: "3.2", fill: "none", stroke: "currentColor", "stroke-opacity": "0.45" } },
      { tag: "rect", attrs: { x: "2", y: "2", width: "19", height: "8", rx: "2" } },
      { tag: "path", attrs: { d: "M24 4V8C24.9 7.7 25.4 6.9 25.4 6S24.9 4.3 24 4Z", "fill-opacity": "0.5" } },
    ],
  },
  // All three in one: the battery as a ring, Wi-Fi in it, the signal as four dots in its gap.
  ring: {
    width: 40,
    height: 40,
    viewBox: "0 0 40 40",
    attrs: { fill: "none", stroke: "currentColor", "stroke-linecap": "round" },
    shapes: [
      { tag: "path", attrs: { d: "M5.7 28.7A16.8 16.8 0 1 1 34.3 28.7", "stroke-width": "3" } },
      { tag: "path", attrs: { d: "M13.2 17.7A9.7 9.7 0 0 1 26.8 17.7M15.7 20.8A6.1 6.1 0 0 1 24.3 20.8M20 24.4V24.4", "stroke-width": "2.8" } },
      { tag: "path", attrs: { d: "M11.2 34.2V34.2M17 36.5V36.5M23 36.5V36.5M28.8 34.2V34.2", "stroke-width": "3.6" } },
    ],
  },
};

/** The status bar's icons, drawn in `currentColor`: signal, Wi-Fi and battery, and the ring that stands for all three at a phone's side. */
export const PHONE_ICONS: Readonly<Record<"signal" | "wifi" | "battery" | "ring", PhoneIcon>> = Object.freeze(ICONS);

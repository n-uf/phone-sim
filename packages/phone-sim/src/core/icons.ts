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

const ICONS: Readonly<Record<"signal" | "wifi" | "battery", PhoneIcon>> = {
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
};

/** The status bar's three icons (signal, Wi-Fi, battery), drawn in `currentColor`. */
export const PHONE_ICONS: Readonly<Record<"signal" | "wifi" | "battery", PhoneIcon>> = Object.freeze(ICONS);

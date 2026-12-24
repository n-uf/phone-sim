// The site's colours: one hue, cut into nine steps from a lit wall down to near black. The dark steps keep their chroma,
// so they stay a colour and never turn grey. src/styles/tokens.css holds the result for the site's own hue, and
// scripts/colour.test.mjs keeps the two in step.

/**
 * An OKLCH colour as #rrggbb, each channel cut off where sRGB ends.
 * @param {number} lightness 0 to 1
 * @param {number} chroma
 * @param {number} hue degrees
 */
export function hex(lightness, chroma, hue) {
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const channel = (/** @type {number} */ v) => {
    const encoded = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.round(255 * Math.min(1, Math.max(0, encoded)))
      .toString(16)
      .padStart(2, "0");
  };
  return `#${linear.map(channel).join("")}`;
}

/**
 * The nine roles of one hue. `chroma` scales how strong the colour is; 0 gives a neutral black room.
 * @param {{ hue: number, chroma: number }} colour
 */
export function room({ hue, chroma }) {
  const step = (/** @type {number} */ lightness, /** @type {number} */ c, neutral = lightness) => hex(chroma === 0 ? neutral : lightness, c * chroma, hue);
  const soft = step(0.8, 0.06);
  // Words stand on the lit wall, and a green or blue one is brighter than a red one of the same lightness.
  let light = 0.43;
  while (contrast(soft, step(light, 0.15, 0.27)) < 4.55) light -= 0.005;
  return {
    /** the wall where the lamp hits it */
    lit: step(light, 0.15, 0.27),
    wall: step(0.25, 0.1, 0.12),
    /** the darkest step: the far corners, and text on white */
    deep: step(0.135, 0.055, 0),
    /** the dark pages' ground */
    panel: step(0.2, 0.08, 0.16),
    line: step(0.4, 0.09),
    /** the lightest step: text on the dark ones, hairlines on white */
    tint: step(0.92, 0.045),
    soft,
    /** the accent on dark, and on white */
    vivid: step(0.74, 0.15, 0.85),
    strong: step(0.5, 0.19, 0.3),
  };
}

/** The site's own colour, burgundy. */
export const SITE_COLOUR = room({ hue: 12, chroma: 1 });

/**
 * The WCAG contrast between two #rrggbb colours, 1 to 21.
 * @param {string} one
 * @param {string} other
 */
export function contrast(one, other) {
  const luminance = (/** @type {string} */ colour) => {
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
      const v = parseInt(colour.slice(at, at + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const a = luminance(one);
  const b = luminance(other);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

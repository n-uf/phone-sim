// The body's colours. A finish is two of them; the room it reflects is a dim one in the metal's hue. Pure; no DOM.
import { mix } from "./models.js";

export type Rgb = readonly [number, number, number];
/** The colours the shader paints with, in linear light. */
export interface Paint {
  readonly metal: Rgb;
  readonly back: Rgb;
  readonly room: Rgb;
  /** The ring's light, and how much it covers of what is under it: 1 makes it ink. */
  readonly glow: Rgb;
  readonly cover: number;
}

/** How bright the room is. */
const LIGHT = 0.062;
/** An sRGB colour, each part from 0 to 255, in linear light. */
export const linear = (colour: Rgb): Rgb =>
  colour.map((part) => {
    const v = part / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as unknown as Rgb;

/** The paint of a finish's metal and back and of the ring. */
export function paintOf(metalColour: Rgb, back: Rgb, ring: Rgb, cover = 0.3): Paint {
  const metal = linear(metalColour);
  const light = Math.max(metal[0] * 0.2126 + metal[1] * 0.7152 + metal[2] * 0.0722, 0.001);
  return { metal, back: linear(back), glow: linear(ring), cover, room: mix(metal, [light, light, light], 0.1).map((v) => (v * LIGHT) / light) as unknown as Rgb };
}

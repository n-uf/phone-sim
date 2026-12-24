// The choices of the 3D page's demo, and the line that does the same. Tested by scripts/demo-flash.test.mjs.

/** @type {readonly (readonly [string, string])[]} */
export const POSES = Object.freeze([["front", "The front"], ["angle", "An angle"], ["side", "The side"], ["back", "The back"]]);

/** How bright the flash is: 0 to 1. @type {readonly (readonly [string, string])[]} */
export const FLASHES = Object.freeze([["0", "Off"], ["0.35", "Soft"], ["1", "Full"]]);

/** @type {{ readonly pose: string, readonly torch: string }} */
export const START = Object.freeze({ pose: "angle", torch: "0" });

/** @param {{ readonly pose: string, readonly torch: string }} chosen */
export const setSnippet = ({ pose, torch }) => `phone3d.set({ pose: "${pose}", torch: ${torch} });`;

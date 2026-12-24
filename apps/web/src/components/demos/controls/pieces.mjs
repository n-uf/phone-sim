// The five controls of the docs page and the lines that make each. The page runs the same calls (./controls-client.ts).

/** @typedef {"postures" | "ring" | "tilt" | "fold" | "switch"} PieceId */

/** @type {readonly { readonly id: PieceId, readonly label: string, readonly snippet: string }[]} */
export const PIECES = Object.freeze([
  {
    id: "postures",
    label: "Positions",
    snippet: `import {
  posturePicker,
  posturesFor,
} from "@n-uf/phone-sim/controls";

const words = {
  front: "Front",
  angle: "Upright",
  landscape: "On its side",
  layers: "Layers",
};
const items = posturesFor("iphone-18-pro", "3d").map((way) => ({
  ...way,
  label: words[way.id],
}));

posturePicker(document.querySelector("#postures"), {
  items,
  value: "angle",
  onPick(id) {
    const way = items.find((item) => item.id === id);
    phone.orientation = way.orientation;
    phone3d.set({ pose: way.pose, exploded: way.exploded });
  },
});`,
  },
  {
    id: "ring",
    label: "Ring",
    snippet: `import { ringGrip } from "@n-uf/phone-sim/controls";

// For a body that has its ring: { ring: true }
ringGrip(phone, phone3d, {
  label: "Turn the phone",
  words: { front: "Front", side: "Side", back: "Back" },
});`,
  },
  {
    id: "tilt",
    label: "Tilt",
    snippet: `import { tiltArc } from "@n-uf/phone-sim/controls";

tiltArc(document.querySelector("#tilt"), phone3d, {
  label: "Tilt",
});`,
  },
  {
    id: "fold",
    label: "Fold",
    snippet: `import { foldArc } from "@n-uf/phone-sim/controls";

phone.preset = "iphone-duo"; // the phone that folds

foldArc(document.querySelector("#fold"), phone, phone3d, {
  label: "Fold",
});`,
  },
  {
    id: "switch",
    label: "2D and 3D",
    snippet: `import { modelSwitch } from "@n-uf/phone-sim/controls";

modelSwitch(document.querySelector("#drawn"), {
  label: "How the phone is drawn",
  items: [
    { id: "light", label: "2D" },
    { id: "3d", label: "3D" },
  ],
  value: "3d",
  onPick: (weight) => phone3d.set({ weight }),
});`,
  },
]);

/**
 * An angle as one says it: between -180 and 180, and never "-0".
 * @param {number} degrees
 */
export const plain = (degrees) => {
  const turned = Math.round(((((degrees + 180) % 360) + 360) % 360) - 180);
  return turned === 0 ? 0 : turned;
};

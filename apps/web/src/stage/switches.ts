// The two switches in the corner of every page that has room for the stage: Desktop or Mobile, and how the phone is drawn.
// On a reading page they are all that loads; the stage comes when somebody reaches for them.
import { STAGE } from "../lib/home.mjs";
import { modelSwitch, type Control, type ModelSwitchOptions } from "./parts";
import css from "./stage-late.css?inline";
import type { Stage } from "./stage";
import { addStyle } from "./style";

export type View = "desktop" | "mobile";
export type Weight = "light" | "3d";
export interface Switches {
  readonly view: Control<ModelSwitchOptions>;
  readonly depth: Control<ModelSwitchOptions>;
}

/** A small model of the thing itself, like those of the phone; stage.css draws it. */
const model = (name: string): HTMLElement => {
  const el = document.createElement("span");
  el.className = name;
  el.append(document.createElement("i"));
  return el;
};

/** `now`: the phone is in sight, so its stage loads at once. */
export function startSwitches(now: boolean): void {
  addStyle(css);
  const box = document.querySelector("#switches") as HTMLElement;
  const [depthHost, viewHost] = box.children as unknown as [HTMLElement, HTMLElement];
  const words = STAGE.view;
  let stage: Promise<Stage> | undefined;
  const bring = (): Promise<Stage> => (stage ??= import("./stage").then(({ createStage }) => createStage({ view, depth })));

  const view = modelSwitch(viewHost, {
    label: words.label,
    items: [
      { id: "desktop", label: words.desktop, element: model("desk") },
      { id: "mobile", label: words.mobile, element: model("hand") },
    ],
    value: document.documentElement.dataset.view === "mobile" ? "mobile" : "desktop",
    onPick: (id) => void bring().then((ready) => ready.go(id as View)),
  });
  const depth = modelSwitch(depthHost, {
    label: STAGE.depth.label,
    items: [
      { id: "light", label: STAGE.depth.light },
      { id: "3d", label: STAGE.depth.body },
    ],
    value: "3d",
    onPick: (id) => void bring().then((ready) => ready.draw(id as Weight)),
  });
  void box.offsetWidth; // drawn once unseen, so they come in softly
  box.dataset.ready = "";
  if (now) void bring();
  else for (const sign of ["pointerenter", "focusin"]) viewHost.addEventListener(sign, () => void bring(), { once: true });
}

// What the controls page's demo does: the calls of ./pieces.mjs, kept in step with the page's own phone, which comes and goes.
import type { DevicePresetId, PhoneOrientation } from "@n-uf/phone-sim";
import type { Phone3D, Phone3DOptions, Phone3DState } from "@n-uf/phone-sim/3d";
import { STAGE } from "../../../lib/home.mjs";
import { foldArc, modelSwitch, postureAt, posturePicker, posturesFor, ringGrip, tiltArc, type PostureId } from "../../../stage/parts";
import { startDemo } from "../phone/boot";
import { plain, type PieceId } from "./pieces.mjs";

const [SLAB, FOLDABLE]: readonly DevicePresetId[] = ["iphone-18-pro", "iphone-duo"];

export function startControls(host: HTMLElement, form: HTMLFormElement): void {
  const frame = host.querySelector("[data-phone-sim]") as HTMLElement;
  const level = host.querySelector(".level") as HTMLElement;
  const at = (kind: string): HTMLElement => host.querySelector(`[data-phone-sim-control="${kind}"]`) as HTMLElement;
  const words = STAGE.postures.words as Readonly<Record<PostureId, string>>;

  let phone: Phone3D | null = null;
  let weight: "light" | "3d" = "3d";
  let preset = SLAB;
  let posture: PostureId = "angle";
  /** The fold arc has just folded it: it is looked at as before. */
  let folds = false;

  const drawn = (): "light" | "3d" => (phone === null ? "light" : weight);
  const ways = () => posturesFor(preset, drawn()).map((way) => ({ ...way, label: words[way.id] }));
  const way = () => ways().find(({ id }) => id === posture) ?? ways()[0];
  const look = (): Phone3DOptions => {
    if (folds) return { weight };
    const { pose, exploded } = posturesFor(preset, "3d").find(({ id }) => id === posture) ?? ways()[0];
    return { weight, pose, exploded, turnable: pose !== "front" };
  };

  /** What the level says: the body's angles, or a light frame that faces the viewer, folded as it is or as `fold` says. */
  const read = (state?: Partial<Phone3DState>): void => {
    const [yaw, pitch] = [plain(state?.yaw ?? 0), plain(state?.pitch ?? 0)];
    const fold = Math.round(state?.fold ?? Number(frame.getAttribute("fold") ?? 180));
    for (const [name, value] of Object.entries({ yaw, pitch, fold })) (level.querySelector(`[data-says="${name}"]`) as HTMLElement).textContent = `${value}°`;
    const near = fold > 172 ? "open" : fold < 8 ? "closed" : "half";
    for (const one of host.querySelectorAll<HTMLElement>("[data-fold]")) one.toggleAttribute("data-now", one.dataset.fold === near);
    // The bubble goes to the side that is higher.
    const most = (v: number): string => Math.max(-1, Math.min(1, v)).toFixed(3);
    level.style.setProperty("--x", most(-yaw / 60));
    level.style.setProperty("--y", most(pitch / 30));
  };

  const demo = startDemo(host, (shown) => {
    for (const [name, value] of Object.entries(shown)) frame.setAttribute(name, String(value));
    if (drawn() === "light") read();
  }, {
    own: true,
    ownGrip: true,
    look,
    onPhone(next) {
      phone = next;
      phone?.subscribe((state) => read(state.weight === "light" ? undefined : state));
      for (const control of [ring, tilt, fold]) control.set({ phone });
      mark();
    },
  });

  const picker = posturePicker(at("postures"), {
    label: STAGE.postures.label,
    items: ways(),
    value: posture,
    onPick(id) {
      posture = id as PostureId;
      demo.hold({ orientation: way().orientation as PhoneOrientation });
      phone?.set(look());
      mark();
    },
  });
  const ring = ringGrip(frame, null, { label: STAGE.ring.label, words: STAGE.ring });
  const tilt = tiltArc(at("tilt"), null, { label: STAGE.tilt });
  const fold = foldArc(at("fold"), frame, null, {
    label: STAGE.fold,
    onFold(degrees, done) {
      if (drawn() === "light") read({ fold: degrees });
      if (!done) return;
      posture = postureAt(preset, degrees);
      folds = true;
      demo.hold({ fold: degrees });
      folds = false;
    },
  });
  const depth = modelSwitch(at("switch"), {
    label: STAGE.depth.label,
    items: [{ id: "light", label: STAGE.depth.light }, { id: "3d", label: STAGE.depth.body }],
    value: weight,
    onPick(id) {
      weight = id as typeof weight;
      // As it is held now: while the light frame was there that may have changed.
      phone?.set(look());
      if (weight === "light") read();
      mark();
    },
  });
  /** What can be used now, and what is in use. */
  const mark = (): void => {
    const { id, nearest, disabled } = way();
    picker.set({ items: ways(), value: disabled ? nearest : id });
    host.toggleAttribute("data-apart", id === "layers" && drawn() === "3d");
    host.toggleAttribute("data-flat", drawn() === "light");
    for (const control of [ring, tilt]) control.set({ disabled: drawn() === "light" || id === "front" });
    depth.set({
      items: [{ id: "light", label: STAGE.depth.light }, { id: "3d", label: STAGE.depth.body, disabled: phone === null }],
      value: drawn(),
    });
  };
  // The words on the ring keep the size of the page's own.
  const place = host.querySelector(".dp-place") as HTMLElement;
  place.addEventListener("transitionend", (event) => event.target === place && ring.set({}));
  new ResizeObserver(() => ring.set({})).observe(host);
  mark();

  const choose = (): void => {
    const piece = new FormData(form).get("piece") as PieceId;
    host.dataset.piece = piece;
    const next = piece === "fold" ? FOLDABLE : SLAB;
    // A phone that faces the viewer is fixed: there is nothing to turn or to tilt then.
    const fixed = posture === "front" && (piece === "ring" || piece === "tilt");
    if (next === preset && !fixed) return;
    preset = next;
    posture = next === FOLDABLE ? "half" : "angle";
    demo.hold({ preset, orientation: "portrait", fold: way().fold });
    phone?.set(look());
    mark();
  };
  choose(); // the browser may have kept another choice
  form.addEventListener("change", choose);
  form.addEventListener("submit", (event) => event.preventDefault());
}

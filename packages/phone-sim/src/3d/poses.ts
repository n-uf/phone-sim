// How one looks at the phone, and the ways to hold a foldable. Pure; no DOM.

/** `"angle"` is a three-quarter view that suits how the phone is held. */
export type PhonePose = "front" | "angle" | "side" | "back";

/** A view of your own, in degrees: `yaw` turns the phone to the right, `pitch` tips its top away. */
export interface PhoneAngles {
  readonly yaw: number;
  readonly pitch: number;
}

/** A way to hold a foldable: `fold` and `orientation` for the frame, `pose` for {@link attachPhone3D}. */
export interface PhonePosture {
  readonly fold: number;
  readonly orientation: "portrait" | "landscape" | "landscape-secondary";
  readonly pose: PhoneAngles;
}
export type PhonePostureId = "open" | "upright" | "half" | "laptop" | "standing" | "closed";

const posture = (fold: number, orientation: PhonePosture["orientation"], yaw: number, pitch: number): PhonePosture => ({ fold, orientation, pose: { yaw, pitch } });

export const PHONE_POSTURES: Readonly<Record<PhonePostureId, PhonePosture>> = {
  open: posture(180, "portrait", -14, 7),
  upright: posture(180, "landscape", -16, 6),
  half: posture(122, "portrait", -9, 7),
  laptop: posture(104, "landscape", 20, -9),
  standing: posture(56, "landscape-secondary", 27, -7),
  closed: posture(0, "portrait", -26, 6),
};

/** The pitch a phone levels out at after it was turned by hand. */
export const LEVEL = 4;

const VIEWS: Readonly<Record<string, readonly [yaw: number, pitch: number] | undefined>> = { front: [0, 0], side: [-74, 5], back: [-153, 7] };

/** The degrees of a pose, for a phone lying on its side or not; `fold` is `null` for one that doesn't fold. */
export function anglesOf(pose: PhonePose | PhoneAngles, side: boolean, fold: number | null): PhoneAngles {
  if (typeof pose === "object") return pose;
  const [yaw, pitch] = VIEWS[pose] ?? (side ? [16, 9] : [-32, 6]);
  if (fold === null || pose in VIEWS) return { yaw, pitch };
  const lying = side ? 1 : 0;
  // In the order above: open and upright, half and laptop, standing and closed.
  return Object.values(PHONE_POSTURES)[fold > 172 ? lying : fold < 90 ? 5 - lying : 2 + lying].pose;
}

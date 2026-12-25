// `defineDevicePreset`: a preset of your own, checked. The built-in ones are plain data that the tests put through it, so
// a frame that takes none of your own doesn't carry the checks.
import { defaultTrackWidth, takenBy } from "./presets.js";
import type { DevicePreset, PhoneBody, PhoneBody3D, PhoneButton, PhoneCover, PhoneCutout, PhoneEdge, PhoneHomeIndicator, PhoneLandscape, PhoneRail } from "./types.js";

/** A preset as {@link defineDevicePreset} takes it: the frame's size, the rest optional. */
export interface DevicePresetInput {
  readonly id: string;
  readonly label?: string;
  readonly width: number;
  readonly height: number;
  /** Default `min(width, height) / 10`. */
  readonly cornerRadius?: number;
  /** Default `1`. */
  readonly bezelWidth?: number;
  /** Default `2`. */
  readonly insetPadding?: number;
  /** Default `44`; with a `rail` `72`, and `68` at least. */
  readonly statusBarHeight?: number;
  /** Default: the widest track that leaves room for the cutout, at most 120. */
  readonly trackWidth?: number;
  /** The status bar down the right side instead of along the top. Default: along the top. */
  readonly rail?: PhoneRail;
  /** Default `{ kind: "none" }`. */
  readonly cutout?: PhoneCutout;
  /** Default `null`. */
  readonly homeIndicator?: PhoneHomeIndicator | null;
  /** Default: an even band around the screen (`resolvePhoneBody`). */
  readonly body?: PhoneBody;
  /** What only `./3d` needs. Kept as it is. */
  readonly body3d?: PhoneBody3D;
  /** Default: a status bar, and a margin on the cutout's side only. */
  readonly landscape?: PhoneLandscape;
}

const fail = (message: string): never => {
  throw new RangeError(`Device preset: ${message}`);
};

const positive = (name: string, value: number): number => (Number.isFinite(value) && value > 0 ? value : fail(`${name} must be a finite number above 0 (got ${value}).`));
const nonNegative = (name: string, value: number): number => (Number.isFinite(value) && value >= 0 ? value : fail(`${name} must be a finite number of 0 or more (got ${value}).`));

/**
 * The lengths of `source` that `spec` names, checked and copied into a new object: `+` marks one that must be above 0,
 * `?` one that may be missing.
 */
function lengths<T extends object>(name: string, source: T, spec: string): T {
  const out: Record<string, number> = {};
  for (const word of spec.split(" ")) {
    const key = word.replace(/\W/g, "");
    const value = (source as Record<string, number | undefined>)[key];
    if (value !== undefined || !word.includes("?")) out[key] = (word.includes("+") ? positive : nonNegative)(`${name}.${key}`, value as number);
  }
  return out as T;
}

const checkCutout = (name: string, source: PhoneCutout, width: number, height: number): PhoneCutout => {
  const { kind } = source;
  if (kind === "none") return Object.freeze({ kind });
  const cutout = { ...lengths(name, source, "width+ height+ offset radius right?"), kind };
  if (cutout.offset + cutout.height > height || takenBy(cutout) > width) fail(`the ${name} runs past the frame.`);
  return Object.freeze(cutout);
};

/** How far the ring reaches in from the edge: its middle is 48 px from it. */
const RING_REACH = 68;
/** The status bar's height on such a phone held on its side, where the time and the ring are at the end of the top. */
const RAIL_BAR_HEIGHT = 72;

/** What the frame draws there reaches from 8 px above the middle of the time to 58 px below it. */
const checkRail = (name: string, source: PhoneRail | undefined, width: number, height: number): { readonly rail?: PhoneRail } => {
  if (source === undefined) return {};
  const rail = lengths(name, source, "width+ top+");
  if (rail.width < RING_REACH || rail.width >= width / 2) fail(`the ${name} must be ${RING_REACH} px wide or more, and less than half of the frame.`);
  if (rail.top < 8 || rail.top + 58 > height) fail(`the ${name} runs past the frame.`);
  return { rail: Object.freeze(rail) };
};

const checkCover = (source: PhoneCover): PhoneCover => {
  const cover = lengths("cover", source, "width+ height+ cornerRadius? hingeRadius? statusBarHeight+?");
  return Object.freeze({ ...cover, ...checkRail("cover.rail", source.rail, cover.width, cover.height), cutout: checkCutout("cover.cutout", source.cutout, cover.width, cover.height) });
};

const checkBody = (source: PhoneBody, screenWidth: number, screenHeight: number): PhoneBody => {
  const body = lengths("body", source, "width+ height+ cornerRadius");
  if (body.width <= screenWidth || body.height <= screenHeight) fail("the body must be larger than its screen.");
  const buttons = source.buttons?.map((button): PhoneButton => {
    const { id, edge } = button;
    const { offset, length } = lengths("button", button, "offset length+");
    if (offset + length > (edge === "left" || edge === "right" ? body.height : body.width)) fail(`the button "${id}" runs past the body.`);
    return Object.freeze({ id, edge, offset, length });
  });
  const has = (edge: PhoneEdge): boolean | undefined => buttons?.some((button) => button.edge === edge);
  if ((has("left") && has("top")) || (has("right") && has("bottom"))) fail("buttons go on the left or the top, and on the right or the bottom.");
  return Object.freeze({ ...body, ...(buttons && { buttons: Object.freeze(buttons) }), ...(source.cover && { cover: checkCover(source.cover) }) });
};

/**
 * A device preset from its parts, with defaults filled in and every length checked: finite, not negative, the two
 * status tracks plus the cutout fit inside the frame's portrait width, and a body is larger than its screen. Throws a
 * `RangeError` otherwise.
 */
export function defineDevicePreset(input: DevicePresetInput): DevicePreset {
  if (typeof input.id !== "string" || input.id.length === 0) fail("id must be a non-empty string.");
  const width = positive("width", input.width);
  const height = positive("height", input.height);
  const bezelWidth = nonNegative("bezelWidth", input.bezelWidth ?? 1);
  const insetPadding = nonNegative("insetPadding", input.insetPadding ?? 2);
  const cornerRadius = nonNegative("cornerRadius", input.cornerRadius ?? Math.round(Math.min(width, height) / 10));
  const statusBarHeight = positive("statusBarHeight", input.statusBarHeight ?? (input.rail === undefined ? 44 : RAIL_BAR_HEIGHT));
  if (input.rail !== undefined && statusBarHeight < RING_REACH) fail(`with a rail statusBarHeight must be ${RING_REACH} px or more: the time and the ring are at the top once the phone is turned.`);
  const cutout = checkCutout("cutout", input.cutout ?? { kind: "none" }, width, height);
  const inner = width - 2 * (bezelWidth + insetPadding);
  const trackWidth = nonNegative("trackWidth", input.trackWidth ?? defaultTrackWidth(cutout, inner));
  if (2 * trackWidth + takenBy(cutout) > inner) fail(`two tracks of ${trackWidth} px and a cutout of ${takenBy(cutout)} px do not fit in ${inner} px.`);
  const { homeIndicator: home, body, body3d, landscape } = input;
  if (body3d !== undefined) lengths("body3d", body3d, "depth+?");
  if (landscape !== undefined && (typeof landscape.statusBar !== "boolean" || !["both", "cutout-side"].includes(landscape.insets))) {
    fail('landscape must be { statusBar: boolean, insets: "both" | "cutout-side" }.');
  }
  return Object.freeze({
    id: input.id,
    label: input.label ?? input.id,
    width,
    height,
    cornerRadius,
    bezelWidth,
    insetPadding,
    statusBarHeight,
    trackWidth,
    ...checkRail("rail", input.rail, width, height),
    cutout,
    homeIndicator: home == null ? null : Object.freeze(lengths("homeIndicator", home, "width+ height+ offset space? coverSpace?")),
    ...(body && { body: checkBody(body, width, height) }),
    ...(body3d && { body3d }),
    ...(landscape && { landscape: Object.freeze({ statusBar: landscape.statusBar, insets: landscape.insets }) }),
  });
}

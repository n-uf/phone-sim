import { renderChromeHtml } from "../core/chrome.js";
import { defineDevicePreset } from "../core/presets.js";
import { PHONE_STYLE_VAR_NAMES } from "../core/geometry.js";
import type { DevicePreset, DevicePresetId, MouseSwipeThresholds, PhoneFit, PhoneOrientation, PhoneSurface, SwipeAxis } from "../core/types.js";
import type { MouseSwipeSink } from "../dom/attach.js";
import type { MouseSwipeExclusions } from "../dom/exclusions.js";
import { createFrameController, type FrameController } from "../internal/frame.js";
import { HOME_INDICATOR_ATTRS, STATUS_BAR_ATTRS, resolvePhoneView, type PhoneSimOptions, type PhoneSimOverscroll } from "../internal/view.js";

/** On a server there is no `HTMLElement`: the module still loads, and defines nothing. */
const Base: typeof HTMLElement = typeof HTMLElement === "undefined" ? (class {} as unknown as typeof HTMLElement) : HTMLElement;

const ROOT_ATTRS = ["data-phone-sim", "data-phone-sim-preset", "data-phone-sim-orientation", "data-phone-sim-surface", "data-phone-sim-fit"] as const;
const UPGRADED = ["active", "preset", "orientation", "fit", "surface", "time", "statusBar", "homeIndicator", "interactive", "sink", "axis", "thresholds", "exclusions", "overscroll"] as const;

/** `"false"` is false, any other value true, no attribute the default. */
const parseBool = (value: string | null, fallback: boolean | undefined): boolean | undefined => (value === null ? fallback : value.trim() !== "false");

const parseJson = <T>(value: string | null): T | undefined => {
  if (value === null || value.trim() === "") return undefined;
  try {
    return JSON.parse(value) as T;
  } catch {
    return undefined;
  }
};

/** The serializable fields of `exclusions` from its attribute's JSON; anything else, or a wrong type, is dropped. */
function parseExclusions(value: string | null): MouseSwipeExclusions | undefined {
  const raw = parseJson<Record<string, unknown>>(value);
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: { -readonly [K in keyof MouseSwipeExclusions]: MouseSwipeExclusions[K] } = {};
  if (typeof raw.selector === "string") out.selector = raw.selector;
  if (typeof raw.includeDefaults === "boolean") out.includeDefaults = raw.includeDefaults;
  if (Array.isArray(raw.keepAttributes) && raw.keepAttributes.every((name) => typeof name === "string")) out.keepAttributes = raw.keepAttributes as string[];
  if (typeof raw.excludeAxisScrollers === "boolean") out.excludeAxisScrollers = raw.excludeAxisScrollers;
  if (typeof raw.excludeScrollbarGutters === "boolean") out.excludeScrollbarGutters = raw.excludeScrollbarGutters;
  return Object.keys(out).length > 0 ? out : undefined;
}

/** The property a changed attribute takes back over from: setting the attribute again makes it count. */
type Override = "preset" | "overscroll" | "thresholds" | "exclusions";

const ownChild = (host: Element, attribute: string): HTMLElement | null => {
  for (const child of Array.from(host.children)) if (child.hasAttribute(attribute)) return child as HTMLElement;
  return null;
};

/**
 * `<phone-sim>`: the phone frame as a custom element, in the light DOM (no shadow root), so selectors, `contains`
 * and `parentElement` walks reach its children as on any element.
 *
 * Its children are the screen's content; a child with `slot="header"` sits under the status bar. It adds the status bar
 * at the start and the home indicator at the end, and orders them with CSS `order`; it never moves its children.
 * Markup rendered on a server (the Astro component) is kept in place. Attributes: `active`, `preset`, `orientation`,
 * `fit`, `surface`, `time`, `status-bar`, `home-indicator`, `interactive`, `axis`, `exclude-selector`, `overscroll`,
 * `thresholds` (JSON), `exclusions` (JSON, every field but `shouldExclude`); boolean ones take `"true"` / `"false"`.
 * `sink`, `exclusions` (with `shouldExclude`) and object presets are properties. A property set from script
 * (`preset`, `overscroll`, `thresholds`, `exclusions`) wins over its attribute until that attribute is set again.
 */
export class PhoneSimElement extends Base {
  static readonly observedAttributes: readonly string[] = [
    "active",
    "preset",
    "orientation",
    "fit",
    "surface",
    "time",
    "status-bar",
    "home-indicator",
    "interactive",
    "axis",
    "exclude-selector",
    "overscroll",
    "thresholds",
    "exclusions",
  ];

  #sink: MouseSwipeSink | null = null;
  #preset: DevicePreset | null = null;
  #thresholds: MouseSwipeThresholds | undefined = undefined;
  #exclusions: MouseSwipeExclusions | undefined = undefined;
  #overscroll: PhoneSimOverscroll | undefined = undefined;
  #controller: FrameController | null = null;
  #parsed: { readonly source: string; readonly preset: DevicePreset | null } | null = null;

  #bool(name: string, fallback: boolean | undefined): boolean | undefined {
    return parseBool(this.getAttribute(name), fallback);
  }
  #setBool(name: string, value: boolean | undefined): void {
    if (value === undefined) this.removeAttribute(name);
    else this.setAttribute(name, value ? "true" : "false");
  }
  #setString(name: string, value: string | undefined | null): void {
    if (value == null) this.removeAttribute(name);
    else this.setAttribute(name, value);
  }

  /** Draw the frame. Default `true`. */
  get active(): boolean {
    return this.#bool("active", true) ?? true;
  }
  set active(value: boolean) {
    this.#setBool("active", value);
  }

  /** A built-in preset id (attribute) or a custom preset (property, or JSON in the attribute). Default `"iphone"`. */
  get preset(): DevicePresetId | DevicePreset {
    if (this.#preset !== null) return this.#preset;
    const source = this.getAttribute("preset");
    if (source === null || source.trim() === "") return "iphone";
    if (!source.trim().startsWith("{")) return source as DevicePresetId;
    if (this.#parsed?.source !== source) {
      let preset: DevicePreset | null;
      try {
        preset = defineDevicePreset(JSON.parse(source));
      } catch {
        preset = null;
      }
      this.#parsed = { source, preset };
    }
    return this.#parsed.preset ?? "iphone";
  }
  set preset(value: DevicePresetId | DevicePreset) {
    if (value != null && typeof value === "object") {
      this.#preset = value;
      this.#sync();
    } else {
      this.#preset = null;
      this.#setString("preset", value);
    }
  }

  get orientation(): PhoneOrientation {
    return this.getAttribute("orientation") === "landscape" ? "landscape" : "portrait";
  }
  set orientation(value: PhoneOrientation) {
    this.#setString("orientation", value);
  }

  get fit(): PhoneFit {
    const value = this.getAttribute("fit");
    return value === "scale" || value === "none" ? value : "contain";
  }
  set fit(value: PhoneFit) {
    this.#setString("fit", value);
  }

  get surface(): PhoneSurface {
    const value = this.getAttribute("surface");
    return value === "light" || value === "dark" ? value : "auto";
  }
  set surface(value: PhoneSurface) {
    this.#setString("surface", value);
  }

  /** The status bar's clock. Default `"9:41"`. */
  get time(): string | undefined {
    return this.getAttribute("time") ?? undefined;
  }
  set time(value: string | undefined) {
    this.#setString("time", value);
  }

  get statusBar(): boolean {
    return this.#bool("status-bar", true) ?? true;
  }
  set statusBar(value: boolean) {
    this.#setBool("status-bar", value);
  }

  /** Default: the preset's. */
  get homeIndicator(): boolean | undefined {
    return this.#bool("home-indicator", undefined);
  }
  set homeIndicator(value: boolean | undefined) {
    this.#setBool("home-indicator", value);
  }

  get interactive(): boolean {
    return this.#bool("interactive", true) ?? true;
  }
  set interactive(value: boolean) {
    this.#setBool("interactive", value);
  }

  get axis(): SwipeAxis {
    return this.getAttribute("axis") === "y" ? "y" : "x";
  }
  set axis(value: SwipeAxis) {
    this.#setString("axis", value);
  }

  /** Where mouse swipes go. The mouse swipe attaches only while `active && interactive && sink != null`. */
  get sink(): MouseSwipeSink | null {
    return this.#sink;
  }
  set sink(value: MouseSwipeSink | null | undefined) {
    this.#sink = value ?? null;
    this.#sync();
  }

  get thresholds(): MouseSwipeThresholds | undefined {
    return this.#thresholds ?? parseJson<MouseSwipeThresholds>(this.getAttribute("thresholds"));
  }
  set thresholds(value: MouseSwipeThresholds | undefined) {
    this.#thresholds = value;
    this.#sync();
  }

  /**
   * The exclusions: the `exclusions` attribute (JSON), field by field under the property's, and the
   * `exclude-selector` attribute added to their selector.
   */
  get exclusions(): MouseSwipeExclusions | undefined {
    const fromAttribute = parseExclusions(this.getAttribute("exclusions"));
    const merged = fromAttribute === undefined ? this.#exclusions : { ...fromAttribute, ...this.#exclusions };
    const extra = this.getAttribute("exclude-selector")?.trim();
    if (!extra) return merged;
    const own = merged?.selector?.trim();
    return { ...merged, selector: own ? `${own}, ${extra}` : extra };
  }
  set exclusions(value: MouseSwipeExclusions | undefined) {
    this.#exclusions = value;
    this.#sync();
  }

  /** `"x"`, `"y"`, `"both"`, `"none"`, or `true` (the axis) / `false` (none). Omitted, the lock is `"x"`. */
  get overscroll(): PhoneSimOverscroll | undefined {
    if (this.#overscroll !== undefined) return this.#overscroll;
    const value = this.getAttribute("overscroll");
    if (value === "x" || value === "y" || value === "both" || value === "none") return value;
    return value === null ? undefined : value.trim() !== "false";
  }
  set overscroll(value: PhoneSimOverscroll | undefined) {
    this.#overscroll = typeof value === "boolean" ? value : undefined;
    if (typeof value === "string") this.setAttribute("overscroll", value);
    else this.#sync();
  }

  /** The options the frame is drawn with now. */
  get options(): PhoneSimOptions {
    const own = this.exclusions;
    const header = (element: Element): boolean => element.parentElement === this && element.getAttribute("slot") === "header";
    return {
      active: this.active,
      preset: this.preset,
      orientation: this.orientation,
      fit: this.fit,
      surface: this.surface,
      time: this.time,
      statusBar: this.statusBar,
      homeIndicator: this.homeIndicator,
      interactive: this.interactive,
      sink: this.#sink,
      axis: this.axis,
      thresholds: this.thresholds,
      overscroll: this.overscroll,
      exclusions: { ...own, shouldExclude: (element, event) => header(element) || own?.shouldExclude?.(element, event) === true },
    };
  }

  connectedCallback(): void {
    // Properties set before the element was defined shadow the accessors: move them onto them.
    for (const name of UPGRADED) {
      if (Object.prototype.hasOwnProperty.call(this, name)) {
        const value = (this as Record<string, unknown>)[name];
        delete (this as Record<string, unknown>)[name];
        (this as Record<string, unknown>)[name] = value;
      }
    }
    this.#controller ??= createFrameController(this);
    this.#sync();
  }

  disconnectedCallback(): void {
    // Let go of before it is destroyed: the swipe's teardown cancel may put the element back in the page, and the
    // controller its `connectedCallback` makes then is the one kept.
    const controller = this.#controller;
    this.#controller = null;
    controller?.destroy();
  }

  attributeChangedCallback(name: string): void {
    // A newly set attribute takes over from the property set before it.
    this.#dropOverride(name);
    this.#sync();
  }

  #dropOverride(name: string): void {
    switch (name as Override) {
      case "preset":
        this.#preset = null;
        break;
      case "overscroll":
        this.#overscroll = undefined;
        break;
      case "thresholds":
        this.#thresholds = undefined;
        break;
      case "exclusions":
        this.#exclusions = undefined;
        break;
    }
  }

  #sync(): void {
    if (!this.isConnected || this.#controller === null) return;
    const options = this.options;
    this.#render(options);
    // Read again after rendering. A sync made inside this update (from a teardown cancel) runs a later update, which
    // the controller lets have the last word.
    const controller = this.#controller;
    if (!this.isConnected || controller === null) return;
    controller.update(options);
  }

  #render(options: PhoneSimOptions): void {
    const view = resolvePhoneView(options);
    for (const name of ROOT_ATTRS) {
      const value = view.rootAttrs[name];
      if (value === undefined) this.removeAttribute(name);
      else if (this.getAttribute(name) !== value) this.setAttribute(name, value);
    }
    const vars = view.styleVars as Readonly<Record<string, string>>;
    for (const name of PHONE_STYLE_VAR_NAMES) {
      const value = vars[name];
      if (value === undefined) {
        if (this.style.getPropertyValue(name) !== "") this.style.removeProperty(name);
      } else if (this.style.getPropertyValue(name).trim() !== value) this.style.setProperty(name, value);
    }

    let bar = ownChild(this, "data-phone-sim-status-bar");
    if (view.statusBar === null) bar?.remove();
    else {
      if (bar === null) {
        bar = this.ownerDocument.createElement("div");
        for (const [name, value] of Object.entries(STATUS_BAR_ATTRS)) bar.setAttribute(name, value);
        this.prepend(bar);
      }
      // A server-rendered bar with the same content is kept as it is.
      if (bar.innerHTML !== view.statusBarHtml) bar.innerHTML = renderChromeHtml(view.statusBar);
    }

    let home = ownChild(this, "data-phone-sim-home-indicator");
    if (!view.homeIndicator) home?.remove();
    else if (home === null) {
      home = this.ownerDocument.createElement("div");
      for (const [name, value] of Object.entries(HOME_INDICATOR_ATTRS)) home.setAttribute(name, value);
      this.append(home);
    }
  }
}

/**
 * Defines `<phone-sim>` (or `tagName`) once, and returns its class. Does nothing without `customElements` (on a
 * server).
 */
export function definePhoneSimElement(tagName = "phone-sim"): typeof PhoneSimElement | undefined {
  const registry = (globalThis as { customElements?: CustomElementRegistry }).customElements;
  if (registry === undefined) return undefined;
  const existing = registry.get(tagName) as typeof PhoneSimElement | undefined;
  if (existing !== undefined) return existing;
  const ctor = tagName === "phone-sim" ? PhoneSimElement : class extends PhoneSimElement {};
  registry.define(tagName, ctor);
  return ctor;
}

declare global {
  interface HTMLElementTagNameMap {
    "phone-sim": PhoneSimElement;
  }
}

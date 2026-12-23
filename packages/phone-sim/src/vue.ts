/**
 * `@n-uf/phone-sim/vue`: `<PhoneSim>` and `useMouseSwipe` for Vue 3, compiled to render functions (no `.vue` files).
 * Needs the optional peer `vue`.
 */
import {
  Fragment,
  defineComponent,
  h,
  mergeProps,
  onBeforeUnmount,
  onMounted,
  onScopeDispose,
  ref,
  toValue,
  watchEffect,
  type DefineComponent,
  type MaybeRefOrGetter,
  type PropType,
  type SlotsType,
  type VNode,
  type VNodeChild,
} from "vue";
import type { ChromeNode } from "./core/chrome.js";
import { DEFAULT_PHONE_TIME } from "./core/icons.js";
import type {
  DevicePreset,
  DevicePresetId,
  MouseSwipeThresholds,
  PhoneFinish,
  PhoneFinishId,
  PhoneFit,
  PhoneOrientation,
  PhoneSurface,
  PhoneViewportFit,
  SwipeAxis,
} from "./core/types.js";
import type { MouseSwipeSink } from "./dom/attach.js";
import type { MouseSwipeExclusions } from "./dom/exclusions.js";
import { createFrameController, type FrameController } from "./internal/frame.js";
import { bindingWants, createSwipeBinding, type MouseSwipeBinding } from "./internal/live.js";
import { HEADER_ATTRS, HOME_INDICATOR_ATTRS, STATUS_BAR_ATTRS, SYSTEM_LAYER_ATTRS, resolvePhoneView, type PhoneSimOptions, type PhoneSimOverscroll } from "./internal/view.js";

export type { PhoneSimChangeDetail, PhoneSimOptions, PhoneSimOverscroll } from "./internal/view.js";
export type { MouseSwipeSink } from "./dom/attach.js";

function toVue(node: ChromeNode | string): VNodeChild {
  if (typeof node === "string") return node;
  return h(node.tag, { ...node.attrs }, node.children.map(toVue));
}

/** Props of the Vue {@link PhoneSim}: the shared options. Slots: `default` (the screen) and `header`. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- a named props type for consumers to extend.
export interface PhoneSimVueProps extends PhoneSimOptions {}

/**
 * The phone frame. One root `<div>` in every state, with six fixed child slots (status bar, header, a keyed fragment
 * holding the default slot, home indicator, system layer, cutout), so toggling `active` never remounts the default slot's content. Server
 * rendering reads no browser globals and shows the time `"9:41"` unless `time` is set. Attributes and `class` / `style`
 * go on the root.
 *
 * Typed as `DefineComponent<PhoneSimVueProps>` (one type argument), so its declaration holds on every Vue from 3.3 on,
 * not only the Vue it was built with.
 */
export const PhoneSim: DefineComponent<PhoneSimVueProps> = defineComponent({
  name: "PhoneSim",
  inheritAttrs: false,
  props: {
    active: { type: Boolean, default: true },
    preset: { type: [String, Object] as PropType<DevicePresetId | DevicePreset>, default: "iphone" },
    orientation: { type: String as PropType<PhoneOrientation>, default: "portrait" },
    fit: { type: String as PropType<PhoneFit>, default: "contain" },
    surface: { type: String as PropType<PhoneSurface>, default: "auto" },
    finish: { type: [String, Object] as PropType<PhoneFinishId | PhoneFinish>, default: undefined },
    viewportFit: { type: String as PropType<PhoneViewportFit>, default: "contain" },
    fold: { type: Number, default: 180 },
    time: { type: String, default: DEFAULT_PHONE_TIME },
    statusBar: { type: [Boolean, String] as PropType<boolean | "auto">, default: "auto" },
    homeIndicator: { type: Boolean as PropType<boolean | undefined>, default: undefined },
    interactive: { type: Boolean, default: true },
    sink: { type: Object as PropType<MouseSwipeSink | null>, default: undefined },
    axis: { type: String as PropType<SwipeAxis>, default: "x" },
    thresholds: { type: Object as PropType<MouseSwipeThresholds>, default: undefined },
    exclusions: { type: Object as PropType<MouseSwipeExclusions>, default: undefined },
    overscroll: { type: [String, Boolean] as PropType<PhoneSimOverscroll>, default: undefined },
  },
  slots: Object as SlotsType<{ default?: () => VNode[]; header?: () => VNode[] }>,
  setup(props, { slots, attrs }) {
    const root = ref<HTMLElement | null>(null);
    let controller: FrameController | null = null;
    const options = (): PhoneSimOptions => ({ ...props });

    onMounted(() => {
      if (root.value === null) return;
      controller = createFrameController(root.value);
      controller.update(options());
    });
    watchEffect(
      () => {
        const next = options();
        controller?.update(next);
      },
      { flush: "post" },
    );
    onBeforeUnmount(() => {
      controller?.destroy();
      controller = null;
    });

    return () => {
      const view = resolvePhoneView(options());
      const drawn = view.cutout !== null;
      const header = drawn ? slots.header?.() : undefined;
      return h("div", mergeProps(attrs, view.rootAttrs, { ref: root, style: view.styleVars }), [
        drawn ? h("div", { ...STATUS_BAR_ATTRS }, view.statusBar.map(toVue)) : null,
        header !== undefined && header.length > 0 ? h("div", { ...HEADER_ATTRS }, header) : null,
        // Always an array: a fragment with no children breaks server rendering.
        h(Fragment, { key: "phone-sim-content" }, slots.default?.() ?? []),
        drawn ? h("div", { ...HOME_INDICATOR_ATTRS }) : null,
        drawn ? h("div", { ...SYSTEM_LAYER_ATTRS }) : null,
        drawn ? h("div", { ...view.cutout }) : null,
      ]);
    };
  },
}) as unknown as DefineComponent<PhoneSimVueProps>;

/** Options of {@link useMouseSwipe}: `attachMouseSwipe`'s, with an optional sink and an `enabled` switch. */
export type UseMouseSwipeOptions = MouseSwipeBinding;

/**
 * `attachMouseSwipe` on `target` (an element ref or getter) while `enabled` (default `true`) and a sink is given.
 * Other options are read at each press, so changing them does not re-attach. Stops with the calling scope.
 */
export function useMouseSwipe(target: MaybeRefOrGetter<HTMLElement | null | undefined>, options: MaybeRefOrGetter<UseMouseSwipeOptions>): void {
  const binding = createSwipeBinding();
  watchEffect(
    () => {
      const element = toValue(target);
      const current = toValue(options);
      // Read what decides attaching, so the effect re-runs when it changes.
      bindingWants(current);
      binding.update(element, current);
    },
    { flush: "post" },
  );
  onScopeDispose(() => binding.destroy());
}

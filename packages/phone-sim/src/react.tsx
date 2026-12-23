"use client";
/**
 * `@n-uf/phone-sim/react`: `<PhoneSim>` and `useMouseSwipe` for React 18 and 19. Needs the optional peer `react`.
 */
import * as React from "react";
import type { ChromeNode } from "./core/chrome.js";
import { createFrameController, type FrameController } from "./internal/frame.js";
import { createSwipeBinding, type MouseSwipeBinding } from "./internal/live.js";
import { HEADER_ATTRS, HOME_INDICATOR_ATTRS, STATUS_BAR_ATTRS, SYSTEM_LAYER_ATTRS, resolvePhoneView, type PhoneSimOptions } from "./internal/view.js";

export type { PhoneSimChangeDetail, PhoneSimOptions, PhoneSimOverscroll } from "./internal/view.js";
export type { MouseSwipeSink } from "./dom/attach.js";

/** Props of {@link PhoneSim}: the shared options, a header, children, and any `<div>` attribute for the root. */
export interface PhoneSimProps extends PhoneSimOptions, Omit<React.HTMLAttributes<HTMLDivElement>, "children"> {
  /** Drawn under the status bar while active. */
  readonly header?: React.ReactNode;
  /** The screen's content. Never remounted when `active` changes. */
  readonly children?: React.ReactNode;
}

const REACT_NAMES: Readonly<Record<string, string>> = {
  "stroke-width": "strokeWidth",
  "stroke-linecap": "strokeLinecap",
  "stroke-opacity": "strokeOpacity",
  "fill-opacity": "fillOpacity",
  class: "className",
};

function toReact(node: ChromeNode | string, key: number): React.ReactNode {
  if (typeof node === "string") return node;
  const props: Record<string, unknown> = { key };
  for (const [name, value] of Object.entries(node.attrs)) props[REACT_NAMES[name] ?? name] = value;
  return React.createElement(node.tag, props, ...node.children.map((child, index) => toReact(child, index)));
}

const OPTION_KEYS = [
  "active",
  "preset",
  "orientation",
  "fold",
  "fit",
  "surface",
  "finish",
  "viewportFit",
  "time",
  "statusBar",
  "homeIndicator",
  "interactive",
  "sink",
  "axis",
  "thresholds",
  "exclusions",
  "overscroll",
] as const satisfies ReadonlyArray<keyof PhoneSimOptions>;

/**
 * The phone frame. One root `<div>` in every state: toggling `active` adds or removes the chrome around the children
 * and never remounts them. Server rendering reads no browser globals and shows the time `"9:41"` unless `time` is set.
 */
export const PhoneSim = React.forwardRef<HTMLDivElement, PhoneSimProps>(function PhoneSim(props, ref) {
  const { header, children, style, ...rest } = props;
  const options: Record<string, unknown> = {};
  const attrs: Record<string, unknown> = { ...rest };
  for (const key of OPTION_KEYS) {
    options[key] = attrs[key];
    delete attrs[key];
  }
  const opts = options as PhoneSimOptions;
  const view = resolvePhoneView(opts);

  const root = React.useRef<HTMLDivElement | null>(null);
  const controller = React.useRef<FrameController | null>(null);
  const latest = React.useRef<PhoneSimOptions>(opts);
  latest.current = opts;

  // A callback ref may return a cleanup (React 19): it is handed back, so React calls it instead of `ref(null)`.
  const setRoot = React.useCallback(
    (node: HTMLDivElement | null): (() => void) | undefined => {
      root.current = node;
      if (typeof ref === "function") {
        const cleanup: unknown = (ref as (instance: HTMLDivElement | null) => unknown)(node);
        if (typeof cleanup !== "function") return undefined;
        return () => {
          root.current = null;
          (cleanup as () => void)();
        };
      }
      if (ref != null) ref.current = node;
      return undefined;
    },
    [ref],
  );

  React.useEffect(() => {
    if (root.current === null) return undefined;
    const c = createFrameController(root.current);
    controller.current = c;
    c.update(latest.current);
    return () => {
      c.destroy();
      controller.current = null;
    };
  }, []);

  React.useEffect(() => {
    controller.current?.update(opts);
  });

  const drawn = view.cutout !== null;
  const showHeader = drawn && header != null && header !== false;
  // Six fixed slots: the children stay in the third whatever `active` is.
  return (
    <div ref={setRoot} {...(attrs as React.HTMLAttributes<HTMLDivElement>)} {...view.rootAttrs} style={{ ...(view.styleVars as React.CSSProperties), ...style }}>
      {drawn ? <div {...STATUS_BAR_ATTRS}>{view.statusBar.map((node, index) => toReact(node, index))}</div> : null}
      {showHeader ? <div {...HEADER_ATTRS}>{header}</div> : null}
      {children}
      {drawn ? <div {...HOME_INDICATOR_ATTRS} /> : null}
      {drawn ? <div {...SYSTEM_LAYER_ATTRS} /> : null}
      {drawn ? <div {...view.cutout} /> : null}
    </div>
  );
});

/** Options of {@link useMouseSwipe}: `attachMouseSwipe`'s, with an optional sink and an `enabled` switch. */
export type UseMouseSwipeOptions = MouseSwipeBinding;

/**
 * `attachMouseSwipe` on `target`'s element while `enabled` (default `true`) and a sink is given. Options are read at
 * each press, so changing them does not re-attach.
 */
export function useMouseSwipe(target: React.RefObject<HTMLElement | null>, options: UseMouseSwipeOptions): void {
  const binding = React.useRef<ReturnType<typeof createSwipeBinding> | null>(null);
  React.useEffect(() => {
    const b = createSwipeBinding();
    binding.current = b;
    return () => {
      b.destroy();
      binding.current = null;
    };
  }, []);
  React.useEffect(() => {
    binding.current?.update(target.current, options);
  });
}

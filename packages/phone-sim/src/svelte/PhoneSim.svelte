<!--
  The phone frame for Svelte 5. One root <div> in every state, with independent blocks for the status bar, the header
  and the home indicator around `children`, so toggling `active` never remounts the children. Server rendering reads
  no browser globals and shows the time "9:41" unless `time` is set. Other attributes go on the root; bind `element`
  for the root element.
-->
<script lang="ts">
  import { onDestroy, type Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { createFrameController, type FrameController } from "../internal/frame.js";
  import {
    HEADER_ATTRS,
    HOME_INDICATOR_ATTRS,
    STATUS_BAR_ATTRS,
    resolvePhoneView,
    styleVarsToString,
    type PhoneSimOptions,
  } from "../internal/view.js";

  interface Props extends PhoneSimOptions, Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    /** The screen's content. Never remounted when `active` changes. */
    children?: Snippet;
    /** Drawn under the status bar while active. */
    header?: Snippet;
    /** The root element (bindable). */
    element?: HTMLDivElement | null;
  }

  let {
    active = true,
    preset = "iphone",
    orientation = "portrait",
    fit = "contain",
    surface = "auto",
    time = "9:41",
    statusBar = true,
    homeIndicator = undefined,
    interactive = true,
    sink = undefined,
    axis = "x",
    thresholds = undefined,
    exclusions = undefined,
    overscroll = undefined,
    children,
    header,
    element = $bindable(null),
    style = undefined,
    ...rest
  }: Props = $props();

  const options: PhoneSimOptions = $derived({
    active,
    preset,
    orientation,
    fit,
    surface,
    time,
    statusBar,
    homeIndicator,
    interactive,
    sink,
    axis,
    thresholds,
    exclusions,
    overscroll,
  });
  const view = $derived(resolvePhoneView(options));
  const rootStyle = $derived([styleVarsToString(view.styleVars), style].filter((part) => typeof part === "string" && part !== "").join(";") || undefined);

  let controller: FrameController | null = null;
  $effect(() => {
    const next = options;
    if (element == null) return;
    controller ??= createFrameController(element);
    controller.update(next);
  });
  onDestroy(() => {
    controller?.destroy();
    controller = null;
  });
</script>

<div bind:this={element} {...rest} {...view.rootAttrs} style={rootStyle}>
  {#if view.statusBar !== null}<div {...STATUS_BAR_ATTRS}>{@html view.statusBarHtml}</div>{/if}
  {#if view.active && header}<div {...HEADER_ATTRS}>{@render header()}</div>{/if}
  {@render children?.()}
  {#if view.homeIndicator}<div {...HOME_INDICATOR_ATTRS}></div>{/if}
</div>

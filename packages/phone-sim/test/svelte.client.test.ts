// Toggling `active` on the Svelte 5 component never remounts its children, keeps their scroll and focus, and draws
// the same chrome as the server.
import { flushSync, mount, unmount } from "svelte";
import { describe, expect, it } from "vitest";
import type { PhoneSimOptions } from "../dist/svelte/index.js";
import { counts } from "./fixtures/counts.js";
import SvelteHarness from "./fixtures/SvelteHarness.svelte";
import SvelteStyled from "./fixtures/SvelteStyled.svelte";
import { expectedStructure, rootStructure } from "./helpers/structure.js";

describe("no remount on toggle: Svelte", () => {
  it("false → true → false → true", () => {
    const host = document.body.appendChild(document.createElement("div"));
    const harness = mount(SvelteHarness, { target: host }) as { setActive(next: boolean): void; root(): HTMLDivElement | null };
    flushSync();
    const node = host.querySelector("[data-probe]") as HTMLElement;
    const scroller = node.querySelector("[data-scroller]") as HTMLElement;
    const input = node.querySelector("input") as HTMLInputElement;
    scroller.scrollTop = 40;
    input.focus();
    expect(harness.root()).toBe(host.firstElementChild);
    for (const next of [false, true, false, true]) {
      harness.setActive(next);
      flushSync();
      expect(host.querySelector("[data-probe]")).toBe(node);
      expect(scroller.scrollTop).toBe(40);
      expect(document.activeElement).toBe(input);
      expect(counts).toEqual({ mounted: 1, unmounted: 0 });
      expect(rootStructure(harness.root() as Element)).toBe(expectedStructure({ active: next, homeIndicator: true }, true));
    }
    unmount(harness);
  });
});

describe('fit="scale": Svelte', () => {
  it("a new style of the page's own keeps the scale", () => {
    const host = document.body.appendChild(document.createElement("div"));
    const styled = mount(SvelteStyled, { target: host }) as { setStyle(next: string): void; root(): HTMLDivElement | null };
    flushSync();
    const root = styled.root() as HTMLDivElement;
    const scale = root.style.getPropertyValue("--phone-sim-scale");
    expect(scale).not.toBe("");
    styled.setStyle("--phone-sim-bg: blue");
    flushSync();
    expect(root.style.getPropertyValue("--phone-sim-bg")).toBe("blue");
    expect(root.style.getPropertyValue("--phone-sim-scale")).toBe(scale);
    unmount(styled);
  });
});

describe("one tree: Svelte", () => {
  it("turning, folding and changing the phone keeps the cutout, the layer, the bars and the page", () => {
    const host = document.body.appendChild(document.createElement("div"));
    const harness = mount(SvelteHarness, { target: host }) as { setOptions(next: PhoneSimOptions): void; root(): HTMLDivElement | null };
    flushSync();
    const parts = ["[data-phone-sim-status-bar]", "[data-phone-sim-home-indicator]", "[data-phone-sim-layer]", "[data-phone-sim-cutout]", "[data-probe]"];
    const root = harness.root() as HTMLDivElement;
    const nodes = parts.map((part) => root.querySelector(part));
    const steps: PhoneSimOptions[] = [
      { orientation: "landscape" },
      { orientation: "landscape-secondary", finish: "black", viewportFit: "cover" },
      { preset: "iphone-se", statusBar: false },
      { preset: "iphone-duo", finish: "navy", fold: 0 },
      { preset: "iphone-duo", fold: 120 },
      {},
    ];
    for (const step of steps) {
      harness.setOptions(step);
      flushSync();
      expect(parts.map((part, i) => root.querySelector(part) === nodes[i])).toEqual(parts.map(() => true));
      expect(rootStructure(root)).toBe(expectedStructure({ homeIndicator: true, ...step }, true));
    }
    unmount(harness);
  });
});

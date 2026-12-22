// Toggling `active` on the Svelte 5 component never remounts its children, keeps their scroll and focus, and draws
// the same chrome as the server.
import { flushSync, mount, unmount } from "svelte";
import { describe, expect, it } from "vitest";
import { counts } from "./fixtures/counts.js";
import SvelteHarness from "./fixtures/SvelteHarness.svelte";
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

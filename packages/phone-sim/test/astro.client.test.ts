// The Astro component's markup, defined into a live page: <phone-sim> keeps the server's chrome in place, and toggling
// `active` false → true → false → true never remounts, moves or blurs the children.
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { Window } from "happy-dom";
import { describe, expect, it } from "vitest";
import { populateGlobal } from "vitest/environments";
import PhoneSim from "../dist/astro/PhoneSim.astro";
import type { PhoneSimElement } from "../dist/element.js";
import { expectedStructure, rootStructure } from "./helpers/structure.js";

describe("Astro markup on the client", () => {
  it("adopts the server chrome and toggles without remounting", async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(PhoneSim as Parameters<AstroContainer["renderToString"]>[0], {
      props: { homeIndicator: true, interactive: false },
      slots: {
        header: "<span>h</span>",
        default: `<probe-node data-probe=""><div data-scroller="" style="overflow:auto;height:40px"><div style="height:400px">tall</div></div><input></probe-node>`,
      },
    });
    // Rendered as on a server; now a page with that markup.
    expect(typeof (globalThis as Record<string, unknown>).document).toBe("undefined");
    const win = new Window({ url: "http://localhost/" });
    const { keys, originals } = populateGlobal(globalThis, win, { bindFunctions: true });
    const restore = (): void => {
      for (const name of keys) delete (globalThis as Record<string, unknown>)[name];
      for (const [name, value] of originals) (globalThis as Record<string | symbol, unknown>)[name] = value;
    };
    const { definePhoneSimElement } = await import("../dist/element.js");
    const counts = { mounted: 0, unmounted: 0 };
    customElements.define(
      "probe-node",
      class extends HTMLElement {
        connectedCallback(): void {
          counts.mounted++;
        }
        disconnectedCallback(): void {
          counts.unmounted++;
        }
      },
    );
    document.body.innerHTML = html;
    const el = document.querySelector("phone-sim") as unknown as PhoneSimElement;
    const bar = el.querySelector("[data-phone-sim-status-bar]");
    const home = el.querySelector("[data-phone-sim-home-indicator]");
    definePhoneSimElement();
    // Adopted in place: the same chrome nodes, the same structure.
    expect(el.querySelector("[data-phone-sim-status-bar]")).toBe(bar);
    expect(el.querySelector("[data-phone-sim-home-indicator]")).toBe(home);
    expect(rootStructure(el)).toBe(expectedStructure({ homeIndicator: true }, true));

    const node = el.querySelector("[data-probe]") as HTMLElement;
    const scroller = node.querySelector("[data-scroller]") as HTMLElement;
    const input = node.querySelector("input") as HTMLInputElement;
    scroller.scrollTop = 40;
    input.focus();
    for (const next of [false, true, false, true]) {
      el.active = next;
      expect(el.querySelector("[data-probe]")).toBe(node);
      expect(scroller.scrollTop).toBe(40);
      expect(document.activeElement).toBe(input);
      expect(counts).toEqual({ mounted: 1, unmounted: 0 });
      expect(rootStructure(el)).toBe(expectedStructure({ active: next, homeIndicator: true }, true));
    }
    restore();
    await win.happyDOM.close();
  });
});

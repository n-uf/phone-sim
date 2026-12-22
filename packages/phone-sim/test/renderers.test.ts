// Vue's <PhoneSim> renders on a server whatever slots it gets: none at all, only a header, or only content. The
// built package, with no window or document.
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { describe, expect, it } from "vitest";
import { PhoneSim } from "../dist/vue.js";
import { frameStructure, expectedStructure } from "./helpers/structure.js";

const render = (slots?: Record<string, () => unknown>, props: Record<string, unknown> = {}): Promise<string> =>
  renderToString(createSSRApp({ render: () => (slots === undefined ? h(PhoneSim, props) : h(PhoneSim, props, slots as never)) }));

describe("Vue server rendering without a default slot", () => {
  it("<PhoneSim /> with no slots at all", async () => {
    expect(typeof (globalThis as Record<string, unknown>).document).toBe("undefined");
    const html = await render();
    expect(html).toContain('data-phone-sim="active"');
    expect(html).toContain(">9:41<");
    // The status bar and the (empty) content slot; no header.
    expect(html).not.toContain("data-phone-sim-header");
  });

  it("<PhoneSim> with only a header", async () => {
    const html = await render({ header: () => h("nav", "menu") });
    expect(html).toContain("data-phone-sim-header");
    expect(html).toContain("<nav>menu</nav>");
  });

  it("inactive, and with only content, the same chrome as every renderer", async () => {
    expect(await render(undefined, { active: false })).toContain('data-phone-sim="inactive"');
    const html = await render({ default: () => h("p", "content") }, { preset: "android" });
    expect(frameStructure(html)).toBe(expectedStructure({ preset: "android" }));
  });
});

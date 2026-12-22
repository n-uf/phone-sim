// The Astro components, from the built package: the same chrome as every renderer, deterministic, no script at all
// with `interactive={false}`, the header slot, exclusions as attributes, and `<MotionPhoneSim>` marking its frame for
// the motion sink.
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import * as fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import MotionPhoneSim from "../dist/astro/MotionPhoneSim.astro";
import PhoneSim from "../dist/astro/PhoneSim.astro";
import { optionsArb, withoutHeader } from "./helpers/options.js";
import { expectedStructure, frameStructure } from "./helpers/structure.js";

let container: AstroContainer;

beforeAll(async () => {
  container = await AstroContainer.create();
  expect(typeof (globalThis as Record<string, unknown>).document).toBe("undefined");
});

const render = (component: unknown, props: Record<string, unknown>, header: boolean): Promise<string> =>
  container.renderToString(component as Parameters<AstroContainer["renderToString"]>[0], {
    props,
    slots: header ? { default: "<p>content</p>", header: "<span>h</span>" } : { default: "<p>content</p>" },
  });

describe("Astro", () => {
  it("the shared chrome, deterministic, script-free when not interactive", async () => {
    await fc.assert(
      fc.asyncProperty(optionsArb, async (o) => {
        const props = { ...withoutHeader(o), interactive: false };
        const html = await render(PhoneSim, props, o.header);
        return html === (await render(PhoneSim, props, o.header)) && !html.includes("<script") && frameStructure(html) === expectedStructure(withoutHeader(o), o.header);
      }),
      { numRuns: 30 },
    );
  });

  it("defaults: <phone-sim> with its config, 9:41, and the element's script", async () => {
    const html = await render(PhoneSim, { "data-test": "x" }, true);
    expect(html).toMatch(/^<phone-sim /);
    expect(html).toContain('data-phone-sim="active"');
    expect(html).toContain('preset="iphone"');
    expect(html).toContain(">9:41<");
    expect(html).toContain('data-test="x"');
    expect(html).toContain('slot="header"');
    expect(html).toContain("<script");
    expect(frameStructure(html)).toBe(expectedStructure({}, true));
  });

  it("interactive={false} renders no script at all", async () => {
    const html = await render(PhoneSim, { interactive: false }, false);
    expect(html).not.toContain("<script");
    expect(html).toContain('interactive="false"');
  });

  it("exclusions: every serializable field as the `exclusions` attribute, a lone selector as `exclude-selector`", async () => {
    const full = await render(
      PhoneSim,
      { exclusions: { selector: ".map", includeDefaults: false, keepAttributes: ["data-keep"], excludeAxisScrollers: false, excludeScrollbarGutters: false } },
      false,
    );
    const attribute = full.match(/ exclusions="([^"]*)"/)?.[1];
    expect(attribute).toBeDefined();
    const decoded = attribute!.replace(/&quot;/g, '"').replace(/&#34;/g, '"').replace(/&amp;/g, "&");
    expect(JSON.parse(decoded)).toEqual({ selector: ".map", includeDefaults: false, keepAttributes: ["data-keep"], excludeAxisScrollers: false, excludeScrollbarGutters: false });
    expect(full).not.toContain("exclude-selector");
    const lone = await render(PhoneSim, { exclusions: { selector: ".map" } }, false);
    expect(lone).toContain('exclude-selector=".map"');
    expect(lone).not.toMatch(/ exclusions=/);
    const none = await render(PhoneSim, {}, false);
    expect(none).not.toMatch(/ exclusions=|exclude-selector/);
  });

  it("<MotionPhoneSim> marks its own frame and adds its script", async () => {
    const html = await render(MotionPhoneSim, { preset: "android" }, true);
    expect(html).toContain("data-phone-sim-motion");
    expect(html).toContain("<script");
    expect(frameStructure(html)).toBe(expectedStructure({ preset: "android" }, true));
  });
});

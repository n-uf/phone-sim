// Server rendering of React and Vue, from the built package, with no window or document: the same chrome as every
// other renderer, the time "9:41" by default, and the same markup on every render. The custom element's modules load
// on a server and define nothing.
import * as fc from "fast-check";
import { renderToString as renderReact } from "react-dom/server";
import * as React from "react";
import { createSSRApp, h } from "vue";
import { renderToString as renderVue } from "vue/server-renderer";
import { beforeAll, describe, expect, it } from "vitest";
import { PhoneSim as ReactPhoneSim } from "../dist/react.js";
import { PhoneSim as VuePhoneSim } from "../dist/vue.js";
import type { PhoneSimOptions } from "../dist/react.js";
import { optionsArb, withoutHeader } from "./helpers/options.js";
import { expectedStructure, frameStructure } from "./helpers/structure.js";

beforeAll(() => {
  const g = globalThis as Record<string, unknown>;
  delete g.window;
  delete g.document;
  expect(typeof g.window).toBe("undefined");
  expect(typeof g.document).toBe("undefined");
});

const react = (props: PhoneSimOptions, header: boolean): string =>
  renderReact(<ReactPhoneSim {...props} header={header ? <span>h</span> : undefined} data-test="x"><p>content</p></ReactPhoneSim>);

const vue = (props: PhoneSimOptions, header: boolean): Promise<string> =>
  renderVue(createSSRApp({ render: () => h(VuePhoneSim, { ...props, "data-test": "x" }, header ? { default: () => h("p", "content"), header: () => h("span", "h") } : { default: () => h("p", "content") }) }));

describe("server rendering", () => {
  it("React: the shared chrome, deterministic", async () => {
    await fc.assert(
      fc.property(optionsArb, (o) => {
        const html = react(withoutHeader(o), o.header);
        return html === react(withoutHeader(o), o.header) && frameStructure(html) === expectedStructure(withoutHeader(o), o.header);
      }),
      { numRuns: 40 },
    );
  });

  it("Vue: the shared chrome, deterministic", async () => {
    await fc.assert(
      fc.asyncProperty(optionsArb, async (o) => {
        const html = await vue(withoutHeader(o), o.header);
        return html === (await vue(withoutHeader(o), o.header)) && frameStructure(html) === expectedStructure(withoutHeader(o), o.header);
      }),
      { numRuns: 40 },
    );
  });

  it("defaults: active, the iphone preset, 9:41, consumer attributes on the root", async () => {
    for (const html of [react({}, false), await vue({}, false)]) {
      expect(html).toContain('data-phone-sim="active"');
      expect(html).toContain('data-phone-sim-preset="iphone"');
      expect(html).toContain(">9:41<");
      expect(html).toContain('data-test="x"');
      expect(html).toContain("--phone-sim-width:390px");
      expect(frameStructure(html)).toBe(expectedStructure({}));
    }
  });

  it("the custom element's modules load on a server and define nothing", async () => {
    const element = await import("../dist/element.js");
    await import("../dist/element/register.js");
    expect(typeof element.PhoneSimElement).toBe("function");
    expect(element.definePhoneSimElement()).toBeUndefined();
  });
});

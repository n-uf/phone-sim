// Server rendering of the Svelte 5 component, from the built package, with no window or document.
import * as fc from "fast-check";
import { createRawSnippet } from "svelte";
import { render } from "svelte/server";
import { beforeAll, describe, expect, it } from "vitest";
import { PhoneSim } from "../dist/svelte/index.js";
import type { PhoneSimOptions } from "../dist/svelte/index.js";
import { optionsArb, withoutHeader } from "./helpers/options.js";
import { expectedStructure, frameStructure } from "./helpers/structure.js";

beforeAll(() => {
  const g = globalThis as Record<string, unknown>;
  delete g.window;
  delete g.document;
});

const content = createRawSnippet(() => ({ render: () => "<p>content</p>" }));
const header = createRawSnippet(() => ({ render: () => "<span>h</span>" }));

const html = (props: PhoneSimOptions, withHeader: boolean): string =>
  render(PhoneSim, { props: { ...props, "data-test": "x", children: content, header: withHeader ? header : undefined } }).body;

describe("server rendering: Svelte", () => {
  it("the shared chrome, deterministic", async () => {
    await fc.assert(
      fc.property(optionsArb, (o) => {
        const out = html(withoutHeader(o), o.header);
        return out === html(withoutHeader(o), o.header) && frameStructure(out) === expectedStructure(withoutHeader(o), o.header);
      }),
      { numRuns: 40 },
    );
  });

  it("defaults", () => {
    const out = html({}, false);
    expect(typeof (globalThis as Record<string, unknown>).window).toBe("undefined");
    expect(out).toContain('data-phone-sim="active"');
    expect(out).toContain(">9:41<");
    expect(out).toContain('data-test="x"');
    expect(frameStructure(out)).toBe(expectedStructure({}));
  });
});

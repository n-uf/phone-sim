// @vitest-environment happy-dom
// Toggling `active` false → true → false → true on the client never remounts the children: one mount, no unmount,
// the same DOM node, its scroll position and the focused field kept, for React, Vue and the light-DOM <phone-sim>.
// The chrome drawn on the client is the same as on the server. Red control: Vue children without fixed slots, whose
// depth follows `active`, are remounted.
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { createApp, defineComponent, h, nextTick, onMounted, onUnmounted, ref, type Ref } from "vue";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { PhoneSim as ReactPhoneSim } from "../dist/react.js";
import { PhoneSim as VuePhoneSim } from "../dist/vue.js";
import { definePhoneSimElement } from "../dist/element.js";
import type { PhoneSimElement } from "../dist/element.js";
import { rootStructure, expectedStructure } from "./helpers/structure.js";

const SEQUENCE = [false, true, false, true] as const;

interface Counts {
  mounted: number;
  unmounted: number;
}

interface Observed {
  readonly node: Element;
  readonly scrollTop: number;
  readonly focused: boolean;
}

function observe(): Observed {
  const node = document.querySelector("[data-probe]") as HTMLElement;
  const scroller = node.querySelector("[data-scroller]") as HTMLElement;
  const input = node.querySelector("input") as HTMLInputElement;
  return { node, scrollTop: scroller.scrollTop, focused: document.activeElement === input };
}

function prepare(): void {
  const node = document.querySelector("[data-probe]") as HTMLElement;
  (node.querySelector("[data-scroller]") as HTMLElement).scrollTop = 40;
  (node.querySelector("input") as HTMLInputElement).focus();
}

function expectKept(first: Observed, counts: Counts): void {
  const now = observe();
  expect(now.node).toBe(first.node);
  expect(now.scrollTop).toBe(40);
  expect(now.focused).toBe(true);
  expect(counts).toEqual({ mounted: 1, unmounted: 0 });
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  document.body.innerHTML = "";
});

describe("no remount on toggle", () => {
  it("React", async () => {
    const counts: Counts = { mounted: 0, unmounted: 0 };
    function Probe(): React.ReactElement {
      React.useEffect(() => {
        counts.mounted++;
        return () => {
          counts.unmounted++;
        };
      }, []);
      return (
        <div data-probe="">
          <div data-scroller="" style={{ overflow: "auto", height: 40 }}>
            <div style={{ height: 400 }}>tall</div>
          </div>
          <input />
        </div>
      );
    }
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const draw = (active: boolean) => root.render(<ReactPhoneSim active={active} header={<span>h</span>} homeIndicator><Probe /></ReactPhoneSim>);
    await act(async () => draw(true));
    prepare();
    const first = observe();
    for (const active of SEQUENCE) {
      await act(async () => draw(active));
      expectKept(first, counts);
      expect(rootStructure(host.firstElementChild as Element)).toBe(expectedStructure({ active, homeIndicator: true }, true));
    }
    await act(async () => root.unmount());
  });

  it("Vue", async () => {
    const counts: Counts = { mounted: 0, unmounted: 0 };
    const Probe = defineComponent({
      setup() {
        onMounted(() => counts.mounted++);
        onUnmounted(() => counts.unmounted++);
        return () => h("div", { "data-probe": "" }, [h("div", { "data-scroller": "", style: "overflow:auto;height:40px" }, [h("div", { style: "height:400px" }, "tall")]), h("input")]);
      },
    });
    const active: Ref<boolean> = ref(true);
    const host = document.body.appendChild(document.createElement("div"));
    const app = createApp({ render: () => h(VuePhoneSim, { active: active.value, homeIndicator: true }, { default: () => h(Probe), header: () => h("span", "h") }) });
    app.mount(host);
    await nextTick();
    prepare();
    const first = observe();
    for (const next of SEQUENCE) {
      active.value = next;
      await nextTick();
      expectKept(first, counts);
      expect(rootStructure(host.firstElementChild as Element)).toBe(expectedStructure({ active: next, homeIndicator: true }, true));
    }
    app.unmount();
  });

  it("light-DOM <phone-sim>", () => {
    const counts: Counts = { mounted: 0, unmounted: 0 };
    if (customElements.get("probe-node") === undefined) {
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
    }
    definePhoneSimElement();
    document.body.innerHTML = `<phone-sim home-indicator="true"><div slot="header">h</div><probe-node data-probe=""><div data-scroller="" style="overflow:auto;height:40px"><div style="height:400px">tall</div></div><input></probe-node></phone-sim>`;
    const el = document.querySelector("phone-sim") as unknown as PhoneSimElement;
    prepare();
    const first = observe();
    const header = el.querySelector('[slot="header"]');
    for (const next of SEQUENCE) {
      el.active = next;
      expectKept(first, counts);
      expect(el.querySelector('[slot="header"]')).toBe(header);
      expect(el.getAttribute("data-phone-sim")).toBe(next ? "active" : "inactive");
      if (next) expect(rootStructure(el)).toBe(expectedStructure({ active: next, homeIndicator: true }));
    }
    // Consumer nodes keep their order; the chrome sits around them and is placed by CSS order.
    expect(Array.from(el.children).map((c) => c.getAttribute("slot") ?? c.tagName.toLowerCase())).toEqual(["div", "header", "probe-node", "div", "div", "div"]);
  });

  it("light-DOM <phone-sim> keeps server-rendered chrome in place", () => {
    definePhoneSimElement();
    const template = document.createElement("template");
    // What the Astro component renders.
    template.innerHTML = `<phone-sim data-phone-sim="active"><div data-phone-sim-status-bar="" data-phone-sim-keep="" aria-hidden="true"></div><p>content</p></phone-sim>`;
    const bar = template.content.querySelector("[data-phone-sim-status-bar]") as HTMLElement;
    document.body.append(template.content);
    const el = document.querySelector("phone-sim") as unknown as PhoneSimElement;
    expect(el.querySelector("[data-phone-sim-status-bar]")).toBe(bar);
    expect(rootStructure(el)).toBe(expectedStructure({}));
  });

  it("red control: Vue children without fixed slots (their depth follows active) are remounted", async () => {
    const counts: Counts = { mounted: 0, unmounted: 0 };
    const Probe = defineComponent({
      setup() {
        onMounted(() => counts.mounted++);
        onUnmounted(() => counts.unmounted++);
        return () => h("div", { "data-probe": "" }, "x");
      },
    });
    const Mutant = defineComponent({
      props: { active: Boolean },
      setup(props, { slots }) {
        // No fixed slots: the children sit in a screen wrapper only while active, so their depth changes.
        return () => (props.active ? h("div", [h("div", { "data-phone-sim-status-bar": "" }), h("div", { "data-screen": "" }, slots.default?.())]) : h("div", slots.default?.()));
      },
    });
    const active = ref(true);
    const host = document.body.appendChild(document.createElement("div"));
    const app = createApp({ render: () => h(Mutant, { active: active.value }, { default: () => [h(Probe)] }) });
    app.mount(host);
    for (const next of SEQUENCE) {
      active.value = next;
      await nextTick();
    }
    expect(counts.mounted).toBeGreaterThan(1);
    app.unmount();
  });
});

// @vitest-environment happy-dom
// React's <PhoneSim> forwards every kind of ref: an object, a plain callback (called with the node, then null), and a
// React 19 callback that returns a cleanup (called once with the node, its cleanup at unmount, never with null).
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it } from "vitest";
import { PhoneSim } from "../dist/react.js";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

async function lifecycle(ref: React.Ref<HTMLDivElement>): Promise<void> {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(<PhoneSim ref={ref}><p>content</p></PhoneSim>));
  await act(async () => root.unmount());
  host.remove();
}

describe("React ref forwarding", () => {
  it("a callback ref's cleanup runs at unmount, and the ref is never called with null", async () => {
    const log: string[] = [];
    const ref = (node: HTMLDivElement | null): (() => void) => {
      log.push(node === null ? "ref(null)" : `ref(${node.getAttribute("data-phone-sim")})`);
      return () => log.push("cleanup");
    };
    await lifecycle(ref);
    expect(log).toEqual(["ref(active)", "cleanup"]);
  });

  it("a plain callback ref gets the node, then null", async () => {
    const log: Array<string | null> = [];
    await lifecycle((node) => void log.push(node === null ? null : node.tagName));
    expect(log).toEqual(["DIV", null]);
  });

  it("an object ref holds the node while mounted", async () => {
    const ref = React.createRef<HTMLDivElement>();
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<PhoneSim ref={ref} />));
    expect(ref.current?.getAttribute("data-phone-sim")).toBe("active");
    await act(async () => root.unmount());
    expect(ref.current).toBeNull();
  });
});

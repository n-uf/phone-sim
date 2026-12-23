// @vitest-environment happy-dom
// `toLocal`: a mouse swipe on a surface that is turned, or seen at an angle. The sink hears the surface's own px, the
// direction is read on the surface and the distance on the screen; without it nothing changes (mouse-swipe.test.ts).
import { afterEach, describe, expect, it } from "vitest";
import { attachMouseSwipe, type AttachMouseSwipeOptions, type ToLocal } from "../src/dom.js";
import { definePhoneSimElement, type PhoneSimElement } from "../src/element.js";
import { linkFrame } from "../src/internal/registry.js";
import { pointer, recordingSink, type SinkCall } from "./helpers/pointer.js";

afterEach(() => {
  document.body.innerHTML = "";
});

/** A quarter turn to the left at half size: right on the surface is up on the screen. */
const turned: ToLocal = (x, y) => ({ x: (400 - y) * 2, y: x * 2 });

function drag(options: Partial<AttachMouseSwipeOptions>, points: ReadonlyArray<readonly [number, number]>): SinkCall[] {
  document.body.innerHTML = `<div id="s"><p id="t">pane</p></div>`;
  const rec = recordingSink(() => 0);
  const detach = attachMouseSwipe(document.getElementById("s") as HTMLElement, { sink: rec.sink, ...options });
  const target = document.getElementById("t") as HTMLElement;
  points.forEach(([x, y], i) => pointer(target, i === 0 ? "pointerdown" : "pointermove", { x, y, t: 1000 + 16 * i }));
  const [x, y] = points.at(-1)!;
  pointer(target, "pointerup", { x, y, t: 1000 + 16 * points.length, buttons: 0 });
  detach();
  return rec.calls;
}

const kinds = (calls: readonly SinkCall[]): string[] => calls.map((call) => call.kind);

describe("toLocal", () => {
  it("reads the direction on the surface and gives the sink its px", () => {
    const calls = drag({ toLocal: turned }, [[100, 300], [100, 280], [101, 260]]);
    expect(kinds(calls)).toEqual(["start", "move", "move", "end"]);
    expect(calls[0]).toMatchObject({ x: 200, y: 200 });
    expect(calls[2]).toMatchObject({ x: 280, y: 202, dx: 80, dy: 2 });
    expect(calls[3]).toMatchObject({ direction: 1 });
    // Across the surface it is the browser's drag, though it runs along the screen's x.
    expect(drag({ toLocal: turned }, [[100, 300], [140, 300], [180, 300]])).toEqual([]);
  });

  it("keeps the thresholds in screen px", () => {
    // 20 px on the screen, 40 on the surface: decided, but short of the 24 px a swipe needs.
    expect(kinds(drag({ toLocal: turned }, [[100, 300], [100, 288], [100, 280]]))).toEqual(["start", "move", "move", "cancel"]);
    // 6 px on the screen, 12 on the surface: not decided.
    expect(drag({ toLocal: turned }, [[100, 300], [100, 294]])).toEqual([]);
  });

  it("supersedes getScale", () => {
    expect(drag({ toLocal: turned, getScale: () => 0.1 }, [[100, 300], [100, 260]])[0]).toMatchObject({ x: 200, y: 200 });
  });

  it("a press off the glass stays native", () => {
    expect(drag({ toLocal: () => null }, [[100, 300], [160, 300], [220, 300]])).toEqual([]);
  });

  it("a swipe that leaves the glass or its pane stays at its last point there", () => {
    const panes: ToLocal = (x, y) => (x > 300 ? null : { x, y, pane: x > 200 ? "right" : "left" });
    const calls = drag({ toLocal: panes }, [[100, 50], [150, 50], [250, 50], [350, 50]]);
    expect(kinds(calls)).toEqual(["start", "move", "move", "move", "end"]);
    for (const call of calls.slice(1)) expect(call).toMatchObject({ dx: 50, dy: 0 });
  });

  it("the frame's own swipe takes it from an entry linked to the frame", () => {
    definePhoneSimElement();
    document.body.innerHTML = `<phone-sim><p id="t">pane</p></phone-sim>`;
    const el = document.querySelector("phone-sim") as PhoneSimElement;
    const rec = recordingSink(() => 0);
    el.sink = rec.sink;
    linkFrame(el, { weight: "3d", toLocal: turned });
    const target = document.getElementById("t") as HTMLElement;
    pointer(target, "pointerdown", { x: 100, y: 300, t: 1000 });
    pointer(target, "pointermove", { x: 100, y: 260, t: 1016 });
    pointer(target, "pointerup", { x: 100, y: 260, t: 1032, buttons: 0 });
    expect(rec.calls[0]).toMatchObject({ kind: "start", x: 200, y: 200 });
    linkFrame(el, null);
  });
});

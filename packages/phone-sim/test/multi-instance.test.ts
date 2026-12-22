// @vitest-environment happy-dom
// Several frames on one page and across two documents: random mounts, toggles, swipes and unmounts keep the
// `<html>` markers equal to the live reference counts, and an idle page has no window listeners. Red controls: a lock
// that clears its mark on any release, and a swipe that listens on the window from mount, must fail.
import * as fc from "fast-check";
import { Window as HappyWindow } from "happy-dom";
import { afterEach, describe, expect, it } from "vitest";
import { attachMouseSwipe, lockOverscroll, type AttachMouseSwipeOptions } from "../src/dom.js";
import type { SwipeAxis } from "../src/index.js";
import { createFrameController, type FrameController } from "../src/internal/frame.js";
import { click, key, pointer, recordingSink, spyListeners, type Win } from "./helpers/pointer.js";

type Lock = (axis: SwipeAxis | "both", doc: Document) => () => void;
type Attach = (surface: HTMLElement, options: AttachMouseSwipeOptions) => () => void;

/** A lock that ignores other holders: it clears the mark on any release. */
const naiveLock: Lock = (axis, doc) => {
  doc.documentElement.setAttribute("data-phone-sim-overscroll", axis);
  return () => doc.documentElement.removeAttribute("data-phone-sim-overscroll");
};

/** A swipe that listens for moves on the window from the moment it is attached. */
const eagerAttach: Attach = (surface, options) => {
  const view = surface.ownerDocument.defaultView as Window;
  const onMove = (): void => {};
  view.addEventListener("pointermove", onMove, { capture: true });
  const detach = attachMouseSwipe(surface, options);
  return () => {
    view.removeEventListener("pointermove", onMove, { capture: true });
    detach();
  };
};

interface Instance {
  readonly doc: number;
  readonly surface: HTMLElement;
  readonly target: HTMLElement;
  active: boolean;
  readonly overscroll: SwipeAxis | "both" | "none";
  readonly sink: boolean;
  release: (() => void) | null;
  detach: (() => void) | null;
  controller: FrameController | null;
  pressing: boolean;
}

type Op =
  | { readonly kind: "mount"; readonly doc: number; readonly overscroll: SwipeAxis | "both" | "none"; readonly sink: boolean; readonly active: boolean; readonly viaController: boolean }
  | { readonly kind: "toggle"; readonly pick: number }
  | { readonly kind: "swipe"; readonly pick: number; readonly end: "release" | "escape" | "hold" }
  | { readonly kind: "unmount"; readonly pick: number };

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.record({
    kind: fc.constant("mount" as const),
    doc: fc.integer({ min: 0, max: 1 }),
    overscroll: fc.constantFrom<SwipeAxis | "both" | "none">("x", "y", "both", "none"),
    sink: fc.boolean(),
    active: fc.boolean(),
    viaController: fc.boolean(),
  }),
  fc.record({ kind: fc.constant("toggle" as const), pick: fc.nat() }),
  fc.record({ kind: fc.constant("swipe" as const), pick: fc.nat(), end: fc.constantFrom<"release" | "escape" | "hold">("release", "escape", "hold") }),
  fc.record({ kind: fc.constant("unmount" as const), pick: fc.nat() }),
);

/** Runs `ops` on two documents and returns the first mismatch between the page and the model, or null. */
function run(ops: readonly Op[], lock: Lock, attach: Attach): string | null {
  const second = new HappyWindow({ width: 1024, height: 768 }) as unknown as Win;
  const docs: Document[] = [document, second.document];
  const wins = docs.map((d) => d.defaultView as unknown as Win);
  const spies = wins.map((w) => spyListeners(w));
  const live: Instance[] = [];
  let t = 1000;
  const rec = recordingSink(() => 0);

  const apply = (instance: Instance): void => {
    if (instance.controller !== null) {
      instance.controller.update({ active: instance.active, overscroll: instance.overscroll, sink: instance.sink ? rec.sink : undefined });
      return;
    }
    // Direct use of the DOM layer, as a renderer does: lock and attach while active.
    instance.release?.();
    instance.detach?.();
    instance.release = instance.active && instance.overscroll !== "none" ? lock(instance.overscroll, instance.surface.ownerDocument) : null;
    instance.detach = instance.active && instance.sink ? attach(instance.surface, { sink: rec.sink }) : null;
  };

  const check = (step: number): string | null => {
    for (let d = 0; d < docs.length; d++) {
      const mine = live.filter((i) => i.doc === d && i.active && i.overscroll !== "none");
      const x = mine.some((i) => i.overscroll === "x" || i.overscroll === "both");
      const y = mine.some((i) => i.overscroll === "y" || i.overscroll === "both");
      const expected = x && y ? "both" : x ? "x" : y ? "y" : null;
      const actual = docs[d]!.documentElement.getAttribute("data-phone-sim-overscroll");
      if (actual !== expected) return `step ${step} doc ${d}: overscroll ${actual} != ${expected}`;
      const swiping = live.some((i) => i.doc === d && i.pressing);
      if (docs[d]!.documentElement.hasAttribute("data-phone-sim-swiping") !== swiping) return `step ${step} doc ${d}: swiping marker`;
      if (!live.some((i) => i.doc === d && i.pressing) && spies[d]!.active().length !== 0) {
        return `step ${step} doc ${d}: ${spies[d]!.active().length} idle window listeners`;
      }
    }
    return null;
  };

  try {
    let step = 0;
    for (const op of ops) {
      step++;
      if (op.kind === "mount") {
        if (live.length >= 4) continue;
        const doc = docs[op.doc]!;
        const surface = doc.createElement("div");
        const target = doc.createElement("span");
        target.textContent = "pane";
        surface.append(target);
        doc.body.append(surface);
        const instance: Instance = {
          doc: op.doc,
          surface,
          target,
          active: op.active,
          overscroll: op.overscroll,
          sink: op.sink,
          release: null,
          detach: null,
          controller: op.viaController && lock === lockOverscroll && attach === attachMouseSwipe ? createFrameController(surface) : null,
          pressing: false,
        };
        live.push(instance);
        apply(instance);
      } else if (live.length > 0) {
        const instance = live[op.pick % live.length]!;
        // A new press anywhere in a document ends any press there.
        if (op.kind === "toggle") {
          if (instance.pressing) continue;
          instance.active = !instance.active;
          apply(instance);
        } else if (op.kind === "unmount") {
          if (instance.pressing) continue;
          instance.controller?.destroy();
          instance.release?.();
          instance.detach?.();
          instance.surface.remove();
          live.splice(live.indexOf(instance), 1);
        } else {
          for (const other of live) if (other.doc === instance.doc && other.pressing) other.pressing = false;
          const canSwipe = instance.active && instance.sink;
          t += 100;
          pointer(instance.target, "pointerdown", { x: 400, y: 300, t });
          pointer(instance.target, "pointermove", { x: 460, y: 300, t: t + 16 });
          instance.pressing = canSwipe;
          if (op.end === "escape") key(instance.target, "Escape", t + 20);
          if (op.end !== "hold") {
            pointer(instance.target, "pointerup", { x: 460, y: 300, t: t + 32, buttons: 0 });
            click(instance.target, 1, t + 40);
            instance.pressing = false;
          }
        }
      }
      const mismatch = check(step);
      if (mismatch !== null) return mismatch;
    }
    // End every press, unmount everything: the page is clean.
    for (const instance of live) if (instance.pressing) pointer(instance.target, "pointerup", { x: 460, y: 300, t: (t += 100), buttons: 0 });
    for (const instance of live.splice(0)) {
      instance.controller?.destroy();
      instance.release?.();
      instance.detach?.();
      instance.surface.remove();
    }
    return check(step + 1);
  } finally {
    spies.forEach((s) => s.restore());
    for (const d of docs) {
      d.documentElement.removeAttribute("data-phone-sim-overscroll");
      d.documentElement.removeAttribute("data-phone-sim-swiping");
    }
    void (second as unknown as { happyDOM?: { close(): Promise<void> } }).happyDOM?.close();
  }
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("several frames, two documents", () => {
  it("markers follow the reference counts and idle pages have no window listeners", async () => {
    await fc.assert(
      fc.property(fc.array(opArb, { minLength: 4, maxLength: 30 }), (ops) => run(ops, lockOverscroll, attachMouseSwipe) === null),
      { numRuns: 60 },
    );
  });

  it("a press listens on the window only while it lasts", () => {
    const win = document.defaultView as unknown as Win;
    const spy = spyListeners(win);
    document.body.innerHTML = `<div id="s"><span id="t">x</span></div>`;
    const surface = document.getElementById("s") as HTMLElement;
    const target = document.getElementById("t") as HTMLElement;
    const surfaces = Array.from({ length: 5 }, () => attachMouseSwipe(surface, { sink: recordingSink(() => 0).sink }));
    expect(spy.active()).toHaveLength(0);
    pointer(target, "pointerdown", { x: 400, y: 300, t: 0 });
    expect(spy.active().length).toBeGreaterThan(0);
    pointer(target, "pointermove", { x: 460, y: 300, t: 16 });
    pointer(target, "pointerup", { x: 460, y: 300, t: 32, buttons: 0 });
    click(target, 1, 40);
    expect(spy.active()).toHaveLength(0);
    surfaces.forEach((detach) => detach());
    spy.restore();
  });

  it("the second document's markers are its own", () => {
    const other = new HappyWindow() as unknown as Win;
    const a = lockOverscroll("x", document);
    const b = lockOverscroll("y", other.document);
    expect(document.documentElement.getAttribute("data-phone-sim-overscroll")).toBe("x");
    expect(other.document.documentElement.getAttribute("data-phone-sim-overscroll")).toBe("y");
    a();
    expect(other.document.documentElement.getAttribute("data-phone-sim-overscroll")).toBe("y");
    b();
  });
});

describe("several frames: red controls", () => {
  const fixed: Op[] = [
    { kind: "mount", doc: 0, overscroll: "x", sink: true, active: true, viaController: false },
    { kind: "mount", doc: 0, overscroll: "x", sink: true, active: true, viaController: false },
    { kind: "unmount", pick: 0 },
  ];

  it("a lock that clears its mark on any release fails", async () => {
    expect(run(fixed, naiveLock, attachMouseSwipe)).toMatch(/overscroll null != x/);
    let failed = false;
    try {
      await fc.assert(fc.property(fc.array(opArb, { minLength: 4, maxLength: 30 }), (ops) => run(ops, naiveLock, attachMouseSwipe) === null), { numRuns: 200, seed: 3 });
    } catch {
      failed = true;
    }
    expect(failed).toBe(true);
  });

  it("listening for moves on the window from mount fails", () => {
    expect(run([fixed[0]!], lockOverscroll, eagerAttach)).toMatch(/idle window listeners/);
  });
});

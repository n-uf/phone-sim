// Edge cases for the browser spec: landscape chrome under a swipe, narrow frames, sibling swipe surfaces and their
// click guard, and a scaled list with scrollbar gutters on both edges. The spec reads `window.phoneSimEdges`.
import "@n-uf/phone-sim/styles.css";
import "@n-uf/phone-sim/element/register";
import { attachMouseSwipe, type MouseSwipeSink } from "@n-uf/phone-sim/dom";
import type { PhoneSimElement } from "@n-uf/phone-sim/element";

const recorder = (calls: string[]): MouseSwipeSink => ({
  onStart: () => calls.push("start"),
  onMove: () => calls.push("move"),
  onEnd: () => calls.push("end"),
  onCancel: (e) => calls.push(`cancel:${e.reason}`),
});

const byId = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

const landscapeCalls: string[] = [];
byId<PhoneSimElement>("landscape").sink = recorder(landscapeCalls);

const aCalls: string[] = [];
const bCalls: string[] = [];
attachMouseSwipe(byId("surface-a"), { sink: recorder(aCalls) });
attachMouseSwipe(byId("surface-b"), { sink: recorder(bCalls) });

/** Every click that reaches the page's content: its target and its count (`detail`). */
const clicks: Array<{ readonly target: string; readonly detail: number }> = [];
byId("common").addEventListener("click", (event) => {
  clicks.push({ target: (event.target as Element).id, detail: event.detail });
});

const gutterCalls: string[] = [];
attachMouseSwipe(byId("gutter-surface"), { sink: recorder(gutterCalls), getScale: () => 0.8 });

Object.assign(window, {
  phoneSimEdges: { landscapeCalls, aCalls, bCalls, clicks, gutterCalls },
});

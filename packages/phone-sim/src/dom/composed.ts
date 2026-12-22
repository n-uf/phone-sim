// The composed tree: a node's parent is the slot it is assigned to, a shadow root's parent is its host, and anything
// else has its DOM parent. A node slotted from a closed shadow root has no `assignedSlot`, so the slots that may hold
// it are passed in and asked for their assigned nodes, which works from outside a closed root for a slot one holds.

import { isElement, isShadowRoot } from "./exclusions.js";

/** Whether a node is a `<slot>`, across documents and realms. */
export const isSlot = (node: unknown): node is HTMLSlotElement =>
  isElement(node) && (node.localName === "slot" || typeof (node as { readonly assignedNodes?: unknown }).assignedNodes === "function");

/** The `<slot>` elements inside `scope` (an element or a shadow root). */
export function slotsIn(scope: unknown): HTMLSlotElement[] {
  const query = (scope as { readonly querySelectorAll?: unknown } | null)?.querySelectorAll;
  if (typeof query !== "function") return [];
  return Array.from((scope as ParentNode).querySelectorAll("slot"));
}

/** The slot `node` is assigned to: its own `assignedSlot` (an open root's), or the first of `slots` holding it. */
function assignedSlotOf(node: Node, slots: readonly HTMLSlotElement[]): HTMLSlotElement | null {
  const open = (node as { readonly assignedSlot?: HTMLSlotElement | null }).assignedSlot;
  if (open != null) return open;
  for (const slot of slots) {
    if (slot === node || typeof slot.assignedNodes !== "function") continue;
    if (slot.assignedNodes().includes(node as ChildNode) || slot.assignedNodes({ flatten: true }).includes(node as ChildNode)) return slot;
  }
  return null;
}

/** `node`'s parent in the composed tree, its slot looked up among `slots` when its own root is closed. */
export function composedParent(node: Node, slots: readonly HTMLSlotElement[]): Node | null {
  const slot = assignedSlotOf(node, slots);
  if (slot !== null) return slot;
  if (isShadowRoot(node)) return node.host;
  return node.parentNode;
}

/**
 * Whether `node` is `surface` or below it in the composed tree: inside it, inside a shadow root under it, or slotted
 * into one of its slots. `pathSlots` are slots the node's events went through; the slots inside `surface` are always
 * asked. A node under a host the surface sits in but slotted elsewhere, or not slotted, is not below it.
 */
export function inComposedSubtree(node: Node, surface: HTMLElement, pathSlots: readonly HTMLSlotElement[] = []): boolean {
  const slots = Array.from(new Set([...pathSlots, ...slotsIn(surface)]));
  const seen = new Set<Node>();
  for (let cur: Node | null = node; cur !== null && !seen.has(cur); cur = composedParent(cur, slots)) {
    if (cur === surface || surface.contains(cur)) return true;
    seen.add(cur);
  }
  return false;
}

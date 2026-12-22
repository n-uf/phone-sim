// The composed tree: a node's parent is the slot it is assigned to, a shadow root's parent is its host, and anything
// else has its DOM parent. A node slotted from a closed shadow root has no `assignedSlot`, so the slots that may hold
// it are passed in and asked for their assigned nodes, which works from outside a closed root for a slot one holds.
//
// A form's controls shadow the form's own members by name: under `<input name="parentElement">`, `form.parentElement`
// is that input. So the tree is read here through the prototypes' getters, and a method that is not a function is
// taken from its prototype.

import { isElement, isShadowRoot } from "./exclusions.js";

/** Whether a value is a node, across documents and realms. */
export const isNode = (value: unknown): value is Node => typeof value === "object" && value !== null && typeof (value as { nodeType?: unknown }).nodeType === "number";

/** What the getter `name` on the prototype of `type` reads of `node`; `undefined` without that getter, or if it throws. */
function inherited(type: "Node" | "Element" | "Text", name: string, node: Node): unknown {
  try {
    const { prototype } = (globalThis as unknown as Record<string, { readonly prototype: object }>)[type]!;
    return Object.getOwnPropertyDescriptor(prototype, name)?.get?.call(node);
  } catch {
    return undefined;
  }
}

/** `node`'s root node. */
export function rootNodeOf(node: Node): Node {
  if (typeof node.getRootNode === "function") return node.getRootNode();
  try {
    return Node.prototype.getRootNode.call(node);
  } catch {
    return node;
  }
}

/** Whether `child` is `parent` or inside it, in one tree. */
export function containsNode(parent: Node, child: Node): boolean {
  if (typeof parent.contains === "function") return parent.contains(child);
  try {
    return Node.prototype.contains.call(parent, child);
  } catch {
    return false;
  }
}

/** `node`'s parent, if that is an element. */
export function parentElOf(node: Node): Element | null {
  const parent = inherited("Node", "parentElement", node);
  if (parent !== undefined) return parent as Element | null;
  const own: unknown = node.parentElement;
  return isElement(own) ? own : null;
}

/** `node`'s parent. */
export function parentNodeOf(node: Node): Node | null {
  const parent = inherited("Node", "parentNode", node);
  if (parent !== undefined) return parent as Node | null;
  const own: unknown = node.parentNode;
  return isNode(own) ? own : null;
}

/** The document `node` belongs to. */
export function ownerDocumentOf(node: Node): Document | null {
  const doc = inherited("Node", "ownerDocument", node);
  return doc !== undefined ? (doc as Document | null) : node.ownerDocument;
}

/** Whether `node` is in the page. */
export function isConnectedOf(node: Node): boolean {
  const connected = inherited("Node", "isConnected", node);
  return Boolean(connected !== undefined ? connected : node.isConnected);
}

/** Whether a node is a `<slot>`, across documents and realms. */
export const isSlot = (node: unknown): node is HTMLSlotElement =>
  isElement(node) && (node.localName === "slot" || typeof (node as { readonly assignedNodes?: unknown }).assignedNodes === "function");

/** The `<slot>` elements inside `scope` (an element or a shadow root). */
export function slotsIn(scope: unknown): HTMLSlotElement[] {
  const query = (scope as { readonly querySelectorAll?: unknown } | null)?.querySelectorAll;
  if (typeof query === "function") return Array.from((scope as ParentNode).querySelectorAll("slot"));
  try {
    return Array.from(Element.prototype.querySelectorAll.call(scope as Element, "slot")) as HTMLSlotElement[];
  } catch {
    return [];
  }
}

/** The slot `node` is assigned to: its own `assignedSlot` (an open root's), or the first of `slots` holding it. */
function assignedSlotOf(node: Node, slots: readonly HTMLSlotElement[]): HTMLSlotElement | null {
  const open = (node as { readonly assignedSlot?: unknown }).assignedSlot;
  if (isSlot(open)) return open;
  if (open != null) {
    const real = inherited(isElement(node) ? "Element" : "Text", "assignedSlot", node);
    if (isSlot(real)) return real;
  }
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
  return parentNodeOf(node);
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
    if (cur === surface || containsNode(surface, cur)) return true;
    seen.add(cur);
  }
  return false;
}

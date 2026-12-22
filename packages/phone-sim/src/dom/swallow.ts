// The click a swipe's press and release make, swallowed. One guard per window holds a claim for each binding whose
// swipe armed it (nested surfaces, or several bindings on the same element), so a binding that lets go of its own
// claim leaves the others armed; a swallowed click clears the whole guard and no listener outlives it.
//
// A surface in shadow roots is guarded at every boundary its click crosses: the window, and each shadow root from the
// outermost to the surface's own, each seeing the click's target as retargeted for it. A boundary swallows a click on
// an element holding the shadow host (or root) it encloses, or on the surface itself. A click on the host itself is
// swallowed only if the swipe's release made it: the release was under that host and outside the inner shadow tree's
// elements that hold the surface, so the browser's click lands on the host. A click elsewhere in a shadow root the
// surface sits in, open or closed, passes and keeps the claim.

import { isShadowRoot } from "./exclusions.js";

/** ms after a swipe's release during which its click is swallowed. */
export const CLICK_SWALLOW_MS = 100;

/** ms past the swallow window after which an unused guard takes its listeners off. */
const EXPIRY_SLACK_MS = 16;

/** A shadow root the surface sits in, and its host. */
interface Boundary {
  readonly root: ShadowRoot;
  readonly host: Element;
}

/** One binding's hold on a window's click guard: a click on `surface` (or holding it) by `until` is swallowed. */
export interface Claim {
  readonly surface: HTMLElement;
  /** An event timestamp. */
  readonly until: number;
  /** The surface's root node: the document, or its own shadow root. */
  readonly surfaceRoot: Node;
  /** The shadow roots the surface sits in, its own first, the outermost last. */
  readonly chain: readonly Boundary[];
  /** The shadow host the swipe's click lands on, if its release made it land on one. */
  swallowHost: Element | null;
  /** Ends the listeners that work out `swallowHost` while the release goes through the shadow roots. */
  readonly refine: AbortController | null;
}

interface Guard {
  /** The latest `until` of its claims. */
  until: number;
  readonly controller: AbortController;
  readonly claims: Set<Claim>;
  /** The shadow roots its click listeners are on. */
  readonly roots: Set<ShadowRoot>;
  timer: number | undefined;
}

const guards = new WeakMap<Window, Guard>();

/** The guard pending on `view`, if any. */
export const pendingSwallow = (view: Window): object | undefined => guards.get(view);

/** Takes `guard`'s listeners and timer off, if it is still `view`'s guard. */
function dispose(view: Window, guard: Guard): void {
  guard.controller.abort();
  if (guard.timer !== undefined && typeof view.clearTimeout === "function") view.clearTimeout(guard.timer);
  guard.timer = undefined;
  for (const claim of guard.claims) claim.refine?.abort();
  guard.claims.clear();
  guard.roots.clear();
  if (guards.get(view) === guard) guards.delete(view);
}

/**
 * With `claim`: lets go of that claim only; the guard stays armed for the claims left and goes with the last one.
 * Without: clears `view`'s whole guard.
 */
export function clearClickSwallow(view: Window, claim?: Claim): void {
  claim?.refine?.abort();
  const guard = guards.get(view);
  if (guard === undefined) return;
  if (claim === undefined) {
    dispose(view, guard);
    return;
  }
  if (!guard.claims.delete(claim)) return;
  if (guard.claims.size === 0) dispose(view, guard);
  else guard.until = Math.max(...Array.from(guard.claims, (c) => c.until));
}

/** Takes the guard's listeners off once its window has passed, whether or not a click came. */
function scheduleExpiry(view: Window, guard: Guard): void {
  if (typeof view.setTimeout !== "function") return;
  if (guard.timer !== undefined && typeof view.clearTimeout === "function") view.clearTimeout(guard.timer);
  guard.timer = view.setTimeout(() => dispose(view, guard), CLICK_SWALLOW_MS + EXPIRY_SLACK_MS);
}

const isNode = (value: unknown): value is Node => typeof value === "object" && value !== null && typeof (value as { nodeType?: unknown }).nodeType === "number";

/** Whether `node` is `host`, inside it, or inside a shadow tree under it. */
function holds(host: Element, node: Node): boolean {
  for (let n: Node | null = node; n !== null; ) {
    if (n === host || host.contains(n)) return true;
    const root = n.getRootNode();
    n = isShadowRoot(root) ? root.host : null;
  }
  return false;
}

/** Whether an element strictly inside `inner`'s root, above `inner`, holds `target`. */
function sharesAncestor(inner: Element, target: Node): boolean {
  for (let p = inner.parentElement; p !== null; p = p.parentElement) if (p.contains(target)) return true;
  return false;
}

/** The shadow roots `surface` sits in, its own first. */
function chainOf(surface: HTMLElement): Boundary[] {
  const chain: Boundary[] = [];
  for (let root = surface.getRootNode(); isShadowRoot(root); root = root.host.getRootNode()) chain.push({ root, host: root.host });
  return chain;
}

/**
 * Works out which host the swipe's click lands on from its release `up`, seen on the window: the outermost host
 * holding the release's target, narrowed as the release goes through each shadow root: to the inner host when it
 * goes on into it, to none when an element in that root holds both the release and the inner host (or the surface),
 * since the click then lands on that element.
 */
function refineSwallowHost(view: Window, claim: Claim, up: PointerEvent): void {
  const { chain, surface, refine } = claim;
  if (refine === null) return;
  const target = up.target;
  claim.swallowHost = null;
  if (isNode(target)) {
    for (let j = chain.length - 1; j >= 0; j -= 1) {
      if (holds(chain[j]!.host, target)) {
        claim.swallowHost = chain[j]!.host;
        break;
      }
    }
  }
  if (claim.swallowHost === null) {
    refine.abort();
    return;
  }
  const options = { capture: true, once: true, signal: refine.signal };
  for (let j = 0; j < chain.length; j += 1) {
    const { root } = chain[j]!;
    const inner: Element = j === 0 ? surface : chain[j - 1]!.host;
    root.addEventListener(
      "pointerup",
      (event: Event) => {
        const path = event.composedPath();
        if (path.includes(inner)) {
          claim.swallowHost = j === 0 ? null : inner;
          return;
        }
        const t = event.target;
        if (isNode(t) && t.getRootNode() === root && sharesAncestor(inner, t)) claim.swallowHost = null;
      },
      options,
    );
  }
  // The release has gone through every root once it bubbles back to the window. (Not a microtask: between the
  // listeners of an event from the browser, microtasks run.)
  view.addEventListener("pointerup", () => refine.abort(), { once: true, signal: refine.signal });
}

/** Whether `target` is an element holding `inner` (not `inner` itself), or `inner` itself when `claim`'s click lands there. */
const holdsOrLandsOn = (claim: Claim, target: unknown, inner: Element): boolean =>
  isNode(target) && ((target !== inner && target.contains(inner)) || (target === inner && claim.swallowHost === inner));

/** Whether `event` (a click seen at `boundary`, the window or one of the claim's shadow roots) is `claim`'s. */
function matches(claim: Claim, event: MouseEvent, boundary: EventTarget, view: Window): boolean {
  const { chain, surface } = claim;
  const target = event.target;
  const onSurface = (): boolean => event.composedPath().includes(surface) || (isNode(target) && (surface.contains(target) || target.contains(surface)));
  if (boundary === view) return chain.length === 0 ? onSurface() : holdsOrLandsOn(claim, target, chain[chain.length - 1]!.host);
  if (chain.length === 0) return false;
  if (boundary === claim.surfaceRoot) return onSurface();
  for (let j = 1; j < chain.length; j += 1) if (boundary === chain[j]!.root) return holdsOrLandsOn(claim, target, chain[j - 1]!.host);
  return false;
}

/** A plain primary left mouse press. */
const isPrimaryMouse = (event: PointerEvent): boolean => event.pointerType === "mouse" && event.button === 0 && event.isPrimary !== false;

/** Listens for clicks at `boundary` (the window or a shadow root) for `guard`. */
function listenAt(view: Window, guard: Guard, boundary: EventTarget): void {
  boundary.addEventListener(
    "click",
    (event: Event) => {
      // A claim whose limit has passed is spent: a click after it is the user's own.
      for (const c of guard.claims) {
        if (c.until < event.timeStamp) {
          guard.claims.delete(c);
          c.refine?.abort();
        }
      }
      if (guard.claims.size === 0) {
        dispose(view, guard);
        return;
      }
      guard.until = Math.max(...Array.from(guard.claims, (c) => c.until));
      // A click from the keyboard or from `element.click()` has no count; the release's own click may still come.
      if ((event as MouseEvent).detail === 0) return;
      let ours = false;
      for (const c of guard.claims) if (matches(c, event as MouseEvent, boundary, view)) ours = true;
      // A click on something else passes, and the claims stay for the swipe's own click.
      if (!ours) return;
      dispose(view, guard);
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    { capture: true, signal: guard.controller.signal },
  );
}

/** Listens at every shadow root of `claim` that `guard` does not listen at yet. */
function listenAtRoots(view: Window, guard: Guard, claim: Claim): void {
  for (const { root } of claim.chain) {
    if (guard.roots.has(root)) continue;
    guard.roots.add(root);
    listenAt(view, guard, root);
  }
}

/**
 * Swallows the next counted click on `surface` (or on an element holding it, where the browser sends a click whose
 * press and release were on different elements) if it comes by `until` (an event timestamp). `up`, the swipe's release
 * as the window saw it, tells a click on a shadow host the swipe made from one it did not. A click from the keyboard or
 * from `element.click()` (no count) passes and leaves the guard armed; a click elsewhere passes too. The guard removes
 * itself on the click it swallows, on the first click after all its claims' `until`, on the next left mouse press, and
 * a little after its window passes. Returns this binding's claim, so its owner can let go of it alone.
 */
export function armClickSwallow(view: Window, until: number, surface: HTMLElement, up?: PointerEvent): Claim {
  const chain = chainOf(surface);
  const claim: Claim = {
    surface,
    until,
    surfaceRoot: surface.getRootNode(),
    chain,
    swallowHost: null,
    refine: chain.length > 0 && up != null ? new AbortController() : null,
  };
  if (up != null) refineSwallowHost(view, claim, up);
  const existing = guards.get(view);
  if (existing !== undefined) {
    existing.claims.add(claim);
    existing.until = Math.max(existing.until, until);
    listenAtRoots(view, existing, claim);
    scheduleExpiry(view, existing);
    return claim;
  }
  const guard: Guard = { until, controller: new AbortController(), claims: new Set([claim]), roots: new Set(), timer: undefined };
  guards.set(view, guard);
  listenAt(view, guard, view);
  listenAtRoots(view, guard, claim);
  view.addEventListener(
    "pointerdown",
    (event: PointerEvent) => {
      if (isPrimaryMouse(event)) dispose(view, guard);
    },
    { capture: true, signal: guard.controller.signal },
  );
  scheduleExpiry(view, guard);
  return claim;
}

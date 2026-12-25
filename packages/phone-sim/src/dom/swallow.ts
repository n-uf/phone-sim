// The click a swipe's press and release make, swallowed. One guard per window holds a claim for each binding whose
// swipe armed it (nested surfaces, or several bindings on the same element), so a binding that lets go of its own
// claim leaves the others armed; a swallowed click spends every claim of its kind (from a release by the browser, or
// one made by script), and no listener outlives the last claim.
//
// A surface in shadow roots is guarded at every boundary its click crosses: the window, and each shadow root from the
// outermost to the surface's own, each seeing the click's target as retargeted for it. A boundary swallows a click on
// an element holding the shadow host (or root) it encloses, or on the surface itself. A click on the host itself is
// swallowed only if the swipe's release made it: the release was under that host and outside the inner shadow tree's
// elements that hold the surface, so the browser's click lands on the host. That host is worked out from where the
// release was let go, hit-testing the page whatever box the host draws, before the sink hears the swipe end (which may
// lay the page out again), then from the release itself as it goes through the roots; no other event changes it. A
// release held by pointer capture lands where the capture is: on no host when an element on the surface holds it, on
// the host that holds it, or on an element around them that holds it. A click elsewhere in a shadow root the surface
// sits in, open or closed, passes and keeps the claim. A claim armed by a release from the browser is never taken,
// spent, or cleared by a click or press made by script, even when mixed with a script-made claim on the same guard;
// and the browser's click goes to such a claim first, whatever boundary it waits at, and leaves the script-made ones
// armed for their own click.

import { composedParent, containsNode, inComposedSubtree, isNode, parentElOf, rootNodeOf, slotsIn } from "./composed.js";
import { isElement, isShadowRoot, methodOf } from "./exclusions.js";

/** ms after a swipe's release during which its click is swallowed. */
export const CLICK_SWALLOW_MS = 100;

/** ms past the swallow window after which an unused guard takes its listeners off. */
const EXPIRY_SLACK_MS = 16;

/** A shadow root the surface sits in, and its host. */
export interface Boundary {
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
  /** The release came from the browser: its click does too, so a click made by script is never this claim's. */
  readonly upTrusted: boolean;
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

/** Whether `claim` is still held by `view`'s pending guard. */
export const isClaimPending = (view: Window, claim: Claim): boolean => guards.get(view)?.claims.has(claim) ?? false;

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

/** Whether `node` is `host`, inside it, or inside a shadow tree under it. */
function holds(host: Element, node: Node): boolean {
  for (let n: Node | null = node; n !== null; ) {
    if (n === host || containsNode(host, n)) return true;
    const root = rootNodeOf(n);
    n = isShadowRoot(root) ? root.host : null;
  }
  return false;
}

/** Whether `el` draws a box holding the point `(x, y)`. */
function inRect(el: Element, x: number, y: number): boolean {
  try {
    const r = methodOf(el, "getBoundingClientRect").call(el);
    return r.width > 0 && r.height > 0 && x >= r.left && x < r.right && y >= r.top && y < r.bottom;
  } catch {
    return false;
  }
}

/** Whether an element strictly inside `inner`'s root, above `inner`, holds `target`. */
function sharesAncestor(inner: Element, target: Node): boolean {
  for (let p = parentElOf(inner); p !== null; p = parentElOf(p)) if (containsNode(p, target)) return true;
  return false;
}

/** The shadow roots `surface` sits in, its own first. */
function chainOf(surface: HTMLElement): Boundary[] {
  const chain: Boundary[] = [];
  for (let root = rootNodeOf(surface); isShadowRoot(root); root = rootNodeOf(root.host)) chain.push({ root, host: root.host });
  return chain;
}

/** The element in `root` that `node` is in or under, walking up the composed tree; `null` if none is. */
function elementIn(root: ShadowRoot, node: Node, slots: readonly HTMLSlotElement[]): Element | null {
  const seen = new Set<Node>();
  for (let cur: Node | null = node; cur !== null && !seen.has(cur); cur = composedParent(cur, slots)) {
    if (rootNodeOf(cur) === root && cur !== root) return cur as Element;
    seen.add(cur);
  }
  return null;
}

/**
 * Where in `root` a release on `node` lands, as the click it makes sees it (the press being in `inner`):
 * `"inner"` when it is in or under `inner`, `null` when an element of `root` holds both, or `root`'s host.
 */
function landing(root: ShadowRoot, host: Element, inner: Element, node: Node, slots: readonly HTMLSlotElement[]): "inner" | Element | null {
  const at = elementIn(root, node, slots);
  if (at === null) return host;
  if (at === inner || containsNode(inner, at)) return "inner";
  return sharesAncestor(inner, at) ? null : host;
}

/**
 * The host the swipe's click lands on, from where the release `up` was let go, worked out before the release goes
 * on: `null` for none, `undefined` when this cannot be told yet (the release is on the outermost host and the page
 * cannot be hit-tested there, or the hit test finds nothing of the host there). A release on a light-DOM element of
 * the outermost host lands on that host unless the element is slotted into the surface. A release on the host itself
 * is hit-tested in each shadow root from the outermost in, whatever box the host draws (none under `display:
 * contents`, or one its content overflows), following the release into the inner host as long as it is there: it
 * stops on the surface (none), on an element of a root holding the release and the inner host (none: the click lands
 * on that element), or else on that root's host; with nothing of a root under the release, on that host only if its
 * own box holds the release.
 */
function swallowHostAt(surface: HTMLElement, chain: readonly Boundary[], up: PointerEvent): Element | null | undefined {
  const target = up.target;
  if (!isNode(target)) return null;
  let outer = -1;
  for (let j = chain.length - 1; j >= 0; j -= 1) {
    if (holds(chain[j]!.host, target)) {
      outer = j;
      break;
    }
  }
  if (outer < 0) return null;
  const outerHost = chain[outer]!.host;
  const slots = Array.from(new Set(chain.flatMap(({ root }) => slotsIn(root))));
  if (target !== outerHost && containsNode(outerHost, target)) return inComposedSubtree(target, surface, slots) ? null : outerHost;
  const x = up.clientX;
  const y = up.clientY;
  for (let j = outer; j >= 0; j -= 1) {
    const { root, host } = chain[j]!;
    if (typeof root.elementFromPoint !== "function") return undefined;
    const hit = root.elementFromPoint(x, y);
    // Nothing of the page under the release: it is on the host's own box, if that holds it.
    if (hit === null) return inRect(host, x, y) ? host : undefined;
    const inner: Element = j === 0 ? surface : chain[j - 1]!.host;
    const at = elementIn(root, hit, slots);
    // Nothing of the root under the release: the host itself, or something outside it.
    if (at === null) return hit === host || inRect(host, x, y) ? host : undefined;
    if (at === inner || containsNode(inner, at)) {
      if (j === 0) return null;
      continue;
    }
    return sharesAncestor(inner, at) ? null : host;
  }
  return null;
}

/** What the click guard needs to know of a swipe's release, read before the sink hears the swipe end. */
export interface ReleasePlan {
  /** The surface's root node then. */
  readonly surfaceRoot: Node;
  /** The shadow roots the surface sat in then, its own first. */
  readonly chain: readonly Boundary[];
  /** The host the click lands on, from where the release was let go: `null` for none, `undefined` if not told yet. */
  readonly known: Element | null | undefined;
  /** An element held the pointer by capture: the click goes to it, and nothing more is worked out. */
  readonly captured: boolean;
}

/** Whether `node` is an element holding pointer `pointerId` by capture. */
function holdsCapture(node: unknown, pointerId: number): boolean {
  if (!isElement(node)) return false;
  try {
    return methodOf(node, "hasPointerCapture").call(node, pointerId);
  } catch {
    return false;
  }
}

/** Whether one of `start`'s ancestors in its own root holds pointer `pointerId` by capture. */
function ancestorHoldsCapture(start: Element, pointerId: number): boolean {
  for (let p = parentElOf(start); p !== null; p = parentElOf(p)) if (holdsCapture(p, pointerId)) return true;
  return false;
}

/**
 * Reads what the click guard needs of the release `up` (its composed `path` from the pressed node out to `surface`)
 * while the release is still where it was let go: before the sink hears the swipe end, which may lay the page out
 * again, move the surface, or take it out. The browser lets go of a capture once its `pointerup` is done, and the
 * page's hit test then may find something else, so both are read now. A capture held on the way to the surface keeps
 * the click there; one held by a shadow host the surface sits in puts the click on that host; one held by an element
 * around the surface or one of its hosts puts the click on that element, which holds the surface. Only the browser's
 * own pointer events are captured: a release made by script goes where it is sent, though the real pointer whose id it
 * shares is still held.
 */
export function prepareSwallow(surface: HTMLElement, path: readonly EventTarget[], up: PointerEvent | undefined): ReleasePlan {
  const surfaceRoot = rootNodeOf(surface);
  const chain = chainOf(surface);
  if (up == null) return { surfaceRoot, chain, known: null, captured: false };
  if (up.isTrusted === true) {
    const id = up.pointerId;
    if (path.some((node) => holdsCapture(node, id))) return { surfaceRoot, chain, known: null, captured: true };
    for (const { host } of chain) if (holdsCapture(host, id)) return { surfaceRoot, chain, known: host, captured: true };
    if (ancestorHoldsCapture(surface, id) || chain.some(({ host }) => ancestorHoldsCapture(host, id))) return { surfaceRoot, chain, known: null, captured: true };
  }
  return { surfaceRoot, chain, known: chain.length > 0 ? swallowHostAt(surface, chain, up) : null, captured: false };
}

/**
 * Works out which host the swipe's click lands on from its release `up`, seen on the window: `known`, from where it
 * was let go before the sink heard the swipe end (so a click made while a page listener stops the release is told
 * apart, whatever the sink does to the page), then from the release itself as it goes through each shadow root. Only
 * `up` itself counts there: another pointer's release, while this one is under way, changes nothing.
 */
function refineSwallowHost(view: Window, claim: Claim, up: PointerEvent, known: Element | null | undefined): void {
  const { chain, surface, refine } = claim;
  if (refine === null) return;
  claim.swallowHost = known ?? null;
  const target = up.target;
  // A release outside every host, or on a light-DOM element of the outermost one, needs nothing more.
  if (!isNode(target) || (known !== undefined && target !== chain[chain.length - 1]!.host)) {
    refine.abort();
    return;
  }
  const slots = Array.from(new Set(chain.flatMap(({ root }) => slotsIn(root))));
  const options = { capture: true, signal: refine.signal };
  for (let j = 0; j < chain.length; j += 1) {
    const { root, host } = chain[j]!;
    const inner: Element = j === 0 ? surface : chain[j - 1]!.host;
    root.addEventListener(
      "pointerup",
      (event: Event) => {
        if (event !== up) return;
        const path = event.composedPath();
        if (path.includes(inner)) {
          // Into the surface: settled. Into an inner host: the inner root's listener settles it, unless the release
          // is stopped first; then what the release's place told stands (going into the inner host does not put
          // the click on it).
          if (j === 0) claim.swallowHost = null;
          return;
        }
        const t = event.target;
        if (!isNode(t)) return;
        const at = path.find((node): node is Element => isNode(node) && rootNodeOf(node) === root && node !== root) ?? null;
        // Nothing of the root on the release's way: only the host itself, or the root, tells anything here.
        if (at === null && t !== host && t !== root) return;
        const where = landing(root, host, inner, at ?? t, slots);
        if (where === "inner") {
          if (j === 0) claim.swallowHost = null;
          return;
        }
        claim.swallowHost = where;
      },
      options,
    );
  }
  // The release has gone through every root once it bubbles back to the window. (Not a microtask: between the
  // listeners of an event from the browser, microtasks run.)
  view.addEventListener(
    "pointerup",
    (event: Event) => {
      if (event === up) refine.abort();
    },
    { signal: refine.signal },
  );
}

/** Whether `target` is an element holding `inner` (not `inner` itself), or `inner` itself when `claim`'s click lands there. */
const holdsOrLandsOn = (claim: Claim, target: unknown, inner: Element): boolean =>
  isNode(target) && ((target !== inner && containsNode(target, inner)) || (target === inner && claim.swallowHost === inner));

/** Whether `event` (a click seen at `boundary`, the window or one of the claim's shadow roots) is `claim`'s. */
function matches(claim: Claim, event: MouseEvent, boundary: EventTarget, view: Window): boolean {
  const { chain, surface } = claim;
  const target = event.target;
  const onSurface = (): boolean => event.composedPath().includes(surface) || (isNode(target) && (containsNode(surface, target) || containsNode(target, surface)));
  if (boundary === view) return chain.length === 0 ? onSurface() : holdsOrLandsOn(claim, target, chain[chain.length - 1]!.host);
  if (chain.length === 0) return false;
  if (boundary === claim.surfaceRoot) return onSurface();
  for (let j = 1; j < chain.length; j += 1) if (boundary === chain[j]!.root) return holdsOrLandsOn(claim, target, chain[j - 1]!.host);
  return false;
}

/**
 * Drops every claim from a release made by the browser (`dropTrusted`), or every one from a release made by script,
 * disposing `guard` only if no claims are left.
 */
function dropByTrust(view: Window, guard: Guard, dropTrusted: boolean): void {
  for (const c of guard.claims) {
    if (c.upTrusted !== dropTrusted) continue;
    guard.claims.delete(c);
    c.refine?.abort();
  }
  if (guard.claims.size === 0) dispose(view, guard);
  else guard.until = Math.max(...Array.from(guard.claims, (c) => c.until));
}

/** A plain primary left mouse press: the only kind that starts, ends or interrupts a mouse swipe. */
export const isPrimaryMouse = (event: PointerEvent): boolean => event.pointerType === "mouse" && event.button === 0 && event.isPrimary !== false;

/** Listens for clicks at `boundary` (the window or a shadow root) for `guard`. */
function listenAt(view: Window, guard: Guard, boundary: EventTarget): void {
  boundary.addEventListener(
    "click",
    (event: Event) => {
      // A click from the keyboard or from `element.click()` has no count; the release's own click may still come.
      if ((event as MouseEvent).detail === 0) return;
      const trusted = event.isTrusted === true;
      // First, a claim whose limit has passed is spent: a click after it is the user's own. A release from the browser
      // makes its click from the browser: a click made by script is not that one, and its time (late, after a sink kept
      // the page busy) says nothing of when the browser's click comes.
      for (const c of guard.claims) {
        if (c.upTrusted && !trusted) continue;
        if (c.until >= event.timeStamp) continue;
        guard.claims.delete(c);
        c.refine?.abort();
      }
      if (guard.claims.size === 0) {
        dispose(view, guard);
        return;
      }
      guard.until = Math.max(...Array.from(guard.claims, (c) => c.until));
      // Then the claims left are matched. A click from the browser belongs to the live claims of a browser's release
      // first, wherever they wait: a script-made release's claim, matching at an outer boundary, never takes it before
      // it enters the shadow root where such a claim is.
      let hasTrusted = false;
      if (trusted) {
        for (const c of guard.claims) {
          if (!c.upTrusted) continue;
          hasTrusted = true;
          break;
        }
      }
      let ours = false;
      let matchedTrusted = false;
      for (const c of guard.claims) {
        if (c.upTrusted && !trusted) continue;
        if (!c.upTrusted && hasTrusted) continue;
        if (!matches(c, event as MouseEvent, boundary, view)) continue;
        ours = true;
        if (c.upTrusted) matchedTrusted = true;
      }
      // A click on something else passes, and the claims stay for the swipe's own click.
      if (!ours) return;
      // One click spends one kind of claim: the click of the other kind of release may still come.
      dropByTrust(view, guard, trusted && matchedTrusted);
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
 * as the window saw it, tells a click on a shadow host the swipe made from one it did not; `plan`, read from that
 * release by {@link prepareSwallow} before the sink heard the swipe end, says where the click lands (read now without
 * it). A click from the keyboard or from `element.click()` (no count) passes and leaves the guard armed; a click
 * elsewhere passes too, and so does a click made by script when the release came from the browser, which never spends
 * or clears that claim however late it comes or even when mixed with a script-made claim. A browser click goes to the
 * live claims of a browser's release and spends those only: a script-made release's stay for the script's own click. The
 * guard removes itself once a click it swallows, or a script left mouse press, leaves it no claims, on the first click
 * after all its claims' `until`, on the next real left mouse press, and a little after its window passes. Returns this
 * binding's claim, so its owner can let go of it alone.
 */
export function armClickSwallow(view: Window, until: number, surface: HTMLElement, up?: PointerEvent, plan?: ReleasePlan): Claim {
  const resolved = plan ?? prepareSwallow(surface, [], up);
  const claim: Claim = {
    surface,
    until,
    surfaceRoot: resolved.surfaceRoot,
    chain: resolved.chain,
    swallowHost: resolved.known ?? null,
    upTrusted: up?.isTrusted === true,
    refine: resolved.chain.length > 0 && up != null && !resolved.captured ? new AbortController() : null,
  };
  if (up != null && !resolved.captured) refineSwallowHost(view, claim, up, resolved.known);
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
      if (!isPrimaryMouse(event)) return;
      if (event.isTrusted === true) dispose(view, guard);
      else dropByTrust(view, guard, false);
    },
    { capture: true, signal: guard.controller.signal },
  );
  scheduleExpiry(view, guard);
  return claim;
}

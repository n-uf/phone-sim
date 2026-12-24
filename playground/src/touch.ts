// The mouse as a finger, scene by scene, with a list of what the page inside hears. `scripts/touch-compare.mjs` drives
// it with real touch and with the mouse.
//
//   ?scene=<name>   the scene (default: list)
//   ?finger=off     no finger: the page as real touch meets it
//   ?spot=off       without the drawn fingertip
//   ?scale=0.5      the phone under a CSS scale
//   ?same           (scene "swipe") the finger on the swipe's own element instead of the phone
//   ?order=finger-first   (scene "swipe") the finger attached before the swipe
import { attachMouseSwipe } from "@n-uf/phone-sim/dom";
import { attachFinger, type AttachFingerOptions, type Finger } from "@n-uf/phone-sim/touch";

/** One event the page heard. `prevented` is read once its dispatch is over. */
interface Heard {
  readonly type: string;
  readonly target: string;
  readonly pointerType: string | null;
  readonly detail: number;
  readonly trusted: boolean;
  readonly cancelable: boolean;
  readonly x: number | null;
  readonly y: number | null;
  readonly t: number;
  readonly prevented: boolean;
}

const HEARD = [
  ..."pointerover pointerenter pointerdown pointermove pointerup pointercancel pointerout pointerleave gotpointercapture lostpointercapture".split(" "),
  ..."touchstart touchmove touchend touchcancel".split(" "),
  ..."mouseover mouseenter mousemove mousedown mouseup mouseout mouseleave click dblclick auxclick contextmenu".split(" "),
  ..."focusin focusout scrollend selectstart dragstart".split(" "),
];

const params = new URLSearchParams(location.search);
const phone = document.querySelector<HTMLElement>("#phone")!;
const page = document.querySelector<HTMLElement>("#page")!;
const output = document.querySelector<HTMLElement>("#events")!;
const nav = document.querySelector<HTMLElement>("#scenes")!;

const nameOf = (node: EventTarget | null): string => {
  if (node === null) return "";
  const element = node as Element;
  if (element.nodeType === 9) return "document";
  return element.id ? `#${element.id}` : (element.localName ?? "window");
};

const fill = (root: ParentNode, doc: Document): void => {
  const each = (selector: string, attribute: string, make: (index: number) => HTMLElement): void => {
    for (const box of root.querySelectorAll<HTMLElement>(selector)) {
      for (let i = 1; i <= Number(box.getAttribute(attribute)); i += 1) box.append(make(i));
    }
  };
  each("[data-rows]", "data-rows", (i) => {
    const row = doc.createElement("button");
    row.type = "button";
    row.className = "row";
    row.textContent = `Row ${i}`;
    return row;
  });
  const block = (className: string, text: string): HTMLElement => {
    const el = doc.createElement("div");
    el.className = className;
    el.textContent = text;
    return el;
  };
  each("[data-tiles]", "data-tiles", (i) => block("tile", `Tile ${i}`));
  each("[data-pages]", "data-pages", (i) => block("", `Page ${i}`));
};

const events: { event: Event; at: Omit<Heard, "prevented"> }[] = [];
const listen = (target: EventTarget): void => {
  for (const type of HEARD) {
    target.addEventListener(
      type,
      (event) => {
        const e = event as PointerEvent;
        events.push({
          event,
          at: {
            type,
            target: nameOf(e.target),
            pointerType: typeof e.pointerType === "string" ? e.pointerType : null,
            detail: e.detail ?? 0,
            trusted: e.isTrusted,
            cancelable: e.cancelable,
            x: typeof e.clientX === "number" ? e.clientX : null,
            y: typeof e.clientY === "number" ? e.clientY : null,
            t: e.timeStamp,
          },
        });
        show();
      },
      { capture: true, passive: true },
    );
  }
};

let drawing = false;
function show(): void {
  if (drawing) return;
  drawing = true;
  requestAnimationFrame(() => {
    drawing = false;
    const lines: string[] = [];
    for (const { at } of events.slice(-200)) {
      const line = `${at.type}${at.pointerType === null ? "" : ` (${at.pointerType})`}  ${at.target}`;
      const last = lines[lines.length - 1];
      if (last === line || last?.startsWith(`${line}  ×`)) lines[lines.length - 1] = `${line}  ×${Number(last.split("×")[1] ?? 1) + 1}`;
      else lines.push(line);
    }
    output.textContent = lines.join("\n");
    output.scrollTop = output.scrollHeight;
  });
}

const templates = Array.from(document.querySelectorAll<HTMLTemplateElement>("template[data-scene]"));
const wanted = params.get("scene") ?? "list";
const template = templates.find((t) => t.dataset.scene === wanted) ?? templates[0]!;
for (const t of templates) {
  const link = document.createElement("a");
  link.href = `?scene=${t.dataset.scene}`;
  link.textContent = t.dataset.title ?? "";
  if (t === template) link.setAttribute("aria-current", "page");
  nav.append(link);
}
page.append(template.content.cloneNode(true));
fill(page, document);
// A framed page is listened to from inside its own window.
if (page.querySelector("#frame") === null) listen(page);

const scale = Number(params.get("scale") ?? 1);
if (scale !== 1) phone.classList.add("scaled");

/** What the mouse swipe of the "swipe" scene did. */
const swipes: string[] = [];
const surface = page.querySelector<HTMLElement>("#swipe");
const options: AttachFingerOptions = { spot: params.get("spot") !== "off" };
const wantsFinger = params.get("finger") !== "off";
const target = params.has("same") && surface !== null ? surface : phone;
let finger: Finger | null = null;
const attach = (): void => {
  const frame = page.querySelector<HTMLIFrameElement>("#frame");
  finger = frame !== null ? attachFinger(frame.contentWindow!, options) : attachFinger(target, options);
};

const frame = page.querySelector<HTMLIFrameElement>("#frame");
if (frame !== null) {
  const css = document.querySelector("style")!.textContent;
  frame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Framed</title><style>${css} body{padding:0;background:#fff}</style></head><body><h1 style="padding:18px">A page of its own</h1><div data-rows="30"></div></body></html>`;
  await new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
  fill(frame.contentDocument!, frame.contentDocument!);
  if (wantsFinger) attach();
  listen(frame.contentWindow!);
} else if (wantsFinger && params.get("order") === "finger-first") attach();
if (surface !== null && params.get("swipe") !== "off") {
  attachMouseSwipe(surface, {
    sink: {
      onStart: () => swipes.push("start"),
      onMove: (e) => void (surface.style.translate = `${e.dx}px`),
      onEnd: (e) => {
        swipes.push(`end ${e.direction}`);
        surface.style.translate = "";
      },
      onCancel: (e) => {
        swipes.push(`cancel ${e.reason}`);
        surface.style.translate = "";
      },
    },
  });
}
if (wantsFinger && finger === null) attach();

const lab = {
  swipes,
  /** The events heard since the last `clear()`. */
  heard: (): Heard[] => events.map(({ event, at }) => ({ ...at, prevented: event.defaultPrevented })),
  clear: (): void => void (events.length = 0),
  finger: () => finger,
  attach,
  attachFinger,
  attachMouseSwipe,
  ready: true,
};
export type TouchLab = typeof lab;
(window as unknown as { touchLab: TouchLab }).touchLab = lab;

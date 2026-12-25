// The buttons of the home page: small phones on their side, of metal and glass, standing in the room at the phone's own angle.
// The buttons are plain ones with a face in CSS (src/styles/home.css); this draws the bodies on a canvas under them, by a
// shader that follows each ray to a rounded slab, so every edge is smooth at every angle. The lit one has its screen on, the
// other lights up under the pointer. All of a page's bodies are drawn by one WebGL context, and nothing runs while nothing moves.

type Vec = readonly [number, number, number];
type Matrix = readonly number[];
interface Spring {
  x: number;
  v: number;
  to: number;
}
interface Pane {
  readonly button: HTMLElement;
  readonly text: HTMLElement;
  readonly lit: boolean;
  /** The arrow's middle, from the button's, and which: 0 none, 1 on, 2 out. */
  readonly go: Vec;
  /** The box in the group, by its middle. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** How far it has turned to the viewer and lit up, how far it is pressed in, and where on it the pointer is. */
  readonly on: Spring;
  readonly press: Spring;
  readonly at: readonly [Spring, Spring];
}

const RAD = Math.PI / 180;
const rotX = (a: number): Matrix => [1, 0, 0, 0, Math.cos(a * RAD), -Math.sin(a * RAD), 0, Math.sin(a * RAD), Math.cos(a * RAD)];
const rotY = (a: number): Matrix => [Math.cos(a * RAD), 0, Math.sin(a * RAD), 0, 1, 0, -Math.sin(a * RAD), 0, Math.cos(a * RAD)];
const mul = (a: Matrix, b: Matrix): Matrix => a.map((_, i) => [0, 1, 2].reduce((sum, k) => sum + a[3 * Math.floor(i / 3) + k] * b[3 * k + (i % 3)], 0));
const apply = (m: Matrix, [x, y, z]: Vec): Vec => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** How far the viewer is, half the body's depth, how far the canvas reaches past the buttons for their light, all in px. */
const [FAR, DEEP, REACH] = [760, 5, 58];
/** How it stands at rest: turned like the phone beside the words, and tipped a little back. */
const [YAW, PITCH] = [-19, 7];
/** A glint passes over a group now and then: after so long at rest, for so long (ms). */
const [WAITS, PASSES] = [6200, 1500];

const VERTEX = `#version 300 es
uniform vec2 uSize;
out vec2 vAt;
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.;
  vAt = vec2(p.x, -p.y) * uSize * .5;
  gl_Position = vec4(p, 0, 1);
}`;

// Everything is in the button's px, y down and z to the viewer. `d` is always a distance from a surface.
const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform mat3 uTurn;
uniform vec3 uHalf;
uniform float uNear, uPx, uLit, uOn, uPress, uGlint;
uniform vec2 uAt, uLamp;
uniform vec3 uGo;
uniform vec3 uTint, uVivid, uStrong, uDeep, uMetal;
in vec2 vAt;
out vec4 colour;

// How round the metal is, how wide it shows from the front, and the black between it and the screen.
const float FAR = ${FAR}., SOFT = 1.5, LIP = 1.7, RIM = 1.7;

// A phone's outline: its corners leave the straight sooner than a circle's.
float outline(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r, o = max(q, 0.);
  return min(max(q.x, q.y), 0.) + pow(pow(o.x, 2.5) + pow(o.y, 2.5), .4) - r;
}
float radius() { return uHalf.y * .62; }
float body(vec3 p) {
  vec2 w = vec2(outline(p.xy, uHalf.xy - SOFT, radius() - SOFT), abs(p.z) - uHalf.z + SOFT);
  return min(max(w.x, w.y), 0.) + length(max(w, 0.)) - SOFT;
}
// Over as much as a pixel sees: an edge finer than that would break up into dots.
vec3 normalAt(vec3 p) {
  vec2 e = vec2(1, -1) * max(.12, uPx * .5);
  return normalize(e.xyy * body(p + e.xyy) + e.yyx * body(p + e.yyx) + e.yxy * body(p + e.yxy) + e.xxx * body(p + e.xxx));
}
// The room, as metal and glass see it: a long soft lamp above, a narrow one at the left, and the coloured wall at the right.
float lamp(vec3 r) {
  return smoothstep(.05, .95, dot(r, normalize(vec3(-.34 + uLamp.x * .5, -.86 + uLamp.y * .3, .42))));
}
float tube(vec3 r) {
  float a = r.x + r.y * .35 - uLamp.x * .5;
  return exp(-pow((a + .3) / .075, 2.)) + .45 * exp(-pow((a + .52) / .035, 2.));
}
float wall(vec3 r) { return pow(max(dot(r, normalize(vec3(.9, .18, .38))), 0.), 3.); }

float segment(vec2 p, vec2 a, vec2 b) {
  vec2 v = b - a;
  return length(p - a - v * clamp(dot(p - a, v) / dot(v, v), 0., 1.));
}
// The arrow after the words: its head goes on the way it points, and its end stays where it is.
float arrow(vec2 p) {
  vec2 q = p - uGo.xy;
  if (uGo.z > 1.5) q = mat2(.7071, .7071, -.7071, .7071) * q;
  float on = 3.6 * uOn, tip = 6.6 + on;
  float d = segment(q, vec2(-6.8, 0), vec2(tip, 0));
  return min(d, segment(vec2(q.x, abs(q.y)), vec2(tip, 0), vec2(tip - 4.8, 4.8))) - .9;
}

void main() {
  vec3 eye = transpose(uTurn) * vec3(0, 0, FAR - uNear), ray = transpose(uTurn) * normalize(vec3(vAt, -FAR));
  float t = FAR - uNear - uHalf.x * .5 - 40., near = 1e3;
  vec3 p = eye;
  // A ray that passes close by is shaded where it came closest: an edge is then as smooth as what it is the edge of.
  for (int i = 0; i < 72; i++) {
    vec3 q = eye + ray * t;
    float d = body(q);
    if (d < near) { near = d; p = q; }
    if (d < .004 || d > near + 24.) break;
    t += max(d * .9, .012);
  }
  // As much of the pixel as the body covers. What it doesn't cover has its light.
  float cover = clamp(1. - near / uPx, 0., 1.);
  vec2 edge = smoothstep(vec2(0), vec2(30), uSize * .5 - abs(vAt));
  float power = uLit * (.86 + .34 * uOn) + (1. - uLit) * uOn * .74;
  vec3 light = (uVivid * exp(-near / 5.) * .2 + mix(uStrong, uVivid, .45) * exp(-near / 19.) * .24) * power * edge.x * edge.y;

  vec3 col = vec3(0);
  if (cover > 0.) {
    vec3 n = normalAt(p), seen = uTurn * reflect(ray, n);
    float facing = clamp(dot(n, -ray), 0., 1.);
    float fresnel = .04 + .96 * pow(1. - facing, 5.);
    float d = outline(p.xy, uHalf.xy, radius()), soft = max(uPx * .6, .35);
    // the band: metal of the finish, brushed along its length, with the lamps in it
    float above = lamp(seen);
    vec3 pale = mix(uMetal, vec3(1), .62);
    vec3 metal = uMetal * (.5 + .8 * above + .55 * wall(seen)) + pale * (.7 * above * above + .34 * tube(seen)) + uVivid * .2 * wall(seen);
    metal *= .62 + .38 * smoothstep(-uHalf.z, uHalf.z * .7, p.z);
    // the glass lies in it: first its black border, then the screen
    float front = smoothstep(soft, -soft, d + LIP) * smoothstep(.8, .97, n.z);
    float screen = smoothstep(soft, -soft, d + LIP + RIM);
    vec2 at = p.xy / uHalf.xy;
    float across = at.x * .5 + .5 + at.y * .07 - uOn * .06;
    vec3 shines = mix(mix(vec3(1), uTint, smoothstep(.02, .42, across)), uVivid, smoothstep(.34, 1.04, across));
    shines *= 1. - .07 * smoothstep(-.2, 1., at.y);
    // off, it is nearly black; it wakes from where the pointer is
    float from = exp(-dot((p.xy - uAt * uHalf.xy) * vec2(1, 1.5), (p.xy - uAt * uHalf.xy) * vec2(1, 1.5)) / (900. + 26000. * uOn * uOn));
    vec3 off = mix(vec3(.012, .006, .008), uDeep, .72);
    vec3 wakes = mix(uStrong, uVivid, .1 + .3 * smoothstep(-1., 1., at.x)) * (.74 + .2 * at.x * .5);
    vec3 dark = mix(off, wakes, smoothstep(0., 1., uOn) * clamp(from + uOn * .5, 0., 1.));
    vec3 face = mix(vec3(.012, .008, .01), mix(dark, shines, uLit), screen);
    if (uGo.z > .5) face = mix(face, mix(uTint, uDeep, uLit), smoothstep(uPx * .55, -uPx * .55, arrow(p.xy)));
    // what the glass mirrors: the lamp as a slanting streak, which slides as it turns, and the glint that passes
    float slant = p.x + p.y * .62, stands = (uLamp.x * .9 - seen.x * 2.25 - .92) * uHalf.x;
    // with sharp edges, as a window's: a broad band and a narrow one beside it
    float streak = smoothstep(-21., -17., slant - stands) * smoothstep(19., 13., slant - stands) + .6 * smoothstep(23., 25., slant - stands) * smoothstep(31., 28.5, slant - stands);
    float glint = exp(-pow((slant - (uGlint * 2.6 - 1.3) * uHalf.x) / 15., 2.));
    float down = .4 + .6 * smoothstep(1., -1., at.y);
    face += mix(uTint, vec3(1), .5) * (streak * mix(.085, .2, uLit) * down + glint * mix(.13, .42, uLit));
    // the lamp above, in the upper half of the dark glass
    face += uTint * (1. - uLit) * .05 * smoothstep(.5, -1., at.y) * screen;
    face += mix(uTint, vec3(1), .5) * fresnel * (.2 + above);
    col = mix(metal, face, front);
    // the ground edge of the glass takes the lamp first
    float line = smoothstep(soft + .5, 0., abs(d + LIP)) * smoothstep(.8, .97, n.z);
    col += pale * line * (.12 + .5 * smoothstep(.4, -1., at.y) + .5 * glint);
    col *= 1. - .12 * uPress;
  }
  // Half a step of noise, or the light would fall off in rings.
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
  vec3 all = mix(light, clamp(col, 0., 1.), cover) + grain / 255.;
  float alpha = max(cover, max(light.r, max(light.g, light.b)) * (1. - cover));
  colour = vec4(min(all, vec3(alpha)) , alpha);
}`;

const NAMES = ["uSize", "uTurn", "uHalf", "uNear", "uPx", "uLit", "uOn", "uPress", "uGlint", "uAt", "uLamp", "uGo", "uTint", "uVivid", "uStrong", "uDeep", "uMetal"] as const;
interface Painter {
  readonly gl: WebGL2RenderingContext;
  readonly at: Readonly<Record<(typeof NAMES)[number], WebGLUniformLocation | null>>;
}

/** One context for all the groups of a page. `null`: this browser has none, and the faces in CSS stay. */
let shared: Painter | null | undefined;
function painter(): Painter | null {
  if (shared !== undefined) return shared;
  shared = null;
  const gl = document.createElement("canvas").getContext("webgl2", { alpha: true, antialias: false, depth: false, premultipliedAlpha: true });
  if (gl === null) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (shader === null) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  // A browser under pressure takes the context away: then the faces in CSS are there again.
  gl.canvas.addEventListener("webglcontextlost", () => {
    shared = null;
    for (const root of document.querySelectorAll<HTMLElement>(".panes[data-drawn]")) delete root.dataset.drawn;
  });
  shared = { gl, at: Object.fromEntries(NAMES.map((name) => [name, gl.getUniformLocation(program, name)])) as Painter["at"] };
  return shared;
}

export function drawPanes(root: HTMLElement, still: MediaQueryList): void {
  const canvas = document.createElement("canvas");
  const picture = canvas.getContext("2d");
  if (picture === null || painter() === null) return;
  canvas.setAttribute("aria-hidden", "true");
  root.prepend(canvas);

  const spring = (): Spring => ({ x: 0, v: 0, to: 0 });
  const panes: Pane[] = [...root.querySelectorAll<HTMLElement>("a, button")].map((button) => {
    const text = button.querySelector(".pane-text") as HTMLElement;
    // The arrow's box, 16 px wide, is the last of the words.
    const go = text.querySelector<SVGElement>(".pane-go")?.dataset.go;
    return {
      button, text, lit: button.dataset.lit !== undefined, go: go === undefined ? [0, 0, 0] : [text.offsetWidth / 2 - 8, 1, go === "out" ? 2 : 1],
      x: 0, y: 0, w: 1, h: 1, on: spring(), press: spring(), at: [spring(), spring()],
    };
  });
  // The words leave the flow (they are drawn twice as large), so each button keeps the width they gave it.
  const widths = panes.map(({ button }) => getComputedStyle(button).width);
  panes.forEach(({ button }, i) => (button.style.width = widths[i]));
  const look = [spring(), spring()] as const;
  const springs = [...look, ...panes.flatMap(({ on, press, at }) => [on, press, ...at])];

  /* ---------- where the buttons are ---------- */
  let ratio = 1;
  const measure = (): void => {
    const zoom = root.getBoundingClientRect().width / Math.max(1, root.offsetWidth);
    ratio = Math.min((devicePixelRatio || 1) * zoom, 3);
    canvas.width = Math.round((root.offsetWidth + 2 * REACH) * ratio);
    canvas.height = Math.round((root.offsetHeight + 2 * REACH) * ratio);
    for (const pane of panes) {
      const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = pane.button;
      Object.assign(pane, { x: offsetLeft + offsetWidth / 2, y: offsetTop + offsetHeight / 2, w: offsetWidth, h: offsetHeight });
    }
  };

  /** The room's colours as they are now: they glide when a finish is picked, and the glass with them. */
  const css = getComputedStyle(root);
  const read = (name: string): Vec => {
    const text = css.getPropertyValue(name).trim();
    const all = text.startsWith("#") ? [1, 3, 5].map((at) => parseInt(text.slice(at, at + 2), 16)) : (text.match(/[\d.]+/g) ?? [0, 0, 0]).map(Number);
    return [all[0] / 255, all[1] / 255, all[2] / 255];
  };

  /* ---------- the picture ---------- */
  let glint = 0;
  const paint = (): void => {
    const brush = painter();
    if (brush === null) return;
    const { gl, at } = brush;
    const sheet = gl.canvas as HTMLCanvasElement;
    // It only ever grows: every new size is a new buffer.
    if (sheet.width < canvas.width || sheet.height < canvas.height) {
      sheet.width = Math.max(sheet.width, canvas.width);
      sheet.height = Math.max(sheet.height, canvas.height);
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(at.uPx, 1 / ratio);
    gl.uniform2f(at.uLamp, look[0].x * 0.42 + scrollY / 1400, look[1].x * 0.4);
    for (const [name, of] of [["uTint", "--tint"], ["uVivid", "--vivid"], ["uStrong", "--strong"], ["uDeep", "--deep"], ["uMetal", "--metal"]] as const) gl.uniform3fv(at[name], read(of));
    panes.forEach(({ text, lit, go, x, y, w, h, on, press, at: [px, py] }, i) => {
      const [turned, sunk] = [on.x, press.x];
      const rot = mul(
        rotX(PITCH * (1 - turned) - 5 * look[1].x * (1 - turned) - 7 * py.x * turned - 5 * py.x * sunk),
        rotY(YAW * (1 - turned) + 6 * look[0].x * (1 - turned) + 7 * px.x * turned + 4 * px.x * sunk),
      );
      const near = 15 * turned - 17 * sunk;
      const [wide, high] = [w + 2 * REACH, h + 2 * REACH];
      gl.viewport(Math.round((x - w / 2) * ratio), Math.round(sheet.height - (y + h / 2 + 2 * REACH) * ratio), Math.round(wide * ratio), Math.round(high * ratio));
      gl.uniform2f(at.uSize, wide, high);
      gl.uniformMatrix3fv(at.uTurn, true, rot);
      gl.uniform3f(at.uHalf, w / 2, h / 2, DEEP);
      gl.uniform1f(at.uNear, near);
      gl.uniform1f(at.uLit, lit ? 1 : 0);
      gl.uniform1f(at.uOn, clamp(turned, 0, 1.15));
      gl.uniform1f(at.uPress, clamp(sunk, 0, 1));
      gl.uniform1f(at.uGlint, glint * 1.5 - 0.25 - 0.22 * i);
      gl.uniform2f(at.uAt, px.x, py.x);
      gl.uniform3fv(at.uGo, go);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // the words lie on the glass
      const O = apply(rot, [0, 0, DEEP]);
      const k = 1 - (O[2] + near) / FAR;
      const column = (v: Vec): string => `${v[0] / k},${v[1] / k},0,${-v[2] / FAR / k}`;
      text.style.transform = `matrix3d(${column(apply(rot, [0.5, 0, 0]))},${column(apply(rot, [0, 0.5, 0]))},0,0,1,0,${O[0] / k},${O[1] / k},0,1)`;
    });
    picture.clearRect(0, 0, canvas.width, canvas.height);
    picture.drawImage(sheet, 0, 0, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    root.dataset.drawn = "";
  };

  /* ---------- what moves ---------- */
  let raf = 0;
  let last = 0;
  /** Until then the room's colours glide. */
  let painting = 0;
  let glides = 0;
  /** How long a picture takes here: a machine that draws slowly gets no glint of its own accord. */
  let slow = 0;
  const tick = (now: number): void => {
    const gap = last === 0 ? 1000 / 60 : now - last;
    let dt = Math.min(gap / 1000, 0.05);
    slow = slow * 0.8 + gap * 0.2;
    last = now;
    let busy = now < painting;
    for (; dt > 1e-6; dt -= 1 / 240) {
      const step = Math.min(dt, 1 / 240);
      for (const s of springs) {
        s.v += (120 * (s.to - s.x) - 17.5 * s.v) * step;
        s.x += s.v * step;
        if (Math.abs(s.to - s.x) < 0.0015 && Math.abs(s.v) < 0.015) {
          s.x = s.to;
          s.v = 0;
        } else busy = true;
      }
    }
    if (glides > 0) {
      const part = clamp((now - glides) / PASSES, 0, 1);
      glint = part < 1 ? part * part * (3 - 2 * part) : 0;
      if (part < 1) busy = true;
      else glides = 0;
    }
    paint();
    raf = busy ? requestAnimationFrame(tick) : 0;
    if (busy) return;
    last = 0;
    rest();
  };
  const wake = (): void => {
    if (still.matches) {
      for (const s of springs) {
        s.x = s.to;
        s.v = 0;
      }
      paint();
    } else if (raf === 0) raf = requestAnimationFrame(tick);
  };

  let seen = false;
  let timer = 0;
  const rest = (): void => {
    clearTimeout(timer);
    if (!seen || still.matches || slow > 34) return;
    timer = window.setTimeout(() => {
      if (document.hidden) return rest();
      if (raf === 0) glides = performance.now();
      wake();
    }, WAITS);
  };
  new IntersectionObserver((entries) => {
    seen = (entries.at(-1) as IntersectionObserverEntry).isIntersecting;
    if (seen) wake();
    else clearTimeout(timer);
  }).observe(root);

  // The lamp stands still in the room, so what mirrors it changes while one scrolls by and looks around.
  addEventListener("scroll", () => seen && !still.matches && wake(), { passive: true });
  addEventListener("pointermove", (event) => {
    if (!seen || event.pointerType === "touch" || still.matches) return;
    const box = root.getBoundingClientRect();
    look[0].to = clamp((event.clientX - box.left - box.width / 2) / (innerWidth / 2), -1, 1);
    look[1].to = clamp((event.clientY - box.top - box.height / 2) / (innerHeight / 2), -1, 1);
    wake();
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => {
    look[0].to = look[1].to = 0;
    wake();
  });

  for (const { button, on, press, at } of panes) {
    const send = (one: Spring, to: number): void => {
      one.to = to;
      wake();
    };
    const point = ({ clientX, clientY }: PointerEvent, jump: boolean): void => {
      const box = button.getBoundingClientRect();
      [(clientX - box.left) / box.width, (clientY - box.top) / box.height].forEach((v, i) => {
        at[i].to = clamp(v * 2 - 1, -1, 1);
        if (jump) at[i].x = at[i].to;
      });
      wake();
    };
    button.addEventListener("pointerenter", (event) => {
      // It lights up from the side one comes from.
      point(event, on.x < 0.05);
      send(on, 1);
    });
    button.addEventListener("pointermove", (event) => point(event, false));
    button.addEventListener("pointerleave", () => {
      press.to = 0;
      send(on, button.matches(":focus-visible") ? 1 : 0);
    });
    button.addEventListener("focus", () => {
      if (!button.matches(":focus-visible")) return;
      at[0].to = at[1].to = 0;
      send(on, 1);
    });
    button.addEventListener("blur", () => {
      press.to = 0;
      send(on, 0);
    });
    button.addEventListener("pointerdown", () => send(press, 1));
    for (const type of ["pointerup", "pointercancel"]) button.addEventListener(type, () => send(press, 0));
    button.addEventListener("dragstart", (event) => event.preventDefault());
  }
  new MutationObserver(() => {
    painting = performance.now() + 700;
    wake();
  }).observe(document.documentElement, { attributeFilter: ["data-colour"] });
  new ResizeObserver(() => {
    measure();
    paint();
  }).observe(root);
  measure();
  paint();
}

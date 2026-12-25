// The buttons of the home page: thick panes of glass with two corners cut off, standing in the room and running off towards the
// phone, their words afloat in front of them. The buttons are plain ones with a face in CSS (src/styles/home.css); this draws the glass
// on a canvas under them, by a shader that follows each ray to a pane and on through it, so its far edges are seen through it and
// every edge is smooth at every angle. The first one shines, the others are clear. All of a page's panes are drawn by one WebGL
// context, and nothing runs while nothing moves.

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

/** How far the viewer is, half the glass's depth, how far the canvas reaches past the buttons for their light, all in px. */
const [FAR, DEEP, REACH] = [760, 5, 58];
/**
 * How it stands at rest: its left edge is near, in line with the words above it, and it runs off towards the phone, seen a
 * little from below, so its line rises. The same in src/styles/home.css (`--turn`).
 */
const [YAW, PITCH] = [24, -13];
/** A glint passes over a group now and then: after so long at rest, for so long (ms). */
const [WAITS, PASSES] = [6200, 1700];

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
uniform float uNear, uPx, uLit, uOn, uPress, uGlint, uRun;
uniform vec2 uAt, uLamp;
uniform vec3 uTint, uSoft, uVivid, uStrong, uDeep;
in vec2 vAt;
out vec4 colour;

// How round the edges are ground.
const float FAR = ${FAR}., SOFT = .7;

float cut() { return uHalf.y * .55; }
// How far a point is from the box and from the two cuts, at the top right and at the bottom left.
vec2 sides(vec2 p, vec2 b, float c) {
  vec2 q = abs(p) - b;
  return vec2(min(max(q.x, q.y), 0.) + length(max(q, 0.)), (abs(p.y - p.x) - b.x - b.y + c) * .70711);
}
// The outline: the corners between them are broken by a hair, as with any glass that one may touch.
float outline(vec2 p, vec2 b, float c) {
  vec2 s = sides(p, b, c);
  float h = max(1.8 - abs(s.x - s.y), 0.) / 1.8;
  return max(s.x, s.y) + h * h * .45;
}
float body(vec3 p) {
  vec2 w = vec2(outline(p.xy, uHalf.xy - SOFT, cut() - SOFT * .586), abs(p.z) - uHalf.z + SOFT);
  return min(max(w.x, w.y), 0.) + length(max(w, 0.)) - SOFT;
}
// Over as much as a pixel sees: an edge finer than that would break up into dots.
vec3 normalAt(vec3 p) {
  vec2 e = vec2(1, -1) * max(.12, uPx * .5);
  return normalize(e.xyy * body(p + e.xyy) + e.yyx * body(p + e.yyx) + e.yxy * body(p + e.yxy) + e.xxx * body(p + e.xxx));
}
// The room, as glass sees it: a long soft lamp above, and the coloured wall at the right.
float lamp(vec3 r) {
  return smoothstep(.05, .95, dot(r, normalize(vec3(-.42 + uLamp.x * .5, -.8 + uLamp.y * .3, .42))));
}
float wall(vec3 r) { return pow(max(dot(r, normalize(vec3(.9, .18, .38))), 0.), 3.); }
// How far round the outline the nearest point is, from 0 to 1: it starts at the cut at the top right and goes against the clock.
float round_(vec2 p) {
  p.x = -p.x;
  vec2 b = uHalf.xy;
  float c = cut(), best = 1e6, at = 0., all = 0.;
  vec2 v[6] = vec2[6](vec2(-b.x + c, -b.y), vec2(b.x, -b.y), vec2(b.x, b.y - c), vec2(b.x - c, b.y), vec2(-b.x, b.y), vec2(-b.x, -b.y + c));
  for (int i = 0; i < 6; i++) {
    vec2 a = v[i], e = v[(i + 1) % 6] - a;
    float long_ = length(e), k = clamp(dot(p - a, e) / (long_ * long_), 0., 1.), d = length(p - a - e * k);
    if (d < best) { best = d; at = all + k * long_; }
    all += long_;
  }
  return at / all;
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
  // As much of the pixel as the pane covers. What it doesn't cover has its light.
  float cover = clamp(1. - near / uPx, 0., 1.);
  vec2 edge = smoothstep(vec2(0), vec2(30), uSize * .5 - abs(vAt));
  float power = mix(.16 + .62 * uOn, .9 + .4 * uOn, uLit);
  vec3 light = (uVivid * exp(-near / 5.) * .17 + mix(uStrong, uVivid, .5) * exp(-near / 18.) * .25) * power * edge.x * edge.y;

  // What the glass gives of its own, and how much of what is behind it that hides.
  vec3 col = vec3(0);
  float veil = 0.;
  if (cover > 0.) {
    vec3 n = normalAt(p), seen = uTurn * reflect(ray, n), white = mix(uTint, vec3(1), .55);
    float facing = clamp(dot(n, -ray), 0., 1.), fresnel = .04 + .96 * pow(1. - facing, 5.), above = lamp(seen);
    float front = smoothstep(.55, .95, n.z);
    vec2 s = sides(p.xy, uHalf.xy, cut()), at = p.xy / uHalf.xy;
    float d = max(s.x, s.y);

    // On through the glass, bent as glass bends it, to where it leaves: by the far face or by a side.
    vec3 in_ = refract(ray, n, 1. / 1.45), q = p + in_ * .4;
    for (int i = 0; i < 28; i++) {
      float far = -body(q);
      if (far < .02) break;
      q += in_ * max(far, .05);
    }
    vec3 m = normalAt(q);
    float aside = 1. - smoothstep(.25, .75, abs(m.z));
    // A side seen from within throws back what the pane holds of light, and more of it towards the lamp.
    vec3 within = mix(uVivid, uTint, .35 + .65 * lamp(uTurn * -m)) * (.35 + .65 * lamp(uTurn * -m));
    // the far edge, seen through the glass
    float back = smoothstep(.9 + uPx, .35, abs(outline(q.xy, uHalf.xy, cut()) + .8)) * (1. - aside) * smoothstep(.5, .9, -m.z);

    /* the face */
    float slope = clamp((at.x * uHalf.x + at.y * uHalf.y) / (uHalf.x + uHalf.y) * .5 + .5, 0., 1.);
    vec3 shines = mix(mix(vec3(1), uTint, smoothstep(0., .4, slope)), uVivid, smoothstep(.32, 1.02, slope));
    // Held against the light, a thick pane is paler towards its edges.
    shines = mix(shines, vec3(1), .3 * exp(d / 5.) + .22 * aside);
    shines *= 1. - .06 * smoothstep(-.1, 1., at.y);
    // The clear one has only a breath of colour, and lights up from where the pointer is.
    vec2 off = (p.xy - uAt * uHalf.xy) * vec2(1, 1.4);
    float wakes = uOn * exp(-dot(off, off) / (700. + 9000. * uOn));
    float breath = mix(.16, .07, smoothstep(0., .5, slope)) + .08 * smoothstep(.5, 1., slope);
    vec3 clear = mix(uTint, uVivid, smoothstep(0., .5, slope)) * (breath + .05 * uOn) + mix(uStrong, uVivid, .12) * (wakes * .42 + .12 * uOn);
    clear += within * aside * (.34 + .24 * uOn) + uTint * back * (.24 + .2 * uOn);
    float hides = .3 + .2 * uOn + .16 * aside;

    /* the ground sides, where one looks onto them from outside: bright at the near edge, dark at the far one */
    float deep = smoothstep(-uHalf.z, uHalf.z, p.z);
    vec3 side = mix(mix(uVivid, uStrong, .5) * .3, mix(uSoft, white, uLit * .6 + .4 * above), deep * (.35 + .65 * lamp(uTurn * n)) + .12);
    vec3 face = mix(clear, shines, uLit);
    col = mix(side * mix(.75, 1., uLit), face, front);
    veil = mix(mix(.62, .97, uLit), mix(hides, .985, uLit), front);

    /* what the glass mirrors: the lamp as a slanting band with a narrow one beside it, which slide as it turns; the glint that passes */
    float slant = p.x + p.y * .62, stands = (uLamp.x * .9 + seen.x * 2.1 - .98) * uHalf.x;
    float streak = smoothstep(-22., -16., slant - stands) * smoothstep(20., 11., slant - stands) + .55 * smoothstep(24., 26.5, slant - stands) * smoothstep(33., 29.5, slant - stands);
    float glint = exp(-pow((slant - (uGlint * 2.6 - 1.3) * uHalf.x) / 16., 2.));
    vec3 mirrors = white * front * (streak * mix(.13, .26, uLit) * (.45 + .55 * smoothstep(1., -1., at.y)) + glint * mix(.2, .45, uLit)) + white * fresnel * (.22 + above) * mix(.8, 1., front);

    /* the near edge: a hairline, brighter towards the lamp, and wider on the cuts, where it thins out towards their ends */
    float fromCut = s.y - s.x, onCut = smoothstep(-1.2, 1.2, fromCut);
    float along = abs(p.x + p.y - sign(p.x) * (uHalf.x - uHalf.y)) / cut();
    float thick = mix(.95, 2.3 * sqrt(max(1. - along * along, .06)), onCut);
    float line = smoothstep(uPx * .6, -uPx * .6, abs(d + thick * .5) - thick * .5) * front;
    vec2 out_ = onCut > .5 ? vec2(.7071, -.7071) * sign(p.x - p.y) : (abs(p.x) - uHalf.x > abs(p.y) - uHalf.y ? vec2(sign(p.x), 0) : vec2(0, sign(p.y)));
    float bright = .56 + .34 * dot(out_, normalize(vec2(-.45 - uLamp.x * .5, -.9)));
    bright = mix(bright + .2 * uOn, 1., max(onCut, uLit * .75));
    col += mix(uTint, vec3(1), max(uLit, onCut * .7)) * line * bright * mix(.9, 1., uLit) * (1. - col * .6);
    // the cuts shine a little into the glass beside them
    col += white * onCut * exp(d / 2.6) * front * mix(.22, .1, uLit);
    veil = max(veil, line * bright);
    // under the pointer a light runs round the edge once, with a tail
    float behind = fract(uRun * 1.08 - round_(p.xy));
    float runs = exp(-behind * 9.) * smoothstep(0., .02, behind) * smoothstep(0., .06, uRun) * smoothstep(1., .8, uRun);
    float glow = exp(-abs(d + .6) / 1.5) + .4 * exp(-abs(d) / 5.);
    vec3 comet = mix(uTint, vec3(1), .6) * runs * glow * mix(1., .55, uLit);
    col += comet + mirrors;
    veil = max(veil, max(comet.r, mirrors.r));
    col *= 1. - .14 * uPress;
  }
  // Half a step of noise, or the light would fall off in rings.
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
  col = clamp(col, 0., 1.);
  // Clear glass adds its light to what is behind it, and hides a part of that.
  float hide = cover * max(veil, max(col.r, max(col.g, col.b)) * .9);
  vec3 all = light * (1. - cover * mix(.5, 1., uLit)) + col * cover + grain / 255.;
  float alpha = clamp(max(hide, max(all.r, max(all.g, all.b))), 0., 1.);
  colour = vec4(clamp(all, vec3(0), vec3(alpha)), alpha);
}`;

const NAMES = ["uSize", "uTurn", "uHalf", "uNear", "uPx", "uLit", "uOn", "uPress", "uGlint", "uRun", "uAt", "uLamp", "uTint", "uSoft", "uVivid", "uStrong", "uDeep"] as const;
const COLOURS = [["uTint", "--tint"], ["uSoft", "--soft"], ["uVivid", "--vivid"], ["uStrong", "--strong"], ["uDeep", "--deep"]] as const;
interface Painter {
  readonly gl: WebGL2RenderingContext;
  readonly at: Readonly<Record<(typeof NAMES)[number], WebGLUniformLocation | null>>;
}

/** One context for all the groups of a page. `null`: this browser has none, and the faces in CSS stay. */
let shared: Painter | null | undefined;
/** What takes each group that is drawn back to its faces in CSS. */
const ends: (() => void)[] = [];
/** And all of them, for good. */
const giveUp = (): void => {
  shared = null;
  for (const end of ends.splice(0)) end();
};
/** Without a graphics card a picture can take half a second, and holds up the whole page: so many in a row are enough (ms). */
const [LONG, ENOUGH] = [100, 4];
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
    if (import.meta.env.DEV && !gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  // A browser under pressure takes the context away: then the faces in CSS are there again.
  gl.canvas.addEventListener("webglcontextlost", giveUp);
  shared = { gl, at: Object.fromEntries(NAMES.map((name) => [name, gl.getUniformLocation(program, name)])) as Painter["at"] };
  return shared;
}

export function drawPanes(root: HTMLElement, still: MediaQueryList): void {
  const canvas = document.createElement("canvas");
  const picture = canvas.getContext("2d");
  if (picture === null || painter() === null) return;
  canvas.setAttribute("aria-hidden", "true");
  root.prepend(canvas);
  const life = new AbortController();
  const { signal } = life;

  const spring = (): Spring => ({ x: 0, v: 0, to: 0 });
  const panes: Pane[] = [...root.querySelectorAll<HTMLElement>("a, button")].map((button) => ({
    button, text: button.querySelector(".pane-text") as HTMLElement, lit: button.dataset.lit !== undefined,
    x: 0, y: 0, w: 1, h: 1, on: spring(), press: spring(), at: [spring(), spring()],
  }));
  const look = [spring(), spring()] as const;
  const springs = [...look, ...panes.flatMap(({ on, press, at }) => [on, press, ...at])];

  /* ---------- where the buttons are ---------- */
  let ratio = 1;
  let fixed = false;
  /** Whether there is something to draw: a group that isn't on the page at this width has no size. */
  const measure = (): boolean => {
    if (root.offsetWidth === 0) return false;
    // The words leave the flow (they are drawn twice as large), so each button keeps the width they gave it.
    if (!fixed) {
      const widths = panes.map(({ button }) => getComputedStyle(button).width);
      panes.forEach(({ button }, i) => (button.style.width = widths[i]));
      fixed = true;
    }
    const zoom = root.getBoundingClientRect().width / root.offsetWidth;
    ratio = Math.min((devicePixelRatio || 1) * zoom, 3);
    canvas.width = Math.round((root.offsetWidth + 2 * REACH) * ratio);
    canvas.height = Math.round((root.offsetHeight + 2 * REACH) * ratio);
    for (const pane of panes) {
      const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = pane.button;
      Object.assign(pane, { x: offsetLeft + offsetWidth / 2, y: offsetTop + offsetHeight / 2, w: offsetWidth, h: offsetHeight });
    }
    return true;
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
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(at.uPx, 1 / ratio);
    gl.uniform2f(at.uLamp, look[0].x * 0.42 + scrollY / 1400, look[1].x * 0.4);
    for (const [name, of] of COLOURS) gl.uniform3fv(at[name], read(of));
    panes.forEach(({ text, lit, x, y, w, h, on, press, at: [px, py] }, i) => {
      const [turned, sunk] = [on.x, press.x];
      // Under the pointer it turns most of the way to the viewer, and follows the hand from there.
      const rot = mul(
        rotX(PITCH * (1 - 0.75 * turned) - 6 * look[1].x * (1 - turned) - 6 * py.x * turned - 5 * py.x * sunk),
        rotY(YAW * (1 - 0.72 * turned) + 7 * look[0].x * (1 - turned) + 7 * px.x * turned + 4 * px.x * sunk),
      );
      const near = 16 * turned - 20 * sunk;
      const [wide, high] = [w + 2 * REACH, h + 2 * REACH];
      gl.viewport(Math.round((x - w / 2) * ratio), Math.round(sheet.height - (y + h / 2 + 2 * REACH) * ratio), Math.round(wide * ratio), Math.round(high * ratio));
      gl.uniform2f(at.uSize, wide, high);
      gl.uniformMatrix3fv(at.uTurn, true, rot);
      gl.uniform3f(at.uHalf, w / 2, h / 2, DEEP);
      gl.uniform1f(at.uNear, near);
      gl.uniform1f(at.uLit, lit ? 1 : 0);
      gl.uniform1f(at.uOn, clamp(turned, 0, 1.1));
      gl.uniform1f(at.uRun, clamp(turned, 0, 1));
      gl.uniform1f(at.uPress, clamp(sunk, 0, 1));
      gl.uniform1f(at.uGlint, glint * 1.5 - 0.25 - 0.22 * i);
      gl.uniform2f(at.uAt, px.x, py.x);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // the words float in front of the glass, and a little more so when it turns to one
      const lifts = DEEP + 7 + 7 * turned - 6 * sunk;
      // Afloat they would be seen beside the middle of the glass: most of that is taken back.
      const O = apply(rot, [(rot[6] / rot[8]) * lifts * 0.8, (rot[7] / rot[8]) * lifts * 0.8, lifts]);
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
  /** How many in a row took far too long. */
  let late = 0;
  const tick = (now: number): void => {
    const gap = last === 0 ? 1000 / 60 : now - last;
    late = gap > LONG ? late + 1 : 0;
    if (late === ENOUGH) return giveUp();
    let dt = Math.min(gap / 1000, 0.05);
    slow = slow * 0.8 + gap * 0.2;
    last = now;
    let busy = now < painting;
    for (; dt > 1e-6; dt -= 1 / 240) {
      const step = Math.min(dt, 1 / 240);
      for (const s of springs) {
        s.v += (120 * (s.to - s.x) - 18.5 * s.v) * step;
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
  /** Whether it is in the window, or nearly. What changes until then is drawn when it comes. */
  let seen = false;
  const wake = (): void => {
    if (!seen) return;
    if (still.matches) {
      for (const s of springs) {
        s.x = s.to;
        s.v = 0;
      }
      paint();
    } else if (raf === 0) raf = requestAnimationFrame(tick);
  };

  let timer = 0;
  const rest = (): void => {
    clearTimeout(timer);
    if (!seen || document.hidden || still.matches || slow > 34) return;
    timer = window.setTimeout(() => {
      if (raf === 0) glides = performance.now();
      wake();
    }, WAITS);
  };
  const stop = (): void => {
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    raf = last = glides = glint = 0;
  };
  const sight = new IntersectionObserver((entries) => {
    seen = (entries.at(-1) as IntersectionObserverEntry).isIntersecting;
    if (seen) wake();
    else stop();
  }, { rootMargin: "60px" });
  sight.observe(root);
  document.addEventListener("visibilitychange", rest, { signal });

  // The lamp stands still in the room, so what mirrors it changes while one scrolls by and looks around.
  addEventListener("scroll", () => still.matches || wake(), { passive: true, signal });
  addEventListener("pointermove", (event) => {
    if (!seen || event.pointerType === "touch" || still.matches) return;
    const box = root.getBoundingClientRect();
    look[0].to = clamp((event.clientX - box.left - box.width / 2) / (innerWidth / 2), -1, 1);
    look[1].to = clamp((event.clientY - box.top - box.height / 2) / (innerHeight / 2), -1, 1);
    wake();
  }, { passive: true, signal });
  document.documentElement.addEventListener("pointerleave", () => {
    look[0].to = look[1].to = 0;
    wake();
  }, { signal });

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
    }, { signal });
    button.addEventListener("pointermove", (event) => point(event, false), { signal });
    button.addEventListener("pointerleave", () => {
      press.to = 0;
      send(on, button.matches(":focus-visible") ? 1 : 0);
    }, { signal });
    button.addEventListener("focus", () => {
      if (!button.matches(":focus-visible")) return;
      at[0].to = at[1].to = 0;
      send(on, 1);
    }, { signal });
    button.addEventListener("blur", () => {
      press.to = 0;
      send(on, 0);
    }, { signal });
    button.addEventListener("pointerdown", () => send(press, 1), { signal });
    for (const type of ["pointerup", "pointercancel"]) button.addEventListener(type, () => send(press, 0), { signal });
    button.addEventListener("dragstart", (event) => event.preventDefault(), { signal });
  }
  const colours = new MutationObserver(() => {
    painting = performance.now() + 700;
    wake();
  });
  colours.observe(document.documentElement, { attributeFilter: ["data-colour"] });
  const sizes = new ResizeObserver(() => measure() && paint());
  sizes.observe(root);
  if (measure()) paint();

  ends.push(() => {
    seen = false;
    stop();
    life.abort();
    for (const one of [sight, colours, sizes]) one.disconnect();
    canvas.remove();
    delete root.dataset.drawn;
    for (const { button, text } of panes) button.style.width = text.style.transform = "";
  });
}

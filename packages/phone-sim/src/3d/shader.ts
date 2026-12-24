// The phone's two shaders. The build strips their comments and spaces (`scripts/build.mjs`), so they can be read here.
// Lengths are the body's own units; `vP` is a point of the part, `vW` the same point in px from the phone's centre.

import { CORNER } from "./mesh.js";

export const VERTEX = `#version 300 es
layout(location = 0) in vec3 p;
layout(location = 1) in vec3 n;
layout(location = 2) in vec2 l;
layout(location = 3) in float m;
uniform mat3 R; uniform vec3 T; uniform float S, P; uniform vec2 H;
out vec3 vP, vN, vW; out vec2 vL; flat out float vM;
void main() {
  vec3 w = R * p * S + T;
  float k = P - w.z, a = P * .35, b = P * 1.65;
  vP = p; vN = R * n; vW = w; vL = l; vM = m;
  gl_Position = vec4(w.x * P / H.x, -w.y * P / H.y, (b + a) / (b - a) * k - 2. * a * b / (b - a), k);
}`;

/**
 * What stands between two @ is only for a torch that is lit: a program of its own has it. Even unused, it would change
 * a pixel here and there, as the compiler puts the rest together in another way.
 */
export const FRAGMENT = `#version 300 es
precision highp float;
in vec3 vP, vN, vW; in vec2 vL; flat in float vM;
uniform mat3 R;
uniform float P, crease;         // perspective, 1 for a foldable
uniform vec3 metal, back, room;  // the paint, in linear light
uniform vec4 scA, scB, body;     // the front and back display: middle, half width, half height, radius; the part's body
uniform float rB;                // the back display's radius at the hinge
uniform vec3 port;               // the middle of the edge; has a port; has antenna lines
uniform vec2 open;               // how far the front and the back display let the page through
uniform sampler2D mark;
uniform vec3 glow; uniform float halo; // the ring's light, and how much of it or of the torch's bloom is there
uniform float cover;             // how much the ring covers what is under it
@uniform vec4 torch;@            // how bright the torch is, and where on its part
out vec4 o;

// A soft box of light, and a panel of it in the room, seen along d.
float soft(float x, float h, float s) { return (1. - smoothstep(max(h - s, 0.), h + s, abs(x))) * h / (h + s * .45); }
float light(vec3 d, vec3 c, vec2 h, float s) {
  c = normalize(c);
  vec3 u = normalize(cross(vec3(0., 1., .013), c)), v = cross(c, u);
  float z = dot(d, c);
  vec2 q = vec2(dot(d, u), dot(d, v)) / max(z, .06);
  return step(0., z) * soft(q.x, h.x, s) * soft(q.y, h.y, s) * smoothstep(0., .25, z);
}
// The room along d, blurred by r.
vec3 env(vec3 d, float r) {
  float s = .03 + r;
  vec3 c = mix(vec3(dot(room, vec3(.3, .5, .2))), room, .35) * (.42 - .25 * d.y) + .022;
  c += vec3(1., .985, .96) * 3.1 * light(d, vec3(-.80, -.42, .52), vec2(.34, .95), s);
  c += vec3(.93, .96, 1.) * 4.2 * light(d, vec3(1., -.10, -.02), vec2(.11, 1.7), s * .8);
  c += 2.6 * light(d, vec3(.1, -1., .22), vec2(1.3, .26), s);
  c += 2. * light(d, vec3(-1., .05, -.42), vec2(.10, 1.5), s * .8);
  c += .55 * light(d, vec3(.35, .12, 1.), vec2(.8, 1.), s * 1.3);
  return c;
}
// Distances to a rounded box and to a pill, and an edge one screen pixel wide.
float boxed(vec2 p, vec2 h, float r) {
  vec2 q = abs(p) - (h - r);
  if (q.x < 0. || q.y < 0.) return max(q.x, q.y) - r;
  return pow(pow(q.x, ${CORNER}) + pow(q.y, ${CORNER}), 1. / ${CORNER}) - r;
}
float pill(vec2 p, vec2 h) { return length(vec2(max(abs(p.x) - h.x + h.y, 0.), p.y)) - h.y; }
float edge(float d) { float w = fwidth(d); return 1. - smoothstep(-w * .75, w * .75, d); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 tone(vec3 x) { x = (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14); return pow(clamp(x, 0., 1.), vec3(1. / 2.2)); }
// The ring, light only: a hairline along its top, fine ticks that leave room for four words, and a brighter place in front.
vec4 ring() {
  vec3 n = normalize(vN);
  float t = vL.x, y = vL.y, w = max(fwidth(t), 1e-4), h = max(fwidth(y), 1e-4), near = step(0., n.z), dim = near * .7 + .3;
  float here = exp(-n.x * n.x * 26.) * near, word = smoothstep(9., 12., abs(mod(t + 45., 90.) - 45.));
  float five = 1. - smoothstep(.5, 1.4, abs(mod(t + 2.5, 5.) - 2.5) / w), ten = 1. - smoothstep(.5, 1.4, abs(mod(t + 7.5, 15.) - 7.5) / w);
  float top = 1. - smoothstep(.7, 1.7, abs(y - h) / h), low = 1. - smoothstep(.7, 1.7, abs(1. - y - h) / h);
  float a = top * .95 + low * .22 + (.05 + .16 * here) * (1. - y) * dim;
  a += word * smoothstep(5., 2., w) * dim * (five * step(.60, y) * .5 + ten * step(.34, y) * .7);
  a *= near > .5 ? mix(.62, 1., here) : .30;
  // Up to a cover of .3 it is light, that covers little of what is under it; from there on it turns into ink.
  // Ink takes a fifth more to stand out on white as light does on black.
  float ink = clamp((cover - .30) / .70, 0., 1.), full = min(a * (1.2 + .6 * here), 1.);
  return vec4(mix(glow * a * (1. + .5 * here), pow(glow, vec3(1. / 2.2)) * full, ink), mix(a * min(cover, .30), full, ink)) * halo;
}
// The torch's bloom: white in the middle, warmer outwards. Seen from the side it is wider, and the sheet it lies on flatter.
@vec4 bloom() {
  float side = dot(normalize(vN), normalize(vec3(0., 0., P) - vW)), d = dot(vL, vL) * (1. + .5 * side), e = exp(-d * 15.);
  return vec4(1., .74 + .23 * e, .44 + .46 * e, .6) * clamp((exp(-d * 60.) + .5 * e + .2 * exp(-d * 4.)) * (1. - d) * min(side * 5., 1.) * halo, 0., 1.);
}@

void main() {
  if (vM > 9.5) { o = @vM > 11. ? bloom() : @ring(); return; }
  vec3 n = normalize(vN), V = normalize(vec3(0., 0., P) - vW);
  if (dot(n, V) < 0.) n = normalize(n - V * dot(n, V) * 1.01);
  vec3 r = normalize(reflect(-V, n) + vec3(vW.xy, 0.) * 2.1 / P), ln = normalize(n + vec3(vW.xy, 0.) * 1.5 / P);
  float f5 = pow(1. - max(dot(n, V), 0.), 5.), a = 1.;
  vec3 c;
  vec2 b2 = vec2(vP.x - body.z, vP.y);
  float grain = 1. + (hash(floor(vP.xy * 1.2) + floor(vP.z * 1.2) * 7.) - .5) * .046;
  if (vM < .5) { // metal: antenna lines, the port and its holes, a fine grain
    float dark = 1., side = smoothstep(body.x - 6., body.x - 3., abs(b2.x)), cap = smoothstep(body.y - 6., body.y - 3., abs(b2.y));
    float line = side * edge(abs(abs(b2.y) - (body.y - body.w)) - 2.6) + cap * edge(abs(abs(b2.x) - (body.x - body.w)) - 2.6);
    vec3 b = mix(metal, metal * .62 + .03, clamp(line, 0., 1.) * port.z);
    if (port.y > 0. && vP.y > body.y - 2.) {
      vec2 q = vec2(b2.x, vP.z - port.x);
      float d = pill(q, vec2(27., 9.6));
      dark *= 1. - .96 * edge(d);
      b = mix(b, b * 1.5, edge(abs(d - .9) - .7));
      vec2 h = vec2(abs(q.x) - 85., q.y);
      h.x -= clamp(floor(h.x / 13. + .5), -2., 2.) * 13.;
      dark *= 1. - .96 * edge(length(h) - 4.);
    }
    vec3 F = b + (1. - b) * f5 * .55;
    c = (env(r, .30) * F * .92 + env(ln, .8) * b * .62) * dark;
    c *= grain;
  } else if (vM < 1.5) { // glass: black around the display, only its reflection over the page
    bool outer = vP.z < -1. && crease > 0.;
    vec4 sc = outer ? scB : scA;
    vec2 q = vP.xy - vec2(sc.x, 0.);
    if (crease > 0. && !outer) { float x = vP.x / 16.; r = reflect(-V, normalize(n + R[0] * x * exp(-x * x) * .16)); }
    float F = .005 + .95 * f5, hole = edge(boxed(q, sc.yz, outer && q.x > 0. ? rB : sc.w));
    vec3 e = env(r, .02);
    c = .0022 + e * F;
    if (crease <= 0.) c *= 1. - .8 * edge(pill(vP.xy - vec2(0., -sc.z - 7.4), vec2(46., 1.7)));
    c = mix(c, e * F * .62, hole);
    a = mix(1., clamp(F * .9, 0., .55), hole * (outer ? open.y : open.x));
  } else if (vM < 2.5) { // the back glass and the mark on it
    float F = .05 + .95 * f5;
    float t = texture(mark, clamp(vec2(.5 - b2.x / 300., .5 + (vP.y - body.y * .32 * step(crease, 0.)) / 150.), 0., 1.)).a;
    c = env(ln, .8) * back * .92 + env(r, .26) * F * .55 + env(r, .5) * back * .6;
    c = mix(c, dot(back, vec3(.33)) > .3 ? c * .62 : env(r, .12) * mix(metal, vec3(1.), .35) * .6 + env(ln, .8) * mix(back, vec3(1.), .3) * .55, t * .85);
    c *= grain;
  } else if (vM < 3.5) { // a camera: rings at two depths behind coated glass
    vec3 v = transpose(R) * V;
    vec2 par = v.xy / max(-v.z, .25), q0 = vL / 39.4, q1 = q0 + par * .16, q2 = q0 + par * .34;
    float d1 = length(q1), d2 = length(q2), in2 = 1. - smoothstep(.50, .53, d2);
    c = .006 + vec3(.026, .027, .032) * (1. - smoothstep(0.,.03, abs(d1 - .80) - .012)) + .01 * smoothstep(.62, .80, d1) * (1. - smoothstep(.80, .82, d1));
    vec3 rr = reflect(-V, normalize(R * normalize(vec3(q2 * 1.15, -1.))));
    vec3 coat = mix(vec3(.30, .22, .95), vec3(.10, .55, .75), smoothstep(-.4, .5, q2.y + q2.x * .5));
    c += in2 * (env(rr, .05) * coat * .045 + vec3(.002, .002, .007));
    c += in2 * vec3(.35, .28, .9) * .07 * (1. - smoothstep(0.,.11, length(q2 - vec2(.13, -.15))));
    c += vec3(.03, .03, .045) * (1. - smoothstep(0.,.02, abs(d2 - .51) - .006));
    c *= 1. - .85 * (1. - smoothstep(.16, .24, d2));
    c += env(r, .02) * (.010 + .95 * f5);
    // The torch glints in the glass, on the side it is on.
    @vec2 to = torch.yz - vP.xy, e = normalize(to), g = vec2(dot(q0, e) * 16. - 10., (q0.x * e.y - q0.y * e.x) * 4.);
    c += vec3(290., 250., 190.) * torch.x * exp(-dot(g, g)) / length(to);@
  } else if (vM < 5.5) { // the flash, with a dark edge that is never thinner than the screen's pixels
    float d = length(vL);
    c = mix(vec3(.62, .58, .50), vec3(.95, .93, .88), smoothstep(.75, .2, d)) * (env(n, .9) * .55 + .10) + env(r, .05) * .10;
    c *= smoothstep(1.05, 1.05 - max(fwidth(d) * 1.6, .09), d);
    @c += 9. * torch.x;@
  } else c = .004 + env(r, .1) * (.03 + .5 * f5); // black: the rims, the sensor, the gaps around the buttons
  vec3 t = tone(c);
  t += (hash(gl_FragCoord.xy) - .5) / 255.;
  o = vec4(t * a + max(t - .12, 0.) * (1. - a) * .55, a);
}`;

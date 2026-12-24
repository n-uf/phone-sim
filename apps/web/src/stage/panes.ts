// The two links of the home page as thin panes of glass, standing in space at the phone's own angle. The links are plain
// ones with the glass's face in CSS (src/styles/home.css); this draws the whole glass on a canvas under them: edges, a streak
// of the room's lamp and the light it throws. Nothing runs while nothing moves.

type Vec = readonly [number, number, number];
type Point = readonly [number, number];
type Matrix = readonly number[];
interface Spring {
  x: number;
  v: number;
  to: number;
}

const RAD = Math.PI / 180;
const rotX = (a: number): Matrix => [1, 0, 0, 0, Math.cos(a * RAD), -Math.sin(a * RAD), 0, Math.sin(a * RAD), Math.cos(a * RAD)];
const rotY = (a: number): Matrix => [Math.cos(a * RAD), 0, Math.sin(a * RAD), 0, 1, 0, -Math.sin(a * RAD), 0, Math.cos(a * RAD)];
const mul = (a: Matrix, b: Matrix): Matrix => a.map((_, i) => [0, 1, 2].reduce((sum, k) => sum + a[3 * Math.floor(i / 3) + k] * b[3 * k + (i % 3)], 0));
const apply = (m: Matrix, [x, y, z]: Vec): Vec => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** The canvas, larger than the links' box so that the glow can run out; the viewer's distance; the glass's depth and its cut corners. */
const [WIDTH, HEIGHT, FAR, DEPTH, CUT] = [620, 250, 760, 10, 15];

export function drawPanes(root: HTMLElement, still: MediaQueryList): void {
  const canvas = document.createElement("canvas");
  const g = canvas.getContext("2d");
  const links = [...root.querySelectorAll("a")];
  if (g === null || links.length !== 2) return;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  canvas.width = WIDTH * ratio;
  canvas.height = HEIGHT * ratio;
  canvas.setAttribute("aria-hidden", "true");
  root.prepend(canvas);

  const spring = (): Spring => ({ x: 0, v: 0, to: 0 });
  const set = links.map((link, i) => ({ link, text: link.firstElementChild as HTMLElement, w: i === 0 ? 164 : 206, h: 54, x: i === 0 ? -94 : 107, on: spring(), press: spring() }));
  const look = [spring(), spring()] as const;
  const springs = [...look, ...set.flatMap(({ on, press }) => [on, press])];

  /** The room's colours as they are now: they glide when a finish is picked, and the glass with them. */
  const css = getComputedStyle(root);
  const colours = (): Record<"tint" | "soft" | "vivid" | "deep", (alpha: number) => string> => {
    const read = (name: string) => {
      const [r, g, b] = (css.getPropertyValue(name).match(/[\d.]+/g) ?? []).map(Number);
      const hex = css.getPropertyValue(name).trim();
      const rgb = hex.startsWith("#") ? [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) : [r, g, b];
      return (alpha: number): string => `rgba(${rgb.join()},${alpha})`;
    };
    return { tint: read("--tint"), soft: read("--soft"), vivid: read("--vivid"), deep: read("--deep") };
  };

  const path = (points: readonly Point[], close = true): void => {
    g.beginPath();
    points.forEach(([x, y], i) => (i > 0 ? g.lineTo(x, y) : g.moveTo(x, y)));
    if (close) g.closePath();
  };
  const paint = (): void => {
    const c = colours();
    g.setTransform(ratio, 0, 0, ratio, (WIDTH / 2) * ratio, (HEIGHT / 2) * ratio);
    g.clearRect(-WIDTH / 2, -HEIGHT / 2, WIDTH, HEIGHT);
    set.forEach(({ text, w, h, x, on, press }, i) => {
      const turn = -24 + 17 * on.x + 7 * look[0].x;
      const rot = mul(rotX(8 - 5 * on.x - 6 * look[1].x), rotY(turn));
      const near = 16 * on.x - 20 * press.x;
      const place = (p: Vec): Point => {
        const q = apply(rot, p);
        const k = FAR / (FAR - q[2] - near);
        return [q[0] * k + x, q[1] * k];
      };
      const [a, b] = [w / 2, h / 2];
      const shape: Point[] = [[-a + CUT, -b], [a, -b], [a, b - CUT], [a - CUT, b], [-a, b], [-a, -b + CUT]];
      const front = shape.map(([u, v]) => place([u, v, DEPTH / 2]));
      const rear = shape.map(([u, v]) => place([u, v, -DEPTH / 2]));
      const lit = i === 0;
      // the light it throws behind itself
      g.save();
      g.shadowColor = c.vivid((lit ? 0.5 : 0.14) + 0.4 * on.x);
      g.shadowBlur = (24 + 20 * on.x) * ratio;
      g.fillStyle = c.deep(0.9);
      path(front);
      g.fill();
      g.restore();
      // the far edge and the sides, seen through the glass
      g.lineWidth = 1;
      g.strokeStyle = c.tint(0.26);
      path(rear);
      g.stroke();
      shape.forEach((p, k) => {
        const n = (k + 1) % shape.length;
        const e = [shape[n][0] - p[0], shape[n][1] - p[1]];
        const long = Math.hypot(e[0], e[1]);
        const normal = apply(rot, [e[1] / long, -e[0] / long, 0]);
        const mid = apply(rot, [(p[0] + shape[n][0]) / 2, (p[1] + shape[n][1]) / 2, 0]);
        if (normal[0] * -mid[0] + normal[1] * -mid[1] + normal[2] * (FAR - mid[2]) <= 0) return;
        const light = Math.max(0, normal[0] * -0.5 + normal[1] * -0.75 + normal[2] * 0.45);
        const side = g.createLinearGradient(front[k][0], front[k][1], rear[k][0], rear[k][1]);
        side.addColorStop(0, (lit ? c.tint : c.soft)(0.5 + 0.45 * light));
        side.addColorStop(1, c.vivid(0.1 + 0.2 * light));
        g.fillStyle = side;
        path([front[k], front[n], rear[n], rear[k]]);
        g.fill();
      });
      // the face: the first one shines, the second is clear
      const face = g.createLinearGradient(front[0][0], front[0][1], front[3][0], front[3][1]);
      if (lit) {
        face.addColorStop(0, "#fff");
        face.addColorStop(0.35, c.tint(1));
        face.addColorStop(1, c.vivid(0.94));
      } else {
        face.addColorStop(0, c.tint(0.2 + 0.1 * on.x));
        face.addColorStop(0.5, c.vivid(0.07 + 0.1 * on.x));
        face.addColorStop(1, c.vivid(0.16 + 0.14 * on.x));
      }
      g.fillStyle = face;
      path(front);
      g.fill();
      // a streak of the room's lamp, sliding as the pane turns
      g.save();
      path(front);
      g.clip();
      const at = x - a + ((turn + 40) / 50) * w;
      const streak = g.createLinearGradient(at - 34, 0, at + 34, 26);
      streak.addColorStop(0, "rgba(255,255,255,0)");
      streak.addColorStop(0.5, `rgba(255,255,255,${lit ? 0.55 : 0.2})`);
      streak.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = streak;
      g.fillRect(-WIDTH / 2, -HEIGHT / 2, WIDTH, HEIGHT);
      g.restore();
      // the near edge: a hairline, brighter on the cut corners; under the pointer a light runs round it once
      g.lineWidth = 1.1;
      g.strokeStyle = c.tint(lit ? 0.95 : 0.62 + 0.3 * on.x);
      path(front);
      g.stroke();
      g.lineWidth = 2.2;
      g.lineCap = "round";
      g.strokeStyle = lit ? "#fff" : c.tint(1);
      for (const k of [2, 5]) {
        path([front[k], front[(k + 1) % 6]], false);
        g.stroke();
      }
      const run = clamp(on.x, 0, 1);
      if (run > 0.02 && run < 0.98) {
        const round = 2 * (w + h);
        g.save();
        g.setLineDash([46, round]);
        g.lineDashOffset = -run * round * 0.96;
        g.shadowColor = c.tint(1);
        g.shadowBlur = 10 * ratio;
        path(front);
        g.stroke();
        g.restore();
      }
      // the words float in front of the glass
      const O = apply(rot, [0, 0, DEPTH / 2 + 9 + 7 * on.x]);
      const k = 1 - (O[2] + near) / FAR;
      const column = (v: Vec): string => `${v[0] / k},${v[1] / k},0,${-v[2] / FAR / k}`;
      text.style.transform = `translate(-50%,-50%) matrix3d(${column(apply(rot, [1, 0, 0]))},${column(apply(rot, [0, 1, 0]))},0,0,1,0,${O[0] / k},${O[1] / k},0,1)`;
    });
    root.dataset.drawn = "";
  };

  let raf = 0;
  let last = 0;
  /** Until then the room's colours glide. */
  let painting = 0;
  const tick = (now: number): void => {
    let dt = last === 0 ? 1 / 60 : Math.min((now - last) / 1000, 0.05);
    let busy = now < painting;
    last = now;
    for (; dt > 1e-6; dt -= 1 / 240) {
      const step = Math.min(dt, 1 / 240);
      for (const s of springs) {
        s.v += (130 * (s.to - s.x) - 19 * s.v) * step;
        s.x += s.v * step;
        if (Math.abs(s.to - s.x) < 0.002 && Math.abs(s.v) < 0.02) {
          s.x = s.to;
          s.v = 0;
        } else busy = true;
      }
    }
    paint();
    raf = busy ? requestAnimationFrame(tick) : 0;
    if (!busy) last = 0;
  };
  const wake = (): void => {
    if (still.matches) {
      for (const s of springs) s.x = s.to;
      paint();
    } else if (raf === 0) raf = requestAnimationFrame(tick);
  };

  const area = root.closest<HTMLElement>(".col") ?? root;
  area.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch" || still.matches) return;
    const box = root.getBoundingClientRect();
    look[0].to = clamp((event.clientX - box.left - box.width / 2) / 300, -1, 1);
    look[1].to = clamp((event.clientY - box.top - box.height / 2) / 220, -1, 1);
    wake();
  });
  area.addEventListener("pointerleave", () => {
    look[0].to = look[1].to = 0;
    wake();
  });
  for (const { link, on, press } of set) {
    const send = (one: Spring, to: number): void => {
      one.to = to;
      wake();
    };
    link.addEventListener("pointerenter", () => send(on, 1));
    link.addEventListener("pointerleave", () => {
      press.to = 0;
      send(on, link.matches(":focus-visible") ? 1 : 0);
    });
    link.addEventListener("focus", () => link.matches(":focus-visible") && send(on, 1));
    link.addEventListener("blur", () => {
      press.to = 0;
      send(on, 0);
    });
    link.addEventListener("pointerdown", () => send(press, 1));
    link.addEventListener("pointerup", () => send(press, 0));
    link.addEventListener("dragstart", (event) => event.preventDefault());
  }
  new MutationObserver(() => {
    painting = performance.now() + 700;
    wake();
  }).observe(document.documentElement, { attributeFilter: ["data-colour"] });
  paint();
}

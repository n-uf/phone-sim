// The line of the tea across the page: a row of columns, each joined to its neighbours. The phone holds those behind it at the
// height of the tea on its screen, and the rest follows as a wave. Nothing runs once it is still.

const calm = matchMedia("(prefers-reduced-motion: reduce)");

/** @param {number} columns @param {(path: (width: number, bottom: number) => string) => void} draw */
export function createTide(columns, draw) {
  const y = new Float64Array(columns);
  const v = new Float64Array(columns);
  let level = 0;
  let running = 0;
  /** @type {readonly [number, number] | null} */
  let held = null;

  const path = (width, bottom) => {
    const x = width / (columns - 1);
    let line = `M0 ${y[0].toFixed(1)}`;
    for (let i = 1; i < columns - 1; i += 1) line += `Q${(i * x).toFixed(1)} ${y[i].toFixed(1)} ${((i + 0.5) * x).toFixed(1)} ${((y[i] + y[i + 1]) / 2).toFixed(1)}`;
    return `${line}L${width} ${y[columns - 1].toFixed(1)}V${bottom}H0Z`;
  };
  const step = () => {
    for (let i = 0; i < columns; i += 1) v[i] = (v[i] + ((y[i - 1] ?? y[i]) + (y[i + 1] ?? y[i]) - 2 * y[i]) * 0.24 + (level - y[i]) * 0.0035) * 0.982;
    for (let i = 0; i < columns; i += 1) {
      if (held !== null && i >= held[0] && i <= held[1]) {
        y[i] += (level - y[i]) * 0.5;
        v[i] = 0;
      } else y[i] += v[i];
    }
  };
  const still = () => y.every((h, i) => Math.abs(h - level) < 0.25 && Math.abs(v[i]) < 0.04);
  const jump = () => {
    y.fill(level);
    v.fill(0);
    draw(path);
  };
  const frame = () => {
    step();
    step();
    running = 0;
    if (still()) return jump();
    running = requestAnimationFrame(frame);
    draw(path);
  };

  return {
    /** It stands at `next` px from now on; `range` are the columns behind the phone. */
    set(next, range) {
      level = next;
      held = range;
      if (calm.matches) jump();
      else running ||= requestAnimationFrame(frame);
    },
    /** The same at once, as after a change of the window. */
    jump(next, range) {
      level = next;
      held = range;
      jump();
    },
    /** The page was scrolled: all of it goes along, without a wave. */
    shift(by) {
      level += by;
      for (let i = 0; i < columns; i += 1) y[i] += by;
      draw(path);
    },
  };
}

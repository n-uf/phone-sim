// The surface of the tea: a row of columns, each joined to its neighbours. Nothing runs once it is still.

export interface Tide {
  /** The height of each column, in px from the top. */
  readonly y: Float64Array;
  /** Where it stands from now on. The columns under the finger go there at once, and the rest follows. */
  set(level: number, glide?: boolean): void;
  jump(level: number): void;
  hold(range: readonly [first: number, last: number] | null): void;
  /** Stirs it: `force` for each place from 0, the left edge, to 1. */
  push(force: (at: number) => number): void;
  /** The line, `width` px wide, closed at the bottom. */
  path(width: number, bottom: number): string;
  stop(): void;
}

export function createTide(columns: number, draw: () => void, calm: () => boolean): Tide {
  const y = new Float64Array(columns);
  const v = new Float64Array(columns);
  let [level, to, glides, running] = [0, 0, false, 0];
  let held: readonly [number, number] | null = null;

  const step = (): void => {
    level = glides ? level + (to - level) * 0.055 : to;
    for (let i = 0; i < columns; i += 1) {
      const here = y[i] as number;
      const [left, right] = [y[i - 1] ?? here, y[i + 1] ?? here];
      v[i] = ((v[i] as number) + (left + right - 2 * here) * 0.24 + (level - here) * 0.0035) * 0.982;
    }
    for (let i = 0; i < columns; i += 1) {
      if (held !== null && i >= held[0] && i <= held[1]) {
        y[i] = (y[i] as number) + (level - (y[i] as number)) * 0.5;
        v[i] = 0;
      } else y[i] = (y[i] as number) + (v[i] as number);
    }
  };
  const still = (): boolean => Math.abs(to - level) < 0.1 && y.every((h, i) => Math.abs(h - level) < 0.25 && Math.abs(v[i] as number) < 0.04);
  const rest = (): void => {
    level = to;
    y.fill(to);
    v.fill(0);
  };
  const frame = (): void => {
    step();
    step();
    running = 0;
    if (still()) rest();
    else running = requestAnimationFrame(frame);
    draw();
  };
  const run = (): void => {
    if (calm()) {
      rest();
      draw();
    } else if (running === 0) running = requestAnimationFrame(frame);
  };

  return {
    y,
    set(next, glide = false) {
      if (next === to && glides === glide) return;
      to = next;
      glides = glide;
      run();
    },
    jump(next) {
      to = next;
      rest();
      draw();
    },
    hold(range) {
      held = range;
      run();
    },
    push(force) {
      if (calm()) return;
      for (let i = 0; i < columns; i += 1) v[i] = (v[i] as number) + force(i / (columns - 1));
      run();
    },
    path(width, bottom) {
      const x = width / (columns - 1);
      const at = (i: number): string => (y[i] as number).toFixed(1);
      let line = `M0 ${at(0)}`;
      for (let i = 1; i < columns - 1; i += 1) line += `Q${(i * x).toFixed(1)} ${at(i)} ${((i + 0.5) * x).toFixed(1)} ${(((y[i] as number) + (y[i + 1] as number)) / 2).toFixed(1)}`;
      return `${line}L${width} ${at(columns - 1)}V${bottom}H0Z`;
    },
    stop() {
      cancelAnimationFrame(running);
      running = 0;
    },
  };
}

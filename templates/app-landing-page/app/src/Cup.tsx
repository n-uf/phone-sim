// The cup: swipe to another tea, drag the tea up or down for its time, press start and it draws.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useReducer, useRef } from "react";
import { PanResponder, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { useCalm } from "./calm";
import { mix } from "./color";
import { inkOf, LIGHT, paleOf, paperOf, REGULAR, STRONG } from "./look";
import { tellPage } from "./page";
import { clamp, clock, FIRST, lerp, levelOf, LONGEST, secondsAt, SHORTEST, TEAS, type Tea } from "./teas";
import { createTide } from "./tide";

export interface CupHandle {
  /** Goes to a tea, and to a time for it. */
  pour(tea: number, seconds?: number): void;
  now(): { tea: number; time: number };
}
interface Props {
  /** The notes lie over it. */
  readonly covered: boolean;
  readonly onNotes: () => void;
  readonly onColor: (color: string) => void;
}

const COLUMNS = 42;
const LAST = TEAS.length - 1;
const teaAt = (i: number): Tea => TEAS[clamp(i, 0, LAST)] as Tea;
/** The browser leaves a drag here to the app, and selects no text by it. */
const OURS = Platform.OS === "web" ? ({ touchAction: "none", userSelect: "none" } as unknown as ViewStyle) : null;

export const Cup = forwardRef<CupHandle, Props>(function Cup({ covered, onNotes, onColor }, ref) {
  const { width, height } = useWindowDimensions();
  const safe = useSafeAreaInsets();
  const [, paint] = useReducer((n: number) => n + 1, 0);

  const calm = useCalm();

  /** Where the cup is, also between two teas; the time of each; and how far the tea has drawn, from 0 to 1. */
  const cup = useRef({ at: FIRST, seconds: teaAt(FIRST).time, times: TEAS.map((tea) => tea.time), drawn: 1, left: null as number | null }).current;
  /** What is to come: the next frame of a way to another tea, of the tea drawing, and of the cup filling up again. */
  const next = useRef({ moving: 0, steeping: 0, later: undefined as ReturnType<typeof setTimeout> | undefined, filling: 0 }).current;
  const tide = useMemo(() => createTide(COLUMNS, paint, () => calm.current), []);
  useEffect(() => () => tide.stop(), [tide]);
  const size = useRef({ width, height });
  size.current = { width, height };

  const colorsAt = (at: number): { color: string; on: string } => {
    const from = Math.floor(clamp(at, 0, LAST));
    const share = 1 - (clamp(at, 0, LAST) - from);
    const [a, b] = [teaAt(from), teaAt(from + 1)];
    return { color: mix(a.color, b.color, share), on: mix(a.on, b.on, share) };
  };
  /** Everything as it is now: on the screen, in the tide, and for the page around the app. */
  const show = useCallback((glide = false) => {
    tide.set(levelOf(cup.seconds) * size.current.height, glide);
    const { color, on } = colorsAt(cup.at);
    tellPage({ color, on, level: levelOf(cup.seconds).toFixed(4) });
    onColor(color);
    paint();
  }, [cup, tide, onColor]);

  useEffect(() => {
    tide.jump(levelOf(cup.seconds) * height);
    show();
  }, [height, cup, tide, show]);

  /* ---------- to another tea, or another time ---------- */
  const glideTo = useCallback((tea: number, seconds = cup.times[tea] ?? SHORTEST, ms = 620) => {
    cancelAnimationFrame(next.moving);
    const from = { at: cup.at, seconds: cup.seconds };
    const start = performance.now();
    const arrive = (): void => {
      cup.at = tea;
      cup.seconds = cup.times[tea] = seconds;
    };
    if (calm.current) {
      arrive();
      return show();
    }
    const far = tea - from.at;
    if (far !== 0) tide.push((x) => -far * 1.1 * (x - 0.5));
    const go = (now: number): void => {
      const t = clamp((now - start) / ms, 0, 1);
      const e = 1 - (1 - t) ** 3;
      cup.at = lerp(from.at, tea, e);
      cup.seconds = lerp(from.seconds, seconds, e);
      if (t < 1) next.moving = requestAnimationFrame(go);
      else arrive();
      show();
    };
    next.moving = requestAnimationFrame(go);
  }, [calm, cup, next, tide, show]);

  /* ---------- drawing ---------- */
  const stop = useCallback(() => {
    cancelAnimationFrame(next.steeping);
    clearTimeout(next.later);
    cup.left = null;
    const [from, start] = [cup.drawn, performance.now()];
    const fill = (now: number): void => {
      if (cup.left !== null) return;
      const t = calm.current ? 1 : clamp((now - start) / 700, 0, 1);
      cup.drawn = lerp(from, 1, 1 - (1 - t) ** 3);
      show();
      if (t < 1) next.filling = requestAnimationFrame(fill);
    };
    next.filling = requestAnimationFrame(fill);
  }, [calm, cup, next, show]);
  const steep = useCallback(() => {
    const whole = Math.round(cup.seconds);
    const start = performance.now();
    cup.left = whole;
    tide.push((x) => Math.exp(-(((x - 0.5) * 9) ** 2)) * 7);
    const go = (): void => {
      if (cup.left === null) return;
      const gone = (performance.now() - start) / 1000;
      cup.left = Math.max(0, whole - gone);
      if (cup.left === 0) {
        stop();
        tide.push((x) => Math.sin(x * 9) * 4);
        return;
      }
      // Clear water pours in within a second; then the tea draws for as long as it takes, quicker at first.
      cup.drawn = gone < 0.9 ? 1 - Math.min(1, gone / 0.9) ** 0.6 : Math.sqrt(clamp((gone - 0.9) / whole, 0, 1));
      show();
      if (gone < 1.2) next.steeping = requestAnimationFrame(go);
      else next.later = setTimeout(go, 100);
    };
    go();
  }, [cup, next, tide, show, stop]);
  useEffect(() => () => {
    for (const frame of [next.moving, next.steeping, next.filling]) cancelAnimationFrame(frame);
    clearTimeout(next.later);
    cup.left = null;
  }, [cup, next]);

  useImperativeHandle(ref, () => ({
    pour(tea, seconds) {
      if (cup.left !== null) stop();
      glideTo(tea, seconds, 900);
    },
    now: () => ({ tea: Math.round(cup.at), time: Math.round(cup.seconds) }),
  }), [cup, glideTo, stop]);

  /* ---------- the finger ---------- */
  const drag = useRef({ way: "" as "" | "x" | "y", at: 0, seconds: 0, last: 0 }).current;
  const hand = useMemo(() => {
    const drop = (vx: number): void => {
      const { way } = drag;
      drag.way = "";
      tide.hold(null);
      if (way === "x") glideTo(clamp(Math.abs(vx) > 0.35 ? Math.round(drag.at) - Math.sign(vx) : Math.round(cup.at), 0, LAST), undefined, 460);
      if (way === "y") {
        cup.seconds = cup.times[Math.round(cup.at)] = Math.round(cup.seconds / 15) * 15;
        show(true);
      }
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) => {
        // From here on the way is counted anew, so which way it goes is known only now.
        const goes = cup.left === null && Math.hypot(dx, dy) > 7;
        if (goes) drag.way = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        return goes;
      },
      onPanResponderGrant: () => {
        cancelAnimationFrame(next.moving);
        Object.assign(drag, { at: cup.at, seconds: cup.seconds, last: 0 });
      },
      onPanResponderMove: (_, { dx, dy, moveX }) => {
        const { width: wide, height: high } = size.current;
        if (drag.way === "x") {
          let to = drag.at - dx / wide;
          if (to < 0) to *= 0.3;
          if (to > LAST) to = LAST + (to - LAST) * 0.3;
          cup.at = to;
          const from = Math.floor(clamp(to, 0, LAST));
          cup.seconds = lerp(cup.times[from] ?? 0, cup.times[Math.min(from + 1, LAST)] ?? 0, clamp(to, 0, LAST) - from);
          const moved = dx - drag.last;
          tide.push((x) => moved * 0.05 * (x - 0.5));
        } else {
          cup.seconds = secondsAt(levelOf(drag.seconds) + dy / high);
          const under = Math.round((moveX / wide) * (COLUMNS - 1));
          tide.hold([under - 3, under + 3]);
        }
        drag.last = dx;
        show();
      },
      onPanResponderRelease: (_, { vx }) => drop(vx),
      onPanResponderTerminate: () => drop(0),
      onPanResponderTerminationRequest: () => false,
    });
  }, [cup, drag, next, tide, glideTo, show]);

  useEffect(() => {
    if (Platform.OS !== "web" || covered) return;
    const key = (event: KeyboardEvent): void => {
      const near = Math.round(cup.at);
      const side = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      const more = { ArrowUp: 15, ArrowDown: -15 }[event.key];
      if (cup.left !== null || (side === undefined && more === undefined)) return;
      event.preventDefault();
      if (side) glideTo(clamp(near + side, 0, LAST));
      if (more) glideTo(near, clamp((cup.times[near] ?? SHORTEST) + more, SHORTEST, LONGEST), 260);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [covered, cup, glideTo]);

  /* ---------- the picture ---------- */
  const { color, on } = colorsAt(cup.at);
  const ink = inkOf(color);
  const near = clamp(Math.round(cup.at), 0, LAST);
  const steeping = cup.left !== null;
  const surface = tide.y[COLUMNS / 2] as number;
  const tilt = clamp((((tide.y[26] as number) - (tide.y[16] as number)) / (width / 4.2)) * 40, -9, 9);
  const digits = clamp(height * 0.16, 64, 112);
  /** On its side a phone has no room for the time under the name: it stands beside it. */
  const beside = height < 480 && width > height;
  /** Under the notes nothing is to be reached with the keyboard. */
  const tabIndex = covered ? -1 : undefined;
  // The color sinks down through the clear water.
  const down = surface + (height - surface) * (cup.drawn * 1.5 - 0.25);
  const top = paleOf(color, 0.3 + Math.min(1, cup.drawn * 2.2) * 0.7);
  const share = (y: number): number => clamp(y / Math.max(1, height), 0, 1);

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: paperOf(color) }, OURS]} aria-hidden={covered} pointerEvents={covered ? "none" : "auto"} {...hand.panHandlers}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient id="depth" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2={height}>
            <Stop offset={share(down - 140)} stopColor={top} />
            <Stop offset={share(down + 140)} stopColor={paleOf(color, 0.18 + cup.drawn * 0.82)} />
          </LinearGradient>
        </Defs>
        <Path d={tide.path(width, height)} fill="url(#depth)" />
      </Svg>

      <View style={[styles.names, { top: safe.top + 26 }]} pointerEvents="none">
        {TEAS.map((tea, i) => {
          const off = i - cup.at;
          return Math.abs(off) < 0.65 ? (
            <View key={tea.id} style={[styles.name, { opacity: clamp(1 - Math.abs(off) * 1.6, 0, 1), transform: [{ translateX: off * 0.7 * width }] }]}>
              <Text style={[styles.title, { color: ink }]} role="heading">{tea.name}</Text>
              <Text style={[styles.say, { color: ink }]}>{tea.say}</Text>
            </View>
          ) : null;
        })}
      </View>
      <View style={[styles.dots, { top: safe.top + 126, opacity: steeping ? 0.35 : 1 }]} pointerEvents={steeping ? "none" : "auto"} role="tablist" aria-label="Teas">
        {TEAS.map((tea, i) => (
          <Pressable key={tea.id} style={styles.dot} onPress={() => glideTo(i)} disabled={steeping} tabIndex={tabIndex} aria-label={tea.name} aria-selected={i === near} role="tab">
            <View style={[styles.bead, { backgroundColor: tea.color, opacity: i === near ? 1 : 0.38, transform: [{ scale: i === near ? 1.45 : 1 }] }]} />
          </Pressable>
        ))}
      </View>

      <View style={[styles.time, beside && styles.beside, { transform: [{ translateY: surface - digits * 0.93 }, { rotate: `${tilt.toFixed(2)}deg` }] }]} pointerEvents="none">
        <Text style={[styles.digits, { color: ink, fontSize: digits, lineHeight: digits, letterSpacing: digits * -0.025 }]} role="timer" allowFontScaling={false}>
          {clock(cup.left === null ? Math.round(cup.seconds / 5) * 5 : Math.ceil(cup.left))}
        </Text>
      </View>

      <View style={[styles.foot, { bottom: Math.max(safe.bottom, 8) + 18 }]}>
        <View style={styles.side}>
          <Text style={[styles.word, styles.water, { color: on, opacity: steeping ? 0 : 1 }]}>{teaAt(near).water}</Text>
        </View>
        <Pressable style={({ pressed }) => [styles.start, { outlineColor: ink, transform: [{ scale: pressed ? 0.94 : 1 }] }]} onPress={() => (cup.left === null ? steep() : stop())} tabIndex={tabIndex} aria-label={steeping ? "Stop" : "Start"} role="button">
          <Svg width={30} height={30} viewBox="0 0 30 30">
            <Path d={steeping ? "M7 7H23V23H7Z" : "M9 4.500 25.500 15 9 25.500Z"} fill={ink} />
          </Svg>
        </Pressable>
        <View style={[styles.side, styles.right]}>
          <Pressable onPress={onNotes} disabled={steeping} tabIndex={tabIndex} role="button" style={[styles.notes, { outlineColor: on }]}>
            <Text style={[styles.word, { color: on, opacity: steeping ? 0 : 1 }]}>Notes</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  names: { position: "absolute", left: 0, right: 0, height: 96, overflow: "hidden" },
  name: { position: "absolute", left: 28, right: 28 },
  title: { fontFamily: STRONG, fontSize: 40, lineHeight: 42, letterSpacing: -1 },
  say: { fontFamily: REGULAR, fontSize: 17, lineHeight: 23, marginTop: 6, opacity: 0.8 },
  dots: { position: "absolute", left: 20, flexDirection: "row" },
  dot: { width: 26, height: 32, alignItems: "center", justifyContent: "center" },
  bead: { width: 9, height: 9, borderRadius: 5 },
  time: { position: "absolute", left: 0, right: 0, top: 0, alignItems: "center" },
  beside: { left: "50%" },
  digits: { fontFamily: LIGHT, fontVariant: ["tabular-nums"] },
  foot: { position: "absolute", left: 0, right: 0, height: 78, flexDirection: "row", alignItems: "center" },
  side: { flex: 1 },
  water: { paddingLeft: 28 },
  start: { width: 78, height: 78, borderRadius: 39, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", outlineOffset: 4 },
  right: { alignItems: "flex-end" },
  notes: { paddingVertical: 12, paddingHorizontal: 28 },
  word: { fontFamily: REGULAR, fontSize: 17 },
});

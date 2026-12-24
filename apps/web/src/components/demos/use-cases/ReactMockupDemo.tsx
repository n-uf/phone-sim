// The React use case's demo: a small app with its own state in <PhoneSim>. The phone around it, the choice of phones and the
// switch that takes the frame away are the site's (../phone); the app is never mounted again, so its counts and its day stay.
import { useEffect, useRef, useState, type TouchEvent } from "react";
import { flushSync } from "react-dom";
import { PhoneSim } from "@n-uf/phone-sim/react";
import "@n-uf/phone-sim/styles.css";
import { startDemo, type Shown } from "../phone/boot";
import "../phone/demo-phone.css";
import "./react-mockup.css";

const DAYS = ["Monday", "Tuesday", "Wednesday"];
const GOAL = 8;
const LAST = DAYS.length - 1;
/** From here on a drag turns the page, in px; the frame's own sink has the same. */
const COMMIT = 24;
const clampDay = (day: number): number => Math.min(LAST, Math.max(0, day));
/** Past the first and the last day the drag gives way. */
const give = (day: number, dx: number): number => ((day === 0 && dx > 0) || (day === LAST && dx < 0) ? dx / 4 : dx);

interface TrackerProps {
  readonly day: number;
  /** How far the current drag has moved the days, in px. */
  readonly drag: number | null;
  readonly onDay: (day: number) => void;
}

function Tracker({ day, drag, onDay }: TrackerProps) {
  const [glasses, setGlasses] = useState<readonly number[]>([3, 5, 1]);
  const add = (index: number, by: number): void => setGlasses((all) => all.map((n, i) => (i === index ? Math.min(GOAL, Math.max(0, n + by)) : n)));
  return (
    <div className="dp-app rm-app">
      <div className="rm-track" data-dragging={drag === null ? undefined : ""} style={{ transform: `translateX(calc(${-day * 100}% + ${drag ?? 0}px))` }}>
        {DAYS.map((name, index) => {
          const count = glasses[index] ?? 0;
          return (
            <div key={name} className="rm-day" inert={index !== day}>
              <div className="rm-water" aria-hidden="true" style={{ transform: `translateY(${count === 0 ? 106 : 90 - (count / GOAL) * 74}%)` }}>
                <svg viewBox="0 0 804 34" preserveAspectRatio="none">
                  <path className="rm-back" d="M0 16C67 2 134 2 201 14s134 12 201 0 134-12 201 0 134 12 201 2v20H0z" />
                  <path d="M0 20c67 12 134 12 201 0s134-12 201 0 134 12 201 0 134-12 201 0v16H0z" />
                </svg>
              </div>
              <div className="rm-day-name">{name}</div>
              <output className="rm-count" data-rm-count={index === day ? "" : undefined}>
                {count}
              </output>
              <div className="rm-goal">{count === GOAL ? "That's all for today" : `of ${GOAL} glasses of water`}</div>
              <div className="rm-actions">
                <button type="button" className="rm-minus" aria-label="Remove a glass" onClick={() => add(index, -1)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M5 12h14" />
                  </svg>
                </button>
                <button type="button" className="rm-add" data-rm-add={index === day ? "" : undefined} onClick={() => add(index, 1)}>
                  Add a glass
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <div className="rm-dots" role="group" aria-label="Day">
        {DAYS.map((name, index) => (
          <button key={name} type="button" aria-label={name} aria-pressed={index === day} onClick={() => onDay(index)} />
        ))}
      </div>
    </div>
  );
}

export default function ReactMockupDemo() {
  const host = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<Shown>({ active: true, preset: "iphone-18-pro", finish: "burgundy" });
  const [day, setDay] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  useEffect(() => (host.current === null ? undefined : startDemo(host.current, (next) => flushSync(() => setShown((before) => ({ ...before, ...next }))), { frameSwitch: true })), []);

  /** The light frame is drawn smaller than it is, and the mouse goes by the window's px; the 3D body does this sum itself. */
  const inPage = (dx: number): number => {
    const frame = host.current?.querySelector<HTMLElement>("[data-phone-sim]");
    return frame == null || frame.dataset.phoneSimWeight === "3d" ? dx : (dx * frame.offsetWidth) / frame.getBoundingClientRect().width;
  };
  const turn = (direction: number): void => {
    setDrag(null);
    setDay((d) => clampDay(d - direction));
  };

  // Without the frame there is no swipe of its: a finger on the bare app turns the days itself.
  const touch = useRef<{ readonly x: number; readonly y: number; along: boolean | null } | null>(null);
  const bare = shown.active === false;
  const fingers = {
    onTouchStart({ touches }: TouchEvent) {
      const one = touches[0];
      touch.current = bare && one !== undefined ? { x: one.clientX, y: one.clientY, along: null } : null;
    },
    onTouchMove({ touches }: TouchEvent) {
      const one = touches[0];
      if (touch.current === null || one === undefined) return;
      const [dx, dy] = [one.clientX - touch.current.x, one.clientY - touch.current.y];
      if (touch.current.along === null && Math.hypot(dx, dy) > 8) touch.current.along = Math.abs(dx) > Math.abs(dy);
      if (touch.current.along) setDrag(give(day, dx));
    },
    onTouchEnd() {
      if (touch.current?.along) turn(Math.abs(drag ?? 0) < COMMIT ? 0 : Math.sign(drag ?? 0));
      touch.current = null;
    },
    onTouchCancel() {
      touch.current = null;
      setDrag(null);
    },
  };

  return (
    <div className="dp" data-demo="react-mockup" ref={host}>
      <div className="dp-view" {...fingers}>
        <div className="dp-place">
          <PhoneSim
            {...shown}
            surface="dark"
            viewportFit="cover"
            fit="none"
            overscroll="none"
            sink={{
              onMove: ({ dx }) => setDrag(give(day, inPage(dx))),
              onEnd: ({ direction }) => turn(direction),
              onCancel: () => setDrag(null),
            }}
          >
            <Tracker day={day} drag={drag} onDay={setDay} />
          </PhoneSim>
        </div>
      </div>
      <div className="dp-side">
        <div className="dp-switch" data-phone-sim-control="switch" />
        <div className="dp-models" />
      </div>
      <p className="dp-note">
        On a small screen, the app stands here without a frame: <code>active={"{false}"}</code>.
      </p>
    </div>
  );
}

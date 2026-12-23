// The React use case's demo: a small app with its own state in the frame, the phones that fit, and a switch that turns
// the frame off. The app is never mounted again, so its counts and its day stay.
import { useState } from "react";
import { PhoneSim } from "@n-uf/phone-sim/react";
import type { DevicePresetId } from "@n-uf/phone-sim";
import "@n-uf/phone-sim/styles.css";
import { UPRIGHT_PRESET_IDS } from "../mouse-swipe/logic.mjs";
import "./react-mockup.css";

const DAYS = ["Monday", "Tuesday", "Wednesday"];
const GOAL = 8;
const LAST = DAYS.length - 1;
const clampDay = (day: number): number => Math.min(LAST, Math.max(0, day));

interface TrackerProps {
  readonly day: number;
  /** How far the current drag has moved the days, in px. */
  readonly drag: number | null;
  readonly onDay: (day: number) => void;
}

function Tracker({ day, drag, onDay }: TrackerProps) {
  const [glasses, setGlasses] = useState<readonly number[]>(() => DAYS.map(() => 0));
  const add = (index: number, by: number): void => setGlasses((all) => all.map((n, i) => (i === index ? Math.min(GOAL, Math.max(0, n + by)) : n)));
  return (
    <div className="rm-app">
      <div className="rm-viewport">
        <div className="rm-track" data-dragging={drag === null ? undefined : ""} style={{ transform: `translateX(calc(${-day * 100}% + ${drag ?? 0}px))` }}>
          {DAYS.map((name, index) => (
            <div key={name} className="rm-day" inert={index !== day}>
              <div className="rm-day-name">{name}</div>
              <output className="rm-count" data-rm-count={index === day ? "" : undefined}>
                {glasses[index]}
              </output>
              <div className="rm-goal">of {GOAL} glasses</div>
              <div className="rm-cups" aria-hidden="true">
                {Array.from({ length: GOAL }, (_, cup) => (
                  <i key={cup} data-full={cup < (glasses[index] ?? 0) ? "" : undefined} />
                ))}
              </div>
              <div className="rm-actions">
                <button type="button" className="rm-minus" aria-label="Remove a glass" onClick={() => add(index, -1)}>
                  −
                </button>
                <button type="button" className="rm-add" data-rm-add={index === day ? "" : undefined} onClick={() => add(index, 1)}>
                  Add a glass
                </button>
              </div>
            </div>
          ))}
        </div>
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
  const [preset, setPreset] = useState<DevicePresetId>("iphone");
  const [active, setActive] = useState(true);
  const [day, setDay] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  return (
    <div className="rm stage" data-demo="react-mockup">
      <div className="rm-controls">
        <div className="rm-presets" role="group" aria-label="Phone">
          {UPRIGHT_PRESET_IDS.map((id) => (
            <button key={id} type="button" className="rm-preset" data-rm-preset={id} aria-pressed={id === preset} onClick={() => setPreset(id)}>
              {id}
            </button>
          ))}
        </div>
        <button type="button" className="rm-toggle" data-rm-toggle="" aria-pressed={active} onClick={() => setActive((on) => !on)}>
          Phone frame
          <span className="rm-switch" aria-hidden="true" />
        </button>
      </div>
      <div className="rm-slot">
        <PhoneSim
          preset={preset}
          active={active}
          overscroll="none"
          className="rm-phone"
          header={<div className="rm-header">Water</div>}
          sink={{
            // past the first and the last day the drag gives way
            onMove: ({ dx }) => setDrag((day === 0 && dx > 0) || (day === LAST && dx < 0) ? dx / 4 : dx),
            onEnd: ({ direction }) => {
              setDrag(null);
              setDay((d) => clampDay(d - direction));
            },
            onCancel: () => setDrag(null),
          }}
        >
          <Tracker day={day} drag={drag} onDay={setDay} />
        </PhoneSim>
      </div>
      <div className="rm-note">Add a glass, drag to another day, then change the phone or turn the frame off. Your count stays.</div>
    </div>
  );
}

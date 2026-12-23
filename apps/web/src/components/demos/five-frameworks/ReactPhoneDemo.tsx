// React: the screen keeps its own state, so a count that survives the toggle shows the screen was never remounted.
import { useState } from "react";
import { PhoneSim } from "@n-uf/phone-sim/react";
import "@n-uf/phone-sim/styles.css";
import "./demo.css";
import { SCREEN } from "./screen.mjs";

function CounterScreen() {
  const [count, setCount] = useState(0);
  return (
    <div className="ff-screen">
      <div className="ff-card">
        <span className="ff-card-label">{SCREEN.countLabel}</span>
        <output className="ff-count" data-ff-count="">
          {count}
        </output>
        <button type="button" className="ff-button ff-primary" data-ff-add="" onClick={() => setCount((n) => n + 1)}>
          {SCREEN.action}
        </button>
      </div>
      <ul className="ff-rows">
        {SCREEN.rows.map((row) => (
          <li key={row}>{row}</li>
        ))}
      </ul>
    </div>
  );
}

export default function ReactPhoneDemo() {
  const [active, setActive] = useState(true);
  return (
    <div className="ff ff-demo" data-ff-demo="react">
      <div className="ff-controls">
        <button type="button" className="ff-button" aria-pressed={active} data-ff-toggle="" onClick={() => setActive((on) => !on)}>
          Phone frame<span className="ff-switch" aria-hidden="true" />
        </button>
      </div>
      <div className="ff-stage">
        <PhoneSim preset="iphone" overscroll="none" className="ff-phone" active={active} header={<div className="ff-nav">{SCREEN.title}</div>}>
          <CounterScreen />
        </PhoneSim>
      </div>
      <p className="ff-note">{SCREEN.keptNote}</p>
    </div>
  );
}

// The app in React. Its count is state of its own: turning the frame off and on never mounts it again.
import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import { PhoneSim } from "@n-uf/phone-sim/react";
import { ACTION, APPS } from "./app.mjs";
import { FIRST, hear, runs, shownNow } from "./frame";

function App() {
  const [count, setCount] = useState(0);
  return (
    <div className="dp-app fw-app">
      <p className="fw-name">{APPS.react.name}</p>
      <div className="fw-number">
        <span className="fw-disc" style={{ "--n": Math.min(count, 9) } as CSSProperties} />
        <output className="fw-count">{count}</output>
      </div>
      <p className="fw-line">{APPS.react.line}</p>
      <button type="button" className="fw-add" onClick={() => setCount((n) => n + 1)}>
        {ACTION}
      </button>
    </div>
  );
}

export default function ReactPhone() {
  const shown = useSyncExternalStore(hear, shownNow, () => FIRST);
  useEffect(() => {
    if (shown === shownNow()) runs("react");
  }, [shown]);
  return (
    <PhoneSim {...shown} surface="dark" viewportFit="cover" fit="none" overscroll="none">
      <App />
    </PhoneSim>
  );
}

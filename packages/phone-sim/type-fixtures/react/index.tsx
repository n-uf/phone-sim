// React, with only react and its types installed.
import * as React from "react";
import { PhoneSim, useMouseSwipe, type PhoneSimProps } from "@n-uf/phone-sim/react";

const props: PhoneSimProps = { active: true, preset: "iphone-max", className: "my-auto", overscroll: "none", header: <nav>menu</nav> };
const dressed: PhoneSimProps = { preset: "iphone-18-pro", finish: "black", surface: "dark", viewportFit: "cover", orientation: "landscape-secondary", statusBar: "auto", fold: 120 };
export { dressed };

export function Demo(): React.ReactElement {
  const ref = React.useRef<HTMLDivElement>(null);
  const pane = React.useRef<HTMLDivElement>(null);
  useMouseSwipe(pane, { sink: { onEnd: () => {} }, axis: "x", minCommitPx: 30 });
  return (
    <PhoneSim ref={ref} {...props} exclusions={{ selector: ".cursor-grab" }} style={{ margin: 0 }}>
      <div ref={pane}>content</div>
    </PhoneSim>
  );
}

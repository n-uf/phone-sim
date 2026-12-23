// Svelte, with only svelte installed.
import { mount, type ComponentProps } from "svelte";
import { PhoneSim, mouseSwipe, type MouseSwipeActionOptions } from "@n-uf/phone-sim/svelte";

const props: ComponentProps<typeof PhoneSim> = { active: false, preset: "iphone-se", fit: "scale", finish: "navy", viewportFit: "cover", statusBar: "auto", fold: 180, class: "frame" };
const options: MouseSwipeActionOptions = { sink: { onEnd: () => {} }, enabled: true };
const action = mouseSwipe(document.body, options);
const app = mount(PhoneSim, { target: document.body, props });
export { action, app };

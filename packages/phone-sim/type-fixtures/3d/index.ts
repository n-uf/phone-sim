// The 3D body around a light frame, with no framework or motion types installed.
import { attachPhone3D, PHONE_POSTURES, type Phone3D, type Phone3DOptions, type Phone3DState, type PhoneAxis, type PhonePosture, type PhoneTapPart } from "@n-uf/phone-sim/3d";

const frame: HTMLElement = document.createElement("div");
const options: Phone3DOptions = { pose: { yaw: 20, pitch: 5 }, exploded: false, mark: "phone-sim", turnable: true, second: null, ring: true, onFrame: ({ yaw, weight, ring }: Phone3DState) => console.log(yaw, weight, ring?.(30, 0.5).light) };
const phone: Phone3D = attachPhone3D(frame, options);
const { fold, orientation, pose }: PhonePosture = PHONE_POSTURES.laptop;
phone.set({ pose });
phone.set({ pose: "back", mark: document.createElement("canvas") });
const axis: PhoneAxis = "yaw";
phone.hold(axis);
phone.turn(axis, 12);
phone.letGo(axis, 200);
phone.letGo("pitch", 0, 0);
const end: () => void = phone.subscribe(({ yaw, torch }) => console.log(yaw, torch));
end();
const local: { readonly x: number; readonly y: number; readonly pane: "main" | "second" } | null = phone.toLocal(10, 20);
const there: { readonly x: number; readonly y: number } | null = phone.toScreen(0, 0, "second");
const webgl: "ready" | "lost" | "none" = phone.state.webgl;
// @ts-expect-error a pose is how one looks at the phone, and nothing else
phone.set({ pose: { yaw: 0, pitch: 0, roll: 90 } });
// @ts-expect-error the frame owns the fold
phone.set({ fold: 90 });
frame.addEventListener("phone-sim-tap", ({ detail }) => {
  const part: PhoneTapPart = detail.part;
  if (part === "torch") phone.set({ torch: phone.state.torch === 0 });
});
frame.addEventListener("phone-sim-hover", ({ detail }) => {
  const part: PhoneTapPart | null = detail.part;
  phone.set({ torch: part === "torch" ? 0.65 : false, weight: phone.state.weight === "3d" ? "light" : "3d" });
});
// @ts-expect-error there are two weights
phone.set({ weight: "heavy" });
frame.addEventListener("phone-sim-shape", ({ detail: { width, height, safe } }) => console.log(width, height, safe.top, safe.right, safe.bottom, safe.left));
phone.destroy();
export { fold, local, orientation, there, webgl };

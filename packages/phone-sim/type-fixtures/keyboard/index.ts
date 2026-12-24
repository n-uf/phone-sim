// The phone's keyboard, for a framed page and for an element, with no framework or motion types installed.
import { attachKeyboard, type KeyboardState, type KeyboardWords, type PhoneKeyboard, type PhoneKeyboardOptions } from "@n-uf/phone-sim/keyboard";

const frame: HTMLElement = document.createElement("div");
const words: Partial<KeyboardWords> = { space: "Leerzeichen", return: "Eingabe" };
const options: PhoneKeyboardOptions = { push: "pan", words };
const keyboard: PhoneKeyboard = attachKeyboard(frame, options);
const end: () => void = keyboard.watch(window);
const other: () => void = keyboard.watch(document.createElement("main"));
frame.addEventListener("phone-sim-keyboard", ({ detail }) => {
  const state: KeyboardState = detail;
  console.log(state.open, detail.height);
});
const { open, height }: KeyboardState = keyboard.state;
keyboard.hide();
end();
other();
keyboard.root.dataset.mine = "";
keyboard.destroy();
attachKeyboard(frame, { push: "none" });
// @ts-expect-error reserved, not there yet
attachKeyboard(frame, { push: "resize" });
export { height, open };

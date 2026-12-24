// Faults for keyboard-spec.mjs: what is broken, the check that has to notice, the built file, and the words replaced there.
const CONNECT = "bridge/connect.js";
const ATTACH = "keyboard/attach.js";
const PUSH = "keyboard/push.js";
const TYPING = "keyboard/typing.js";
const CSS = "keyboard.css";

export const FAULTS = [
  ["no attributes in the page", "the mirror", CONNECT, "html.setAttribute(name, value);", "void 0;"],
  ["the empty first document counts", "each document once", CONNECT, 'next.URL === "about:blank"', "false"],
  ["pages only at load", "a page that never comes, and one still at its scripts", CONNECT, 'next.addEventListener("DOMContentLoaded", enter, here);', ""],
  ["module scripts are not waited for", "a page that never comes, and one still at its scripts", CONNECT, "&& win.performance.timing.domContentLoadedEventEnd > 0", ""],
  ["it looks for ever", "a page that never comes, and one still at its scripts", CONNECT, "patience = setTimeout(lose, PATIENCE);", ""],
  ["nobody hears of it", "a page that never comes, and one still at its scripts", CONNECT, "onLost?.();", ""],
  ["a strip between the page and the keys", "a contained page", ATTACH, 'height + bottom - px("pad-bottom")', "height + 26"],
  ["links that leave are followed", "links that leave", CONNECT, "url.origin === page?.origin", "true"],
  ["a foreign page isn't told", "a page of another origin", CONNECT, 'state = "foreign";', ""],
  ["other words go too", "waiting", CONNECT, "words.delete(word);", "words.clear();"],
  ["Escape is the keyboard's first", "Escape in three steps", ATTACH, "if (event.defaultPrevented)", "if (false)"],
  ["Escape is the site's and the keyboard's", "Escape in three steps", CONNECT, "[data-phone-sim-keyboard][data-open]", "nothing"],
  ["nothing is given back", "the push by scrolling", PUSH, "gone ? one.at : one.home", "one.at"],
  ["everything is taken back", "the push by scrolling", PUSH, "one.home = one.to = at;", ""],
  ["a fixed bar scrolls its page", "the push in a box, and by the pan", PUSH, "Math.abs(left) < Math.abs(need)", "true"],
  ["the field leaves its box", "the push in a box, and by the pan", PUSH, "Math.max(0, room)", "need"],
  ["no pan", "the push in a box, and by the pan", PUSH, "frame.style.setProperty(PAN, `${to}px`);", "void 0;"],
  ["the keys wait where the frame can scroll to them", "nothing slips", CSS, "overflow:clip", "x-overflow:clip"],
  ["a new shape is pushed from the old one's place", "a turn while the keys are up", PUSH, "anew ? 0 : pan.to", "pan.to"],
  ["a contained page under the clock", "a contained page", CSS, "clip-path", "x-path"],
  ["the whole of a tall field", "the caret in a tall field", PUSH, "ends = caretLine(field, root).map(onGlass);", "void 0;"],
  ["the keys outlive the page", "the page goes while the keys are up", ATTACH, 'view.addEventListener("pagehide", end, { signal });', "", "chromium"],
  ["the keys outlive the field", "the field goes while the keys are up", ATTACH, "|| !takesText(field)", ""],
  ["the scale of the frame is left out", "a page as the frame's children", PUSH, "* field.offsetHeight", "* height"],
  ["a real finger opens them", "a real touch opens nothing", ATTACH, 'finger = Reflect.get(view.PointerEvent.prototype, "pointerType", event) !== "mouse";', ""],
  ["it moves all the same", "without motion", PUSH, ".matches ? 0 : SLIDE", ".matches ? SLIDE : SLIDE"],
  ["the page is slower than the keys", "the slide", PUSH, "duration: 420", "duration: 900"],
  ["no word before the input", "typing", TYPING, 'send(field, "InputEvent", "beforeinput", says)', "true"],
  ["WebKit's own word is heard too (WebKit only)", "typing", TYPING, "if (running && event.isTrusted)", "if (false)", "webkit"],
  ["the field is always left", "Enter", TYPING, "if (leaves || !sends)", "if (true)"],
  ["a finger can't slide", "the keys under a hand", ATTACH, "if (key ? isChar(key) : !root.contains(under))", "if (false)"],
  ["a password is lit", "the real keyboard, and a password", ATTACH, 'dataset.secret === "false"', "true"],
  ["the keys take all of the glass", "on its side", ATTACH, "half * 0.47, half - 120", "half"],
  ["the keys lie under the cutout", "on its side", CSS, "var(--phone-sim-safe-left)", "0px"],
  ["a turn isn't followed", "a turn while the keys are up", ATTACH, 'fit(height - 2 * px("bezel"));', "void 0;"],
  ["the keys lie over both halves", "a folded phone", CSS, "right:var(--phone-sim-beside-right,0px)", "right:0"],
  ["the focus in a shadow root is missed", "a shadow root", ATTACH, 'node.addEventListener("focusin", soon, { signal: ends.signal });', ""],
  ["a made finger is taken for a real one", "the mouse as a finger", ATTACH, 'Reflect.get(view.PointerEvent.prototype, "pointerType", event)', "event.pointerType"],
  ["the keyboard stays behind", "attached late, and taken away", ATTACH, "root.remove();", ""],
  ["the turned glass is taken for a flat one", "in 3D", PUSH, "* field.offsetHeight", "* height"],
];

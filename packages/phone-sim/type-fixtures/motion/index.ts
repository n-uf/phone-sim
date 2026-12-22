// The motion bridge, with only @n-uf/motion installed.
import { attachMouseSwipe } from "@n-uf/phone-sim/dom";
import { connectPhoneSimMotion, motionSwipeSink, type MotionSwipeSinkOptions } from "@n-uf/phone-sim/motion";

const options: MotionSwipeSinkOptions = {};
const detach: () => void = attachMouseSwipe(document.body, { sink: motionSwipeSink(options) });
const disconnect: () => void = connectPhoneSimMotion(document);
export { detach, disconnect };

import { useEffect, useRef, type RefObject } from "react";
import { AccessibilityInfo } from "react-native";

/** Whether the phone is set to less motion, now: read `current` when something is about to move. */
export function useCalm(): RefObject<boolean> {
  const calm = useRef(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => (calm.current = on));
    const heard = AccessibilityInfo.addEventListener("reduceMotionChanged", (on) => (calm.current = on));
    return () => heard.remove();
  }, []);
  return calm;
}

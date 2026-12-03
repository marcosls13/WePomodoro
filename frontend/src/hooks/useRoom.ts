import { useEffect, useState, useSyncExternalStore } from "react";
import { getRoomSnapshot, subscribeRoom } from "../roomClient";
import { msUntilNextSecond, timerAt } from "../lib/timer";
export function useRoom() {
  const state = useSyncExternalStore(subscribeRoom, getRoomSnapshot);
  const [now, setNow] = useState(() => Date.now());
  const startedAt = state?.startedAt ?? null;
  const offset = state ? state.serverNow - state.receivedAt : 0;
  useEffect(() => {
    if (startedAt === null) return;
    let timer: ReturnType<typeof setTimeout>;
    // Redraw exactly when the displayed second changes, so every tab flips
    // together; also redraw at once when a hidden tab becomes visible again.
    const tick = () => {
      clearTimeout(timer);
      const at = Date.now();
      setNow(at);
      timer = setTimeout(tick, msUntilNextSecond(startedAt, at + offset) + 5);
    };
    timer = setTimeout(tick, 0);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [startedAt, offset]);
  return state
    ? {
        ...state,
        ...timerAt(state.startedAt, state.settings, now + offset),
      }
    : null;
}

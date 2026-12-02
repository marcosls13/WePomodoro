import { useEffect, useState, useSyncExternalStore } from "react";
import { getRoomSnapshot, subscribeRoom } from "../roomClient";
import { timerAt } from "../lib/timer";
export function useRoom() {
  const state = useSyncExternalStore(subscribeRoom, getRoomSnapshot);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 250);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return state
    ? {
        ...state,
        ...timerAt(
          state.startedAt,
          state.settings,
          now + state.serverNow - state.receivedAt,
        ),
      }
    : null;
}

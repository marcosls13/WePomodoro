import { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  COMBO_WINDOW_MS,
  INITIAL_COOKIES,
  click,
  expire,
  multiplierFor,
} from "../lib/cookie";

// Single player: the count lives only on this screen and nothing is sent to the
// server, so it needs no lobby.
export default function CookieClicker() {
  const [state, setState] = useState(INITIAL_COOKIES);
  const multiplier = multiplierFor(state.streak);

  // Stopping for longer than the combo window drops the multiplier back to x1.
  useEffect(() => {
    if (state.lastClickAt === null) return;
    const timer = setTimeout(() => {
      setState((current) => expire(current, Date.now()));
    }, COMBO_WINDOW_MS + 20);
    return () => {
      clearTimeout(timer);
    };
  }, [state.lastClickAt]);

  return (
    <div className="flex w-full flex-col items-center gap-4 text-center dark:text-white">
      <p className="text-3xl font-bold tabular-nums" aria-live="polite">
        {state.cookies} {state.cookies === 1 ? "cookie" : "cookies"}
      </p>
      <p
        className={`rounded-full px-3 py-1 text-sm font-semibold transition-colors ${
          multiplier > 1
            ? "bg-red-600 text-white"
            : "bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-gray-300"
        }`}
      >
        x{multiplier}
      </p>
      <motion.button
        type="button"
        aria-label="Cookie: click to collect"
        whileTap={{ scale: 0.9 }}
        onClick={() => {
          setState((current) => click(current, Date.now()));
        }}
        className="cursor-pointer select-none text-8xl leading-none"
      >
        🍪
      </motion.button>
      <p className="max-w-xs text-xs text-gray-500 dark:text-gray-300">
        Keep clicking without stopping to raise your multiplier, up to x5.
      </p>
    </div>
  );
}

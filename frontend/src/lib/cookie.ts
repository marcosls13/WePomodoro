// Cookie Clicker rules. A click is worth the current multiplier; clicking again
// within COMBO_WINDOW_MS keeps the streak going, and every CLICKS_PER_LEVEL
// clicks in a row raise the multiplier by one, up to x5.
export const COMBO_WINDOW_MS = 1000;
export const CLICKS_PER_LEVEL = 5;
export const MAX_MULTIPLIER = 5;

export interface CookieState {
  cookies: number;
  streak: number; // clicks in a row (0 for the first click of a streak)
  lastClickAt: number | null;
}

export const INITIAL_COOKIES: CookieState = {
  cookies: 0,
  streak: 0,
  lastClickAt: null,
};

export const multiplierFor = (streak: number) =>
  Math.min(MAX_MULTIPLIER, 1 + Math.floor(streak / CLICKS_PER_LEVEL));

export function click(state: CookieState, now: number): CookieState {
  const streak =
    state.lastClickAt !== null && now - state.lastClickAt <= COMBO_WINDOW_MS
      ? state.streak + 1
      : 0;
  return {
    cookies: state.cookies + multiplierFor(streak),
    streak,
    lastClickAt: now,
  };
}

// The streak is lost once the player stops clicking for longer than the window.
export function expire(state: CookieState, now: number): CookieState {
  return state.lastClickAt !== null && now - state.lastClickAt > COMBO_WINDOW_MS
    ? { ...state, streak: 0 }
    : state;
}

import { describe, expect, test } from "vitest";
import {
  CLICKS_PER_LEVEL,
  COMBO_WINDOW_MS,
  INITIAL_COOKIES,
  MAX_MULTIPLIER,
  click,
  expire,
  multiplierFor,
  type CookieState,
} from "./cookie";

// n quick clicks, 100 ms apart, starting at `from`.
function clicks(n: number, from = 0, state: CookieState = INITIAL_COOKIES) {
  let s = state;
  for (let i = 0; i < n; i++) s = click(s, from + i * 100);
  return s;
}

describe("multiplierFor", () => {
  test("goes up one level every five clicks in a row, up to x5", () => {
    expect(multiplierFor(0)).toBe(1);
    expect(multiplierFor(CLICKS_PER_LEVEL - 1)).toBe(1);
    expect(multiplierFor(CLICKS_PER_LEVEL)).toBe(2);
    expect(multiplierFor(CLICKS_PER_LEVEL * 4)).toBe(MAX_MULTIPLIER);
    expect(multiplierFor(1000)).toBe(MAX_MULTIPLIER);
  });
});

describe("click", () => {
  test("a single click gives one cookie", () => {
    expect(click(INITIAL_COOKIES, 0)).toEqual({
      cookies: 1,
      streak: 0,
      lastClickAt: 0,
    });
  });

  test("the first five clicks are worth x1, then the multiplier rises", () => {
    expect(clicks(5).cookies).toBe(5);
    expect(clicks(6).cookies).toBe(5 + 2); // the sixth click is x2
    expect(clicks(11).cookies).toBe(5 + 5 * 2 + 3); // the eleventh is x3
  });

  test("never pays more than x5 per click", () => {
    const before = clicks(40);
    const after = click(before, 40 * 100);

    expect(after.cookies - before.cookies).toBe(MAX_MULTIPLIER);
  });

  test("a pause longer than the window starts a new streak", () => {
    const fast = clicks(12);
    const lastAt = fast.lastClickAt ?? 0;

    const after = click(fast, lastAt + COMBO_WINDOW_MS + 1);

    expect(after.streak).toBe(0);
    expect(after.cookies - fast.cookies).toBe(1);
  });

  test("a click exactly at the window edge keeps the streak", () => {
    const first = click(INITIAL_COOKIES, 0);

    expect(click(first, COMBO_WINDOW_MS).streak).toBe(1);
  });
});

describe("expire", () => {
  test("drops the streak once the player has stopped for longer than the window", () => {
    const s = clicks(12);
    const lastAt = s.lastClickAt ?? 0;

    expect(expire(s, lastAt + COMBO_WINDOW_MS).streak).toBe(s.streak);
    expect(expire(s, lastAt + COMBO_WINDOW_MS + 1)).toEqual({
      ...s,
      streak: 0,
    });
  });

  test("keeps the cookies and ignores a state that has not clicked yet", () => {
    expect(expire(INITIAL_COOKIES, 99999)).toBe(INITIAL_COOKIES);
    expect(expire(clicks(3), 99999).cookies).toBe(3);
  });
});

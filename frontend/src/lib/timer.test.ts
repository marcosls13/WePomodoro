import { describe, expect, test } from "vitest";
import { formatTime, msUntilNextSecond, timerAt } from "./timer";

const settings = { focusSeconds: 100, breakSeconds: 60 };

describe("formatTime", () => {
  test("formats minutes and seconds", () => {
    expect(formatTime(0)).toBe("00:00");
    expect(formatTime(59)).toBe("00:59");
    expect(formatTime(61)).toBe("01:01");
    expect(formatTime(3599)).toBe("59:59");
    expect(formatTime(3600)).toBe("60:00");
  });

  test("clamps negatives to zero and rounds fractions up", () => {
    expect(formatTime(-1)).toBe("00:00");
    expect(formatTime(0.2)).toBe("00:01");
  });
});

describe("timerAt", () => {
  test("waits with a full focus period before the room starts", () => {
    expect(timerAt(null, settings, 123456)).toEqual({
      phase: "waiting",
      remaining: 100,
    });
  });

  test("counts down focus, then break, then repeats", () => {
    expect(timerAt(0, settings, 0)).toEqual({ phase: "focus", remaining: 100 });
    expect(timerAt(0, settings, 40_000)).toEqual({
      phase: "focus",
      remaining: 60,
    });
    expect(timerAt(0, settings, 100_000)).toEqual({
      phase: "break",
      remaining: 60,
    });
    expect(timerAt(0, settings, 150_000)).toEqual({
      phase: "break",
      remaining: 10,
    });
    expect(timerAt(0, settings, 160_000)).toEqual({
      phase: "focus",
      remaining: 100,
    });
  });

  test("rounds the remaining time up and never goes before the start", () => {
    expect(timerAt(0, settings, 99_500).remaining).toBe(1);
    expect(timerAt(10_000, settings, 0)).toEqual({
      phase: "focus",
      remaining: 100,
    });
  });
});

describe("msUntilNextSecond", () => {
  test("counts to the next whole second since the start", () => {
    expect(msUntilNextSecond(1000, 1000)).toBe(1000);
    expect(msUntilNextSecond(1000, 1250)).toBe(750);
    expect(msUntilNextSecond(1000, 2999)).toBe(1);
  });

  test("waits for the start when it has not happened yet", () => {
    expect(msUntilNextSecond(5000, 4200)).toBe(800);
  });
});

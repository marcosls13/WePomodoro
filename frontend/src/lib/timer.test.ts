import { describe, expect, test } from "vitest";
import { formatTime, timerAt } from "./timer";

const settings = { focusSeconds: 100, breakSeconds: 60 };

describe("formatTime", () => {
  test("formats hours, minutes and seconds", () => {
    expect(formatTime(0)).toBe("00h : 00m : 00s");
    expect(formatTime(59)).toBe("00h : 00m : 59s");
    expect(formatTime(61)).toBe("00h : 01m : 01s");
    expect(formatTime(3600)).toBe("01h : 00m : 00s");
    expect(formatTime(3725)).toBe("01h : 02m : 05s");
  });

  test("clamps negatives to zero and rounds fractions up", () => {
    expect(formatTime(-1)).toBe("00h : 00m : 00s");
    expect(formatTime(0.2)).toBe("00h : 00m : 01s");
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

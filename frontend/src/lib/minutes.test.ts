import { describe, expect, test } from "vitest";
import {
  MAX_MINUTES,
  MIN_MINUTES,
  onlyDigits,
  parseMinutes,
  stepMinutes,
} from "./minutes";

describe("onlyDigits", () => {
  test("drops everything that is not a digit", () => {
    expect(onlyDigits("5a0")).toBe("50");
    expect(onlyDigits("-1.5e2")).toBe("152");
    expect(onlyDigits("")).toBe("");
  });
});

describe("parseMinutes", () => {
  test("accepts whole minutes inside the range", () => {
    expect(parseMinutes("1")).toBe(MIN_MINUTES);
    expect(parseMinutes("50")).toBe(50);
    expect(parseMinutes("60")).toBe(MAX_MINUTES);
    expect(parseMinutes("05")).toBe(5);
  });

  test("rejects empty or out-of-range text instead of correcting it", () => {
    expect(parseMinutes("")).toBeNull();
    expect(parseMinutes("0")).toBeNull();
    expect(parseMinutes("61")).toBeNull();
    expect(parseMinutes("150")).toBeNull();
    expect(parseMinutes("5.5")).toBeNull();
  });

  test("uses the given maximum", () => {
    expect(parseMinutes("30", 20)).toBeNull();
    expect(parseMinutes("20", 20)).toBe(20);
  });
});

describe("stepMinutes", () => {
  test("moves one minute up or down", () => {
    expect(stepMinutes("25", 1)).toBe("26");
    expect(stepMinutes("25", -1)).toBe("24");
  });

  test("stays inside the range", () => {
    expect(stepMinutes("1", -1)).toBe("1");
    expect(stepMinutes("60", 1)).toBe("60");
    expect(stepMinutes("150", -1)).toBe("60");
  });

  test("starts from the minimum when the field is empty", () => {
    expect(stepMinutes("", 1)).toBe("2");
    expect(stepMinutes("", -1)).toBe("1");
  });
});

// The example from issue #30: from 25, delete twice and type 5 then 0.
test("typing 50 over 25 keeps every keystroke", () => {
  let text = "25";
  text = onlyDigits(text.slice(0, -1)); // backspace
  text = onlyDigits(text.slice(0, -1)); // backspace
  expect(text).toBe("");
  text = onlyDigits(`${text}5`);
  text = onlyDigits(`${text}0`);
  expect(text).toBe("50");
  expect(parseMinutes(text)).toBe(50);
});

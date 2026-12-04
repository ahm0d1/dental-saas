import { describe, expect, it, vi, afterEach } from "vitest";
import {
  ageToDob,
  dobToAge,
  validateAgeInputs,
  validateBirthDateIso,
  isValidCalendarDate,
  dobFromParts,
} from "./birthDateUtils";

describe("birthDateUtils", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("ageToDob uses local today day and month", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 9, 12, 0, 0));
    expect(ageToDob(5, 0)).toBe("2021-10-09");
    expect(ageToDob(2, 3)).toBe("2024-07-09");
  });

  it("dobToAge inverts approximate age", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 9, 12, 0, 0));
    expect(dobToAge("2021-10-09")).toEqual({ years: 5, months: 0 });
  });

  it("validates age input ranges", () => {
    expect(validateAgeInputs("121", "").error).toBe("yearsRange");
    expect(validateAgeInputs("5", "12").error).toBe("monthsRange");
    expect(validateAgeInputs("", "").error).toBeUndefined();
  });

  it("rejects invalid and future calendar dates", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 9, 12, 0, 0));
    expect(isValidCalendarDate(2020, 2, 30)).toBe(false);
    expect(validateBirthDateIso("2030-01-01").error).toBe("futureDate");
    expect(validateBirthDateIso(dobFromParts(9, 10, 2020)).error).toBeUndefined();
  });
});

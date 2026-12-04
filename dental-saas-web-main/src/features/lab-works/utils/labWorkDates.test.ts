import { describe, expect, it } from "vitest";
import { addCalendarDays, clinicTodayDateString } from "./labWorkDates";

describe("lab work calendar dates", () => {
  it("adds days without crossing a timezone boundary", () => {
    expect(addCalendarDays("2026-10-21", 5)).toBe("2026-10-26");
    expect(addCalendarDays("2026-10-21", 0)).toBe("2026-10-21");
    expect(addCalendarDays("2026-10-31", 1)).toBe("2026-11-01");
  });

  it("uses the clinic timezone when UTC is still the previous day", () => {
    const instant = new Date("2026-10-21T23:30:00Z");
    expect(clinicTodayDateString("Africa/Cairo", instant)).toBe("2026-10-22");
    expect(clinicTodayDateString("UTC", instant)).toBe("2026-10-21");
  });
});

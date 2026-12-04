import { describe, expect, it } from "vitest";
import { createDefaultClinicWorkingHours } from "./defaults";
import {
  computeVisibleHourRange,
  copyDayToAll,
  isClosedDay,
  slotFitsBeforeClosing,
} from "./clinicHoursUtils";

describe("clinicHoursUtils", () => {
  const schedule = createDefaultClinicWorkingHours();

  it("detects closed days", () => {
    const closed = new Date(2026, 9, 16);
    schedule.friday.is_open = false;
    expect(isClosedDay(schedule, closed)).toBe(true);
    schedule.friday.is_open = true;
  });

  it("computes visible range from open days", () => {
    const monday = new Date(2026, 9, 12);
    schedule.monday.open = "08:00";
    schedule.monday.close = "20:00";
    const range = computeVisibleHourRange(schedule, [monday], []);
    expect(range.startHour).toBe(8);
    expect(range.endHour).toBe(20);
  });

  it("expands visible range to include legacy appointments", () => {
    const monday = new Date(2026, 9, 12);
    const range = computeVisibleHourRange(schedule, [monday], [
      { scheduled_at: new Date(2026, 9, 12, 22, 0).toISOString(), duration_minutes: 30 },
    ]);
    expect(range.endHour).toBeGreaterThanOrEqual(23);
  });

  it("copyDayToAll copies open/close to other days", () => {
    const base = createDefaultClinicWorkingHours();
    base.tuesday.is_open = true;
    base.tuesday.open = "10:30";
    base.tuesday.close = "18:45";
    base.wednesday.is_open = false;

    const copied = copyDayToAll(base, "tuesday");
    expect(copied.monday).toEqual({ is_open: true, open: "10:30", close: "18:45" });
    expect(copied.wednesday).toEqual({ is_open: true, open: "10:30", close: "18:45" });
    expect(copied.tuesday).toEqual(base.tuesday);
    expect(copied).not.toBe(base);
  });

  it("slot fits before closing", () => {
    expect(slotFitsBeforeClosing("09:00", "21:00", "20:30", 30)).toBe(true);
    expect(slotFitsBeforeClosing("09:00", "21:00", "20:45", 30)).toBe(false);
    expect(slotFitsBeforeClosing("09:00", "21:00", "20:30", 30)).toBe(true);
    expect(slotFitsBeforeClosing("09:00", "21:00", "21:00", 15)).toBe(false);
  });
});

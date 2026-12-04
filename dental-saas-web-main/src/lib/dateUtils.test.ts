import { describe, expect, it } from "vitest";
import {
  endOfWeek,
  getWeekDates,
  monthGridLeadingDayCount,
  startOfWeek,
  weekDayColumnIndex,
} from "./dateUtils";

describe("dateUtils (Saturday-first week)", () => {
  it("maps each weekday to the correct column index", () => {
    // Sat=0, Sun=1, Mon=2, Tue=3, Wed=4, Thu=5, Fri=6
    expect(weekDayColumnIndex(new Date(2026, 9, 10))).toBe(0);
    expect(weekDayColumnIndex(new Date(2026, 9, 11))).toBe(1);
    expect(weekDayColumnIndex(new Date(2026, 9, 12))).toBe(2);
    expect(weekDayColumnIndex(new Date(2026, 9, 13))).toBe(3);
    expect(weekDayColumnIndex(new Date(2026, 9, 14))).toBe(4);
    expect(weekDayColumnIndex(new Date(2026, 9, 15))).toBe(5);
    expect(weekDayColumnIndex(new Date(2026, 9, 16))).toBe(6);
  });

  it("startOfWeek returns Saturday for any day in the week", () => {
    const wed = new Date(2026, 9, 14);
    const sat = startOfWeek(wed);
    expect(sat.getDay()).toBe(6);
    expect(sat.getDate()).toBe(10);
    expect(sat.getHours()).toBe(0);
  });

  it("startOfWeek on Saturday stays that Saturday", () => {
    const sat = new Date(2026, 9, 10, 15, 30);
    const start = startOfWeek(sat);
    expect(start.getFullYear()).toBe(2026);
    expect(start.getMonth()).toBe(9);
    expect(start.getDate()).toBe(10);
  });

  it("endOfWeek is Friday end-of-day in the same week", () => {
    const wed = new Date(2026, 9, 14);
    const end = endOfWeek(wed);
    expect(end.getDay()).toBe(5);
    expect(end.getDate()).toBe(16);
    expect(end.getHours()).toBe(23);
    expect(end.getMinutes()).toBe(59);
  });

  it("week navigation across month boundary", () => {
    const tue = new Date(2026, 10, 3); // Tue Nov 3
    const start = startOfWeek(tue);
    expect(start.getMonth()).toBe(9);
    expect(start.getDate()).toBe(31); // Sat Oct 31
    const dates = getWeekDates(tue);
    expect(dates).toHaveLength(7);
    expect(dates[0].getDate()).toBe(31);
    expect(dates[6].getDate()).toBe(6);
    expect(dates[6].getMonth()).toBe(10);
  });

  it("week navigation across year boundary", () => {
    const thu = new Date(2026, 0, 1); // Thu Jan 1 2026
    const start = startOfWeek(thu);
    expect(start.getFullYear()).toBe(2025);
    expect(start.getMonth()).toBe(11);
    expect(start.getDate()).toBe(27);
  });

  it("month grid leading padding for Saturday-first layout", () => {
    // March 1 2026 is Sunday → one leading cell (Saturday Feb 28)
    expect(monthGridLeadingDayCount(new Date(2026, 2, 1))).toBe(1);
    // March 7 2026 is Saturday → column 0
    expect(monthGridLeadingDayCount(new Date(2026, 2, 7))).toBe(0);
  });
});

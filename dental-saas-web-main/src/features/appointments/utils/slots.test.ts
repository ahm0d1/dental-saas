import { describe, expect, it } from "vitest";
import { generateSlots, visibleSlots } from "./slots";

const date = "2026-10-15";

function at(hour: number, minute = 0): string {
  return new Date(2026, 9, 15, hour, minute, 0, 0).toISOString();
}

describe("generateSlots", () => {
  const now = new Date(2026, 9, 14, 12, 0, 0, 0);

  it("allows back-to-back appointments (no overlap)", () => {
    const booked = [{ scheduled_at: at(10, 0), duration_minutes: 30 }];
    const slots = generateSlots(date, booked, 30, now);
    const tenThirty = slots.find((s) => s.value === "10:30");
    expect(tenThirty?.disabled).toBe(false);
  });

  it("disables partial overlap", () => {
    const booked = [{ scheduled_at: at(10, 0), duration_minutes: 45 }];
    const slots = generateSlots(date, booked, 30, now);
    expect(slots.find((s) => s.value === "10:15")?.disabled).toBe(true);
    expect(slots.find((s) => s.value === "10:45")?.disabled).toBe(false);
  });

  it("disables when duration is longer than the gap", () => {
    const booked = [
      { scheduled_at: at(10, 0), duration_minutes: 30 },
      { scheduled_at: at(11, 0), duration_minutes: 30 },
    ];
    const slots = generateSlots(date, booked, 45, now);
    expect(slots.find((s) => s.value === "10:30")?.disabled).toBe(true);
  });

  it("disables slots before now on today", () => {
    const today = "2026-10-15";
    const nowToday = new Date(2026, 9, 15, 10, 20, 0, 0);
    const slots = generateSlots(today, [], 15, nowToday);
    expect(slots.find((s) => s.value === "10:00")?.disabled).toBe(true);
    expect(slots.find((s) => s.value === "10:15")?.disabled).toBe(true);
    expect(slots.find((s) => s.value === "10:30")?.disabled).toBe(false);
  });

  it("does not offer slots that end after clinic close", () => {
    const slots = generateSlots(date, [], 60, now);
    const values = slots.map((s) => s.value);
    expect(values).not.toContain("20:30");
    expect(slots.find((s) => s.value === "20:00")?.disabled).toBe(false);
  });

  it("ignores cancelled appointments when passed an empty booked list", () => {
    const slots = generateSlots(date, [], 30, now);
    expect(slots.some((s) => !s.disabled)).toBe(true);
  });

  it("includes extra off-grid time for edit mode", () => {
    const booked: { scheduled_at: string; duration_minutes: number }[] = [];
    const slots = generateSlots(date, booked, 30, now, "10:07");
    expect(slots.find((s) => s.value === "10:07")?.disabled).toBe(false);
  });
});

describe("visibleSlots", () => {
  const now = new Date(2026, 9, 14, 12, 0, 0, 0);
  const hours = { open: "09:00", close: "12:00" };
  const shown = (duration: number, booked: { scheduled_at: string; duration_minutes: number }[] = [], at = now, keep?: string) =>
    visibleSlots(generateSlots(date, booked, duration, at, null, hours), duration, keep).map((s) => s.value);

  it("steps by the duration and keeps the start that ends right before a booking", () => {
    const booked = [{ scheduled_at: at(10, 15), duration_minutes: 15 }];
    expect(shown(30, booked)).toEqual(["09:00", "09:30", "09:45", "10:30", "11:00", "11:30"]);
  });

  it("steps by an hour with no bookings", () => {
    expect(shown(60)).toEqual(["09:00", "10:00", "11:00"]);
  });

  it("handles a duration that is not a multiple of 15", () => {
    expect(shown(20)).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00", "11:30"]);
  });

  it("shows every free start for 15-minute services", () => {
    const all = generateSlots(date, [], 15, now, null, hours).map((s) => s.value);
    expect(shown(15)).toEqual(all);
  });

  it("starts from the first free time today", () => {
    const nowToday = new Date(2026, 9, 15, 10, 7, 0, 0);
    expect(shown(30, [], nowToday)).toEqual(["10:15", "10:45", "11:15", "11:30"]);
  });

  it("always shows the selected time", () => {
    expect(shown(30, [], now, "09:15")).toContain("09:15");
  });
});

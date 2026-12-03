import { describe, expect, it } from "vitest";
import { generateSlots } from "./slots";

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

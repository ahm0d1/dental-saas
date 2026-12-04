import { describe, expect, it } from "vitest";
import { wasRescheduled } from "./wasRescheduled";

const before = { scheduled_at: "2026-11-20T08:00:00.000Z", doctor_id: "doctor-1" };

describe("wasRescheduled", () => {
  it("is true when the start time or the doctor changes", () => {
    expect(wasRescheduled(before, { ...before, scheduled_at: "2026-11-20T09:00:00Z" })).toBe(true);
    expect(wasRescheduled(before, { ...before, doctor_id: "doctor-2" })).toBe(true);
  });

  it("is false for the same slot written differently, or without a result", () => {
    expect(wasRescheduled(before, { ...before, scheduled_at: "2026-11-20T10:00:00+02:00" })).toBe(false);
    expect(wasRescheduled(before, null)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { clinicSlotIsInFuture } from "./clinicDateTime";

describe("clinicSlotIsInFuture", () => {
  const now = new Date("2026-11-13T08:00:00.000Z"); // 10:00 in Cairo

  it("compares the clinic wall-clock time with now", () => {
    expect(clinicSlotIsInFuture("2026-11-13", "10:30", "Africa/Cairo", now)).toBe(true);
    expect(clinicSlotIsInFuture("2026-11-13", "09:30", "Africa/Cairo", now)).toBe(false);
    expect(clinicSlotIsInFuture("2026-11-12", "18:00", "Africa/Cairo", now)).toBe(false);
  });
});

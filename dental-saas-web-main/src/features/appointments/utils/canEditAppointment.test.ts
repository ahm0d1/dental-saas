import { describe, expect, it } from "vitest";
import { canEditAppointment } from "./canEditAppointment";

describe("canEditAppointment", () => {
  it("allows open appointments, including a visit in progress", () => {
    for (const status of ["pending_confirmation", "scheduled", "checked_in", "in_progress"] as const) {
      expect(canEditAppointment({ status })).toBe(true);
    }
  });

  it("hides edit for closed appointments", () => {
    for (const status of ["completed", "cancelled", "no_show", "expired"] as const) {
      expect(canEditAppointment({ status })).toBe(false);
    }
  });
});

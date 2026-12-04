import { describe, expect, it } from "vitest";
import { DoctorAvailability } from "@/types";
import {
  buildCheckInStatusPayload,
  canConfirmReassignDoctor,
  canUserCheckInAppointment,
  resolveInitialDoctorSelection,
  sortDoctorsForCheckIn,
} from "./checkInDoctorUtils";

function doctor(partial: Partial<DoctorAvailability> & Pick<DoctorAvailability, "id" | "name">): DoctorAvailability {
  return {
    state: "free",
    waiting_count: 0,
    in_visit: false,
    next_booking_at: null,
    works_today: true,
    ...partial,
  };
}

describe("sortDoctorsForCheckIn", () => {
  it("orders free before busy, then lower waiting count, then off-day last", () => {
    const input = [
      doctor({ id: "1", name: "Busy many", state: "busy", waiting_count: 3 }),
      doctor({ id: "2", name: "Free off", state: "free", works_today: false }),
      doctor({ id: "3", name: "Free one wait", state: "free", waiting_count: 1 }),
      doctor({ id: "4", name: "Free clear", state: "free", waiting_count: 0 }),
    ];

    const sorted = sortDoctorsForCheckIn(input).map((item) => item.id);
    expect(sorted).toEqual(["4", "3", "2", "1"]);
  });
});

describe("resolveInitialDoctorSelection", () => {
  it("preselects appointment doctor when present in list", () => {
    const doctors = [doctor({ id: "a", name: "A" }), doctor({ id: "b", name: "B" })];
    expect(resolveInitialDoctorSelection(doctors, "b")).toBe("b");
  });

  it("returns empty when appointment doctor is missing from list", () => {
    const doctors = [doctor({ id: "a", name: "A" })];
    expect(resolveInitialDoctorSelection(doctors, "missing")).toBe("");
  });
});

describe("canUserCheckInAppointment", () => {
  it("allows receptionist regardless of assigned doctor", () => {
    expect(
      canUserCheckInAppointment(
        { id: "u1", role: "receptionist" },
        { doctor_id: "doc-other" },
      ),
    ).toBe(true);
  });

  it("allows doctor only when assigned to the appointment", () => {
    expect(
      canUserCheckInAppointment({ id: "doc-1", role: "doctor" }, { doctor_id: "doc-1" }),
    ).toBe(true);
    expect(
      canUserCheckInAppointment({ id: "doc-1", role: "doctor" }, { doctor_id: "doc-2" }),
    ).toBe(false);
  });
});

describe("canConfirmReassignDoctor", () => {
  it("is false when selection matches current doctor", () => {
    expect(canConfirmReassignDoctor("doc-1", "doc-1")).toBe(false);
  });

  it("is true when a different doctor is selected", () => {
    expect(canConfirmReassignDoctor("doc-1", "doc-2")).toBe(true);
  });
});

describe("buildCheckInStatusPayload", () => {
  it("omits doctor_id when unchanged", () => {
    expect(buildCheckInStatusPayload("doc-1", "doc-1")).toEqual({ status: "checked_in" });
  });

  it("includes doctor_id only when selection differs", () => {
    expect(buildCheckInStatusPayload("doc-1", "doc-2")).toEqual({
      status: "checked_in",
      doctor_id: "doc-2",
    });
  });
});

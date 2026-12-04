import { describe, expect, it } from "vitest";
import { freedSlotFromAppointment } from "./freedSlot";

const now = new Date("2026-11-13T08:00:00.000Z"); // 10:00 in Cairo

const appointment = {
  scheduled_at: "2026-11-14T08:30:00.000Z", // 10:30 in Cairo
  duration_minutes: 30,
  patient_id: "patient-1",
  doctor_id: "doctor-1",
  doctor: { id: "doctor-1", name: "Dr. Mona" },
};

describe("freedSlotFromAppointment", () => {
  it("returns the clinic-local slot with the leaving patient", () => {
    expect(freedSlotFromAppointment(appointment, "Africa/Cairo", undefined, now)).toEqual({
      doctorId: "doctor-1",
      doctorName: "Dr. Mona",
      date: "2026-11-14",
      time: "10:30",
      durationMinutes: 30,
      patientId: "patient-1",
    });
  });

  it("uses a reassigned doctor without the old doctor's name", () => {
    expect(freedSlotFromAppointment(appointment, "Africa/Cairo", "doctor-2", now)).toMatchObject({
      doctorId: "doctor-2",
      doctorName: undefined,
    });
  });

  it("returns null for a slot that has already started", () => {
    expect(
      freedSlotFromAppointment({ ...appointment, scheduled_at: "2026-11-13T07:30:00.000Z" }, "Africa/Cairo", undefined, now)
    ).toBeNull();
  });
});

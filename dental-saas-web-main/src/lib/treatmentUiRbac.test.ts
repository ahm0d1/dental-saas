import { describe, expect, it } from "vitest";
import {
  canAddSession,
  canCreatePatientTreatment,
  canDeleteTreatment,
  canManageTreatmentStatus,
  canMarkTeeth,
  canReopenTooth,
  requiresAppointmentToAddTreatment,
} from "./treatmentUiRbac";

describe("treatmentUiRbac", () => {
  describe("owner", () => {
    const role = "owner" as const;
    it("has full treatment UI access", () => {
      expect(canMarkTeeth(role)).toBe(true);
      expect(canReopenTooth(role)).toBe(true);
      expect(canManageTreatmentStatus(role)).toBe(true);
      expect(canDeleteTreatment(role)).toBe(true);
      expect(canAddSession(role)).toBe(true);
      expect(canCreatePatientTreatment(role)).toBe(true);
    });
  });

  describe("doctor", () => {
    const role = "doctor" as const;
    it("matches owner for clinical controls", () => {
      expect(canMarkTeeth(role)).toBe(true);
      expect(canReopenTooth(role)).toBe(true);
      expect(canManageTreatmentStatus(role)).toBe(true);
      expect(canDeleteTreatment(role)).toBe(true);
      expect(canAddSession(role)).toBe(true);
      expect(canCreatePatientTreatment(role)).toBe(true);
    });
  });

  describe("receptionist", () => {
    const role = "receptionist" as const;
    it("requires an appointment context to add treatments", () => {
      expect(requiresAppointmentToAddTreatment(role)).toBe(true);
    });
    it("is view-only for tooth/session/clinical controls", () => {
      expect(canMarkTeeth(role)).toBe(false);
      expect(canReopenTooth(role)).toBe(false);
      expect(canManageTreatmentStatus(role)).toBe(false);
      expect(canDeleteTreatment(role)).toBe(false);
      expect(canAddSession(role)).toBe(false);
      expect(canCreatePatientTreatment(role)).toBe(true);
    });
  });

  it("denies unauthenticated roles", () => {
    expect(canMarkTeeth(null)).toBe(false);
    expect(canAddSession(undefined)).toBe(false);
    expect(canCreatePatientTreatment(null)).toBe(false);
    expect(canCreatePatientTreatment(undefined)).toBe(false);
  });
});

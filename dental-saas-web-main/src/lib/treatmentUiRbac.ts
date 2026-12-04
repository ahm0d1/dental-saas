import { UserRole } from "@/types";

/** Treatment tracking UI rules (mirrors backend roles). API remains authoritative. */
export function canMarkTeeth(role: UserRole | null | undefined): boolean {
  return role === "owner" || role === "doctor";
}

export function canReopenTooth(role: UserRole | null | undefined): boolean {
  return role === "owner" || role === "doctor";
}

export function canManageTreatmentStatus(role: UserRole | null | undefined): boolean {
  return role === "owner" || role === "doctor";
}

export function canDeleteTreatment(role: UserRole | null | undefined): boolean {
  return role === "owner" || role === "doctor";
}

export function canAddSession(role: UserRole | null | undefined): boolean {
  return role === "owner" || role === "doctor";
}

/** Reception must open the patient from an appointment to add treatments (backend requires appointment_id). */
export function requiresAppointmentToAddTreatment(role: UserRole | null | undefined): boolean {
  return role === "receptionist";
}

/** Matches POST /patient-treatments: owner, doctor, and receptionist. */
export function canCreatePatientTreatment(role: UserRole | null | undefined): boolean {
  return role === "owner" || role === "doctor" || role === "receptionist";
}

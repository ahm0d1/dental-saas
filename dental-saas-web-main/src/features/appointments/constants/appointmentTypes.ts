export const APPOINTMENT_TYPES = [
  "consultation",
  "treatment_visit",
  "follow_up",
  "emergency",
  "examination",
] as const;

export type AppointmentTypeValue = (typeof APPOINTMENT_TYPES)[number];

export function isTreatmentAppointmentType(type: AppointmentTypeValue): boolean {
  return type === "treatment_visit";
}

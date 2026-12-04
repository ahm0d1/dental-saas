import { Appointment, AppointmentStatus } from "@/types";

/**
 * The API refuses edits to closed appointments: a new visit is a new booking.
 * Completed ones are owner-only history. An in-progress visit stays editable
 * (the API then accepts note changes only).
 */
const CLOSED_FOR_EDIT: ReadonlySet<AppointmentStatus> = new Set<AppointmentStatus>([
  "completed",
  "cancelled",
  "no_show",
  "expired",
]);

export function canEditAppointment(appointment: Pick<Appointment, "status">): boolean {
  return !CLOSED_FOR_EDIT.has(appointment.status);
}

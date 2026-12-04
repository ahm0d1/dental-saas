import { Appointment } from "@/types";
import { clinicDateAndTimeFromIso, clinicSlotIsInFuture } from "./clinicDateTime";

/** A slot an appointment no longer uses, in clinic-local date and time. */
export interface FreedWaitlistSlot {
  doctorId: string;
  doctorName?: string;
  date: string;
  time: string;
  durationMinutes: number;
  /** The patient who gave up the slot; left out of the matches. */
  patientId?: string;
}

/**
 * The slot the appointment held, or null when there is nothing to offer:
 * no doctor, or the slot has already started (e.g. a no-show).
 */
export function freedSlotFromAppointment(
  appointment: Pick<Appointment, "scheduled_at" | "duration_minutes" | "patient_id" | "doctor_id" | "doctor">,
  timeZone: string,
  doctorId: string = appointment.doctor_id,
  now: Date = new Date()
): FreedWaitlistSlot | null {
  const local = clinicDateAndTimeFromIso(appointment.scheduled_at, timeZone);
  if (!local || !doctorId) return null;
  if (!clinicSlotIsInFuture(local.date, local.time, timeZone, now)) return null;

  return {
    doctorId,
    doctorName: doctorId === appointment.doctor_id ? appointment.doctor?.name : undefined,
    date: local.date,
    time: local.time,
    durationMinutes: appointment.duration_minutes,
    patientId: appointment.patient_id,
  };
}

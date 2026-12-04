import { Appointment } from "@/types";

type Slot = Pick<Appointment, "scheduled_at" | "doctor_id">;

/** Whether an edit moved the appointment to another start time or doctor, freeing its old slot. */
export function wasRescheduled(before: Slot, after: Slot | null | undefined): boolean {
  if (!after) return false;
  return (
    new Date(before.scheduled_at).getTime() !== new Date(after.scheduled_at).getTime() ||
    before.doctor_id !== after.doctor_id
  );
}

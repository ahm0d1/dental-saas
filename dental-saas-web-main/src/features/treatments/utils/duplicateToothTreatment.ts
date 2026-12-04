import type { PatientTreatment, TreatmentToothStatus } from "@/types";
import { clinicalStatusOf } from "@/features/treatments/utils/toothTreatmentStatus";

const ACTIVE_TOOTH_STATUSES: TreatmentToothStatus[] = ["planned", "in_progress"];

export function findActiveDuplicateOnTooth(
  serviceId: string,
  toothNumber: string,
  treatments: PatientTreatment[]
): PatientTreatment | null {
  for (const treatment of treatments) {
    if (treatment.treatment_template_id !== serviceId) continue;
    const clinical = clinicalStatusOf(treatment);
    if (clinical !== "planned" && clinical !== "in_progress") continue;

    const toothRows = treatment.teeth ?? [];
    const row = toothRows.find((t) => String(t.tooth_number) === String(toothNumber));
    if (!row) continue;
    if (!ACTIVE_TOOTH_STATUSES.includes(row.status)) continue;

    return treatment;
  }

  return null;
}

/** Teeth in `toothNumbers` that already have an active treatment for this service. */
export function activeDuplicateToothNumbers(
  serviceId: string,
  toothNumbers: string[],
  treatments: PatientTreatment[]
): string[] {
  return toothNumbers.filter(
    (number) => findActiveDuplicateOnTooth(serviceId, number, treatments) !== null
  );
}

import { PatientTreatment, PatientTreatmentStatus, TreatmentToothStatus } from "@/types";
import { clinicalStatusOf } from "./toothTreatmentStatus";

export const TEMPLATE_DURATION_MIN = 5;
export const TEMPLATE_DURATION_MAX = 120;

export function validateTemplateDurationMinutes(value: number): string | null {
  if (!Number.isFinite(value)) return "invalid";
  if (value < TEMPLATE_DURATION_MIN || value > TEMPLATE_DURATION_MAX) return "range";
  return null;
}

export function treatmentTeethList(treatment: PatientTreatment) {
  if (treatment.teeth?.length) return treatment.teeth;
  return (treatment.tooth_numbers || []).map((tooth_number) => ({
    tooth_number: String(tooth_number),
    status: "planned" as TreatmentToothStatus,
    price: treatment.agreed_price,
    completed_at: null,
  }));
}

export function hasUnresolvedTeeth(treatment: PatientTreatment): boolean {
  if (treatment.scope !== "tooth") return false;
  return treatmentTeethList(treatment).some(
    (tooth) => tooth.status !== "done" && tooth.status !== "skipped"
  );
}

export function displayTotalPrice(treatment: PatientTreatment): number {
  if (typeof treatment.total_price === "number") return treatment.total_price;
  if (treatment.scope === "tooth") {
    return treatmentTeethList(treatment)
      .filter((tooth) => tooth.status !== "skipped")
      .reduce((sum, tooth) => sum + Number(tooth.price || 0), 0);
  }
  return Number(treatment.agreed_price || 0);
}

export function statusOptionsForTreatment(
  treatment: PatientTreatment,
  all: PatientTreatmentStatus[]
): PatientTreatmentStatus[] {
  const current = clinicalStatusOf(treatment);
  let options: PatientTreatmentStatus[];

  if (current === "completed") options = ["completed", "failed"];
  else if (current === "cancelled" || current === "failed") options = [current];
  else if (current === "planned") options = ["planned", "in_progress", "cancelled"];
  else if (current === "on_hold") options = ["on_hold", "in_progress", "cancelled"];
  else options = ["in_progress", "completed", "cancelled", "failed"];

  if (hasUnresolvedTeeth(treatment)) {
    options = options.filter((status) => status !== "completed");
  }

  return options.filter((status) => all.includes(status));
}

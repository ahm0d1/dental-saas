import { clinicalStatusOf } from "@/features/treatments/utils/toothTreatmentStatus";
import type { PatientTreatment, PatientTreatmentStatus } from "@/types";

const STATUS_RANK: Record<PatientTreatmentStatus, number> = {
  in_progress: 0,
  on_hold: 1,
  planned: 2,
  completed: 3,
  cancelled: 4,
  failed: 5,
};

export function currentWholeMouthTreatments(treatments: PatientTreatment[]): PatientTreatment[] {
  return treatments
    .filter((treatment) => {
      const scope = treatment.scope || treatment.template?.scope;
      if (scope !== "full_mouth") return false;
      if (treatment.template?.category === "visit") return false;
      return true;
    })
    .sort((a, b) => STATUS_RANK[clinicalStatusOf(a)] - STATUS_RANK[clinicalStatusOf(b)]);
}

export function wholeMouthClinicalBadgeColor(
  status: PatientTreatmentStatus
): "success" | "warning" | "info" | "error" | "light" {
  if (status === "completed") return "success";
  if (status === "in_progress" || status === "on_hold") return "warning";
  if (status === "planned") return "info";
  if (status === "cancelled" || status === "failed") return "error";
  return "light";
}

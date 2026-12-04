import { PatientTreatment, PatientTreatmentStatus } from "@/types";

export function clinicalStatusOf(treatment: PatientTreatment): PatientTreatmentStatus {
  return treatment.clinical_status || treatment.status || "planned";
}

export const TREATMENT_STATUS_COLORS: Record<
  import("@/types").DerivedToothTreatmentStatus,
  { fill: string; stroke: string; label: string }
> = {
  failed: { fill: "#FEE2E2", stroke: "#DC2626", label: "Failed" },
  in_progress: { fill: "#FFEDD5", stroke: "#EA580C", label: "In progress" },
  planned: { fill: "#FEF9C3", stroke: "#CA8A04", label: "Planned" },
  completed: { fill: "#DCFCE7", stroke: "#16A34A", label: "Completed" },
  default: { fill: "#FFFFFF", stroke: "#5B6F8E", label: "None" },
};

export const DERIVED_STATUS_LABELS: Record<"en" | "ar", Record<import("@/types").DerivedToothTreatmentStatus, string>> = {
  en: {
    failed: "Failed",
    in_progress: "In progress",
    planned: "Planned",
    completed: "Completed",
    default: "None",
  },
  ar: {
    failed: "فشل",
    in_progress: "قيد التنفيذ",
    planned: "مخطط",
    completed: "مكتمل",
    default: "لا يوجد",
  },
};

export function getDerivedToothTreatmentStatusLabel(
  status: import("@/types").DerivedToothTreatmentStatus,
  locale: "en" | "ar" = "en"
): string {
  return DERIVED_STATUS_LABELS[locale]?.[status] ?? TREATMENT_STATUS_COLORS[status]?.label ?? status;
}

export function sortByExecutionOrder(treatments: PatientTreatment[]): PatientTreatment[] {
  return [...treatments].sort((a, b) => {
    const timeA = Date.parse(a.started_at || a.created_at || "") || Number.MAX_SAFE_INTEGER;
    const timeB = Date.parse(b.started_at || b.created_at || "") || Number.MAX_SAFE_INTEGER;
    return timeA - timeB;
  });
}

export function pickNextTreatment(treatments: PatientTreatment[]): PatientTreatment | null {
  const inProgress = sortByExecutionOrder(
    treatments.filter((treatment) => clinicalStatusOf(treatment) === "in_progress")
  );

  return inProgress[0] ?? null;
}

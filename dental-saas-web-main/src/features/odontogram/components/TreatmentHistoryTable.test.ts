import { describe, expect, it } from "vitest";
import { buildTreatmentHistoryRows } from "./TreatmentHistoryTable";
import type { OdontogramToothData, PatientTreatment } from "@/types";

const completedMouth: PatientTreatment = {
  id: "mouth-done",
  patient_id: "p-1",
  scope: "full_mouth",
  agreed_price: 250,
  clinical_status: "completed",
  financial_status: "unpaid",
  consent_status: "not_required",
  treatment_type: "original",
  priority: "routine",
  completed_at: "2026-10-01T00:00:00Z",
  dentist: { id: "d-1", name: "Dr. Ada" },
  template: {
    id: "svc-clean",
    name_ar: "تنظيف",
    name_en: "Cleaning",
    category: "preventive",
    scope: "full_mouth",
    default_price: 250,
    estimated_duration_minutes: 45,
    is_active: true,
  },
};

describe("buildTreatmentHistoryRows", () => {
  it("includes full_mouth treatments with no teeth and keeps per-tooth rows unchanged", () => {
    const plannedMouth: PatientTreatment = {
      ...completedMouth,
      id: "mouth-planned",
      clinical_status: "planned",
      completed_at: null,
      created_at: "2026-10-02T00:00:00Z",
    };

    const rows = buildTreatmentHistoryRows(
      {
        "16": {
          state: "done",
          treatments: [
            {
              id: "tooth-tx",
              tooth_row_id: "row-1",
              service_name_ar: "حشو",
              service_name_en: "Filling",
              status: "done",
              price: "100",
            },
          ],
        },
      },
      [completedMouth, plannedMouth]
    );

    const toothRow = rows.find((row) => row.treatmentId === "tooth-tx");
    expect(toothRow).toMatchObject({
      toothNumber: "16",
      toothRowId: "row-1",
      serviceNameEn: "Filling",
      status: "done",
      price: 100,
    });
    expect(toothRow?.wholeMouth).toBeUndefined();

    expect(rows.map((row) => row.treatmentId)).toEqual(
      expect.arrayContaining(["tooth-tx", "mouth-done", "mouth-planned"])
    );
    expect(rows.find((row) => row.treatmentId === "mouth-done")).toMatchObject({
      wholeMouth: true,
      price: 250,
      dentistName: "Dr. Ada",
      status: "done",
      serviceNameEn: "Cleaning",
    });
    expect(rows.find((row) => row.treatmentId === "mouth-planned")).toMatchObject({
      wholeMouth: true,
      status: "planned",
      serviceNameEn: "Cleaning",
    });
  });

  it("breaks activity ties by the full FDI number", () => {
    const tooth = (id: string): OdontogramToothData => ({
      state: "planned",
      treatments: [
        {
          id,
          tooth_row_id: id,
          service_name_ar: null,
          service_name_en: "Filling",
          status: "planned",
          price: "80",
        },
      ],
    });

    const rows = buildTreatmentHistoryRows({
      "54": tooth("primary"),
      "14": tooth("premolar"),
      "44": tooth("lower-premolar"),
      "46": tooth("molar"),
    });

    expect(rows.map((row) => row.toothNumber)).toEqual(["14", "44", "46", "54"]);
  });
});
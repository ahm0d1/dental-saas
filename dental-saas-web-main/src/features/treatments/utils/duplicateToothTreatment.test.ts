import { describe, expect, it } from "vitest";
import { activeDuplicateToothNumbers, findActiveDuplicateOnTooth } from "./duplicateToothTreatment";
import type { PatientTreatment } from "@/types";

const base: PatientTreatment = {
  id: "t-1",
  patient_id: "p-1",
  treatment_template_id: "svc-1",
  agreed_price: 100,
  clinical_status: "planned",
  financial_status: "unpaid",
  consent_status: "not_required",
  treatment_type: "original",
  priority: "routine",
  teeth: [{ tooth_number: "16", status: "planned", price: 100 }],
};

describe("findActiveDuplicateOnTooth", () => {
  it("detects planned duplicate on the same tooth", () => {
    expect(findActiveDuplicateOnTooth("svc-1", "16", [base])?.id).toBe("t-1");
  });

  it("ignores done teeth", () => {
    const done = {
      ...base,
      teeth: [{ tooth_number: "16", status: "done" as const, price: 100 }],
    };
    expect(findActiveDuplicateOnTooth("svc-1", "16", [done])).toBeNull();
  });

  it("lists only the selected teeth that already have the service", () => {
    const withNeighbor = {
      ...base,
      teeth: [
        { tooth_number: "16", status: "planned" as const, price: 100 },
        { tooth_number: "17", status: "done" as const, price: 100 },
      ],
    };
    expect(activeDuplicateToothNumbers("svc-1", ["16", "17", "18"], [withNeighbor])).toEqual(["16"]);
  });
});

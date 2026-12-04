import { describe, expect, it } from "vitest";
import { PatientTreatment } from "@/types";
import {
  hasUnresolvedTeeth,
  statusOptionsForTreatment,
  validateTemplateDurationMinutes,
  TEMPLATE_DURATION_MIN,
  TEMPLATE_DURATION_MAX,
} from "./treatmentFormUtils";

describe("validateTemplateDurationMinutes", () => {
  it("accepts values within 5..120", () => {
    expect(validateTemplateDurationMinutes(5)).toBeNull();
    expect(validateTemplateDurationMinutes(120)).toBeNull();
    expect(validateTemplateDurationMinutes(30)).toBeNull();
  });

  it("rejects out-of-range values", () => {
    expect(validateTemplateDurationMinutes(4)).toBe("range");
    expect(validateTemplateDurationMinutes(121)).toBe("range");
  });
});

describe("hasUnresolvedTeeth and status options", () => {
  const toothTreatment: PatientTreatment = {
    id: "t1",
    patient_id: "p1",
    scope: "tooth",
    agreed_price: 100,
    clinical_status: "in_progress",
    financial_status: "unpaid",
    consent_status: "not_required",
    treatment_type: "original",
    priority: "routine",
    teeth: [
      { tooth_number: "16", status: "done", price: 100 },
      { tooth_number: "26", status: "planned", price: 100 },
    ],
  };

  it("detects unresolved teeth", () => {
    expect(hasUnresolvedTeeth(toothTreatment)).toBe(true);
  });

  it("omits completed from status options when teeth unresolved", () => {
    const options = statusOptionsForTreatment(toothTreatment, [
      "planned",
      "in_progress",
      "completed",
      "cancelled",
    ]);
    expect(options).not.toContain("completed");
    expect(options).toContain("in_progress");
  });

  it("allows completed when all teeth resolved", () => {
    const resolved: PatientTreatment = {
      ...toothTreatment,
      teeth: [
        { tooth_number: "16", status: "done", price: 100 },
        { tooth_number: "26", status: "skipped", price: 100 },
      ],
    };
    expect(hasUnresolvedTeeth(resolved)).toBe(false);
    const options = statusOptionsForTreatment(resolved, ["in_progress", "completed", "cancelled"]);
    expect(options).toContain("completed");
  });
});

describe("template duration constants", () => {
  it("matches product rule 5..120", () => {
    expect(TEMPLATE_DURATION_MIN).toBe(5);
    expect(TEMPLATE_DURATION_MAX).toBe(120);
  });
});

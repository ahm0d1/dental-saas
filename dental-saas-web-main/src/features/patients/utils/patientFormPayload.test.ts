import { describe, expect, it } from "vitest";
import { buildPatientPayload } from "./patientFormPayload";

describe("buildPatientPayload", () => {
  it("matches legacy contract for empty optional fields", () => {
    expect(
      buildPatientPayload({
        fullName: "  Ali  ",
        phone: "0100",
        dateOfBirth: "",
        gender: "",
        address: "  ",
        notes: "  ",
        allergies: [],
        selectedConditions: [],
        hasOtherCondition: false,
        otherConditionText: "",
      })
    ).toEqual({
      full_name: "Ali",
      phone: "0100",
      date_of_birth: null,
      gender: null,
      address: null,
      notes: null,
      medical_history: { allergies: [], chronic_conditions: [] },
    });
  });

  it("sends the WhatsApp stop choice when the form gives it", () => {
    const base = {
      fullName: "Ali",
      phone: "0100",
      dateOfBirth: "",
      gender: "" as const,
      address: "",
      notes: "",
      allergies: [],
      selectedConditions: [],
      hasOtherCondition: false,
      otherConditionText: "",
    };
    expect(buildPatientPayload({ ...base, whatsappOptOut: true }).whatsapp_opt_out).toBe(true);
    expect(buildPatientPayload({ ...base, whatsappOptOut: false }).whatsapp_opt_out).toBe(false);
    expect(buildPatientPayload(base)).not.toHaveProperty("whatsapp_opt_out");
  });

  it("includes allergies array as provided", () => {
    const payload = buildPatientPayload({
      fullName: "Ali",
      phone: "0100",
      dateOfBirth: "2020-05-05",
      gender: "male",
      address: "123 Main St",
      notes: "Note",
      allergies: ["Penicillin"],
      selectedConditions: ["Diabetes"],
      hasOtherCondition: true,
      otherConditionText: "Custom",
    });
    expect(payload.medical_history).toEqual({
      allergies: ["Penicillin"],
      chronic_conditions: ["Diabetes", "Custom"],
    });
  });

  it("sends empty allergies array when none selected", () => {
    const payload = buildPatientPayload({
      fullName: "Ali",
      phone: "0100",
      dateOfBirth: "",
      gender: "",
      address: "",
      notes: "",
      allergies: [],
      selectedConditions: [],
      hasOtherCondition: false,
      otherConditionText: "",
    });
    expect(payload.medical_history?.allergies).toEqual([]);
  });
});

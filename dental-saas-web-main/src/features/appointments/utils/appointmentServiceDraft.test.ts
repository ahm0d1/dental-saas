import { describe, expect, it } from "vitest";
import { applyServiceDefaultsToAppointmentDraft } from "./appointmentServiceDraft";

describe("applyServiceDefaultsToAppointmentDraft", () => {
  const service = { default_price: 150, estimated_duration_minutes: 40 };

  it("fills duration and fee from the selected service", () => {
    expect(applyServiceDefaultsToAppointmentDraft(service)).toEqual({
      duration_minutes: 40,
      fee: 150,
    });
  });

  it("allows keeping edited duration and fee when previous draft is passed", () => {
    expect(
      applyServiceDefaultsToAppointmentDraft(service, { duration_minutes: 55, fee: 99 })
    ).toEqual({
      duration_minutes: 55,
      fee: 99,
    });
  });
});

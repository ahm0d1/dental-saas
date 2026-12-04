import { describe, expect, it } from "vitest";
import { canMutatePrescription } from "./prescriptionAccess";

describe("canMutatePrescription", () => {
  it("allows the prescribing doctor when they can write", () => {
    expect(
      canMutatePrescription({
        canWrite: true,
        role: "doctor",
        userId: "doc-1",
        doctorId: "doc-1",
      })
    ).toBe(true);
  });

  it("hides edit and delete from another doctor", () => {
    expect(
      canMutatePrescription({
        canWrite: true,
        role: "doctor",
        userId: "doc-2",
        doctorId: "doc-1",
      })
    ).toBe(false);
  });

  it("allows the clinic owner even when they did not write it", () => {
    expect(
      canMutatePrescription({
        canWrite: true,
        role: "owner",
        userId: "owner-1",
        doctorId: "doc-1",
      })
    ).toBe(true);
  });

  it("hides edit and delete without prescription:write", () => {
    expect(
      canMutatePrescription({
        canWrite: false,
        role: "owner",
        userId: "owner-1",
        doctorId: "doc-1",
      })
    ).toBe(false);
    expect(
      canMutatePrescription({
        canWrite: false,
        role: "doctor",
        userId: "doc-1",
        doctorId: "doc-1",
      })
    ).toBe(false);
  });
});

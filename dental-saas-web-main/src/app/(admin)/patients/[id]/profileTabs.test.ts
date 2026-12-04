import { describe, expect, it } from "vitest";
import { visibleProfileTabs } from "./profileTabs";

const base = {
  canRefundInvoice: false,
  canViewLabWorks: false,
  canViewPrescriptions: false,
};

describe("patient profile tab visibility", () => {
  it("keeps the existing tabs and hides prescriptions without prescription:view", () => {
    expect(visibleProfileTabs(base)).toEqual(["overview", "odontogram", "appointments", "invoices"]);
  });

  it("shows prescriptions only when prescription:view is granted", () => {
    expect(visibleProfileTabs({ ...base, canViewPrescriptions: true })).toEqual([
      "overview",
      "odontogram",
      "appointments",
      "invoices",
      "prescriptions",
    ]);
  });

  it("does not change refunds or lab works when the prescriptions flag changes", () => {
    const withOthers = { canRefundInvoice: true, canViewLabWorks: true, canViewPrescriptions: false };
    expect(visibleProfileTabs(withOthers)).toEqual([
      "overview",
      "odontogram",
      "appointments",
      "invoices",
      "refunds",
      "labWorks",
    ]);
    expect(visibleProfileTabs({ ...withOthers, canViewPrescriptions: true }).slice(0, 6)).toEqual([
      "overview",
      "odontogram",
      "appointments",
      "invoices",
      "refunds",
      "labWorks",
    ]);
  });
});

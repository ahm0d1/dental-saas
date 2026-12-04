export type PatientNavTab =
  | "overview"
  | "odontogram"
  | "appointments"
  | "invoices"
  | "refunds"
  | "labWorks"
  | "prescriptions";

/** Nav tabs in display order. Existing tabs stay put; prescriptions is last and permission-gated. */
export function visibleProfileTabs(flags: {
  canRefundInvoice: boolean;
  canViewLabWorks: boolean;
  canViewPrescriptions: boolean;
}): PatientNavTab[] {
  const tabs: PatientNavTab[] = ["overview", "odontogram", "appointments", "invoices"];
  if (flags.canRefundInvoice) tabs.push("refunds");
  if (flags.canViewLabWorks) tabs.push("labWorks");
  if (flags.canViewPrescriptions) tabs.push("prescriptions");
  return tabs;
}

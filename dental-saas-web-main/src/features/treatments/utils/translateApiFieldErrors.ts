type Translate = (path: string, fallback?: string) => string;

const INVOICE_ERROR_CODES: Record<string, string> = {
  paid_skip_requires_refund: "treatments.errors.paidSkipRequiresRefund",
  paid_invoice_pricing_locked: "treatments.errors.paidInvoicePricingLocked",
  invoice_has_active_items: "treatments.errors.invoiceHasActiveItems",
  treatment_already_invoiced: "treatments.errors.treatmentAlreadyInvoiced",
  tooth_not_removable: "treatments.errors.toothNotRemovable",
  treatment_total_below_settled: "treatments.errors.treatmentTotalBelowSettled",
  treatment_not_planned: "treatments.errors.treatmentNotPlanned",
};

export function translateApiFieldErrors(
  errors: Record<string, string[]> | undefined,
  t: Translate,
): Record<string, string[]> | undefined {
  if (!errors) {
    return undefined;
  }

  return Object.fromEntries(
    Object.entries(errors).map(([field, messages]) => [
      field,
      messages.map((message) => {
        const key = INVOICE_ERROR_CODES[message];
        return key ? t(key, message) : message;
      }),
    ]),
  );
}

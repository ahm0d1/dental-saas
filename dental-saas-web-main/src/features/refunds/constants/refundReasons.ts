import { formatPiasters, parsePiasters } from "@/features/treasury/money";
import { ALL_PAYMENT_METHODS, Invoice, InvoiceRefundState, InvoiceStatus, PaymentMethod, RefundReasonCode, UserRole } from "@/types";
import { hasPermission } from "@/lib/permissions";

/** Keep in sync with App\Enums\RefundReasonCode. Other is always last. */
export const REFUND_REASON_CODES: readonly RefundReasonCode[] = [
  "treatment_cancelled_by_patient",
  "treatment_cancelled_by_clinic",
  "patient_dissatisfied",
  "duplicate_payment",
  "incorrect_payment",
  "other",
] as const;

export const REFUND_REASON_NOTE_MAX = 500;

const CLOSED_STATUSES: InvoiceStatus[] = ["refunded", "cancelled"];

const REFUND_METHOD_ORDER: readonly PaymentMethod[] = ALL_PAYMENT_METHODS;

export interface MethodRefundRoom {
  method: PaymentMethod;
  piasters: number;
  left: string;
}

function toPiasters(value: number | string | null | undefined): number {
  if (typeof value === "string") {
    const parsed = parsePiasters(value.trim());
    return parsed === null ? 0 : Math.max(0, parsed);
  }
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value * 100));
}

/** Paid minus refunded for each method. A method with nothing left is omitted. */
export function refundableByMethod(
  payments: readonly { method: PaymentMethod; amount: number | string | null | undefined }[] | null | undefined,
  refunds: readonly { method: PaymentMethod; amount: number | string | null | undefined }[] | null | undefined,
): MethodRefundRoom[] {
  const totals = new Map<PaymentMethod, number>();

  for (const payment of payments ?? []) {
    totals.set(payment.method, (totals.get(payment.method) ?? 0) + toPiasters(payment.amount));
  }
  for (const refund of refunds ?? []) {
    totals.set(refund.method, (totals.get(refund.method) ?? 0) - toPiasters(refund.amount));
  }

  return REFUND_METHOD_ORDER.filter((method) => (totals.get(method) ?? 0) > 0).map((method) => {
    const piasters = totals.get(method) ?? 0;
    return { method, piasters, left: formatPiasters(piasters) };
  });
}

function nonNegative(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

export function invoiceGrossPaid(
  invoice: Pick<Invoice, "paid_amount" | "payments">
): number {
  if (typeof invoice.paid_amount === "number") {
    return nonNegative(Number(invoice.paid_amount) || 0);
  }

  return nonNegative(
    (invoice.payments || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0)
  );
}

export function invoiceRefundedAmount(
  invoice: Pick<Invoice, "refunded_amount" | "refunds">
): number {
  if (typeof invoice.refunded_amount === "number") {
    return nonNegative(Number(invoice.refunded_amount) || 0);
  }

  return nonNegative(
    (invoice.refunds || []).reduce((sum, refund) => sum + Number(refund.amount || 0), 0)
  );
}

/** Net cash still held on the invoice (total collected after refunds). */
export function invoicePaidAmount(
  invoice: Pick<Invoice, "paid_amount" | "net_paid" | "net_paid_amount" | "refunded_amount" | "payments" | "refunds">
): number {
  const net = invoice.net_paid ?? invoice.net_paid_amount;
  if (typeof net === "number") {
    return nonNegative(Number(net) || 0);
  }

  return nonNegative(invoiceGrossPaid(invoice) - invoiceRefundedAmount(invoice));
}

export function invoiceOutstanding(
  invoice: Pick<Invoice, "remaining_amount">
): number {
  return nonNegative(Number(invoice.remaining_amount) || 0);
}

export function invoiceRefundState(
  invoice: Pick<Invoice, "refund_state" | "paid_amount" | "net_paid" | "net_paid_amount" | "refunded_amount" | "payments" | "refunds">
): InvoiceRefundState {
  if (invoice.refund_state === "none" || invoice.refund_state === "partial" || invoice.refund_state === "full") {
    return invoice.refund_state;
  }

  const refunded = invoiceRefundedAmount(invoice);
  if (refunded <= 0) return "none";
  return invoicePaidAmount(invoice) > 0.001 ? "partial" : "full";
}

export function canRefundInvoice(
  invoice: Pick<Invoice, "status" | "paid_amount" | "net_paid" | "net_paid_amount" | "refunded_amount" | "payments" | "refunds">,
  role?: UserRole | null,
  granted?: Record<string, boolean> | null,
): boolean {
  if (!hasPermission(role, "invoice:refund", granted)) return false;
  if (CLOSED_STATUSES.includes(invoice.status)) return false;
  return invoicePaidAmount(invoice) > 0;
}

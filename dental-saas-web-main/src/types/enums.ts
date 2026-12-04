/**
 * Domain enums matching backend App\Enums precisely (lowercase string values)
 */

export type UserRole = "owner" | "doctor" | "receptionist";

export type AppointmentStatus =
  | "pending_confirmation"
  | "scheduled"
  | "checked_in"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "expired"
  | "no_show";

export type InvoiceStatus = "unpaid" | "partial" | "paid" | "cancelled" | "refunded";

export type RefundType = "partial" | "full";
export type InvoiceRefundState = "none" | "partial" | "full";

/** Keep in sync with App\Enums\RefundReasonCode. */
export type RefundReasonCode =
  | "treatment_cancelled_by_patient"
  | "treatment_cancelled_by_clinic"
  | "patient_dissatisfied"
  | "duplicate_payment"
  | "incorrect_payment"
  | "other";

export type PaymentMethod = "cash" | "card" | "instapay" | "wallet" | "transfer" | "other";

/** Filters, labels, type guards, and reports. Includes legacy "other". */
export const ALL_PAYMENT_METHODS = ["cash", "card", "instapay", "wallet", "transfer", "other"] as const satisfies readonly PaymentMethod[];

/** Forms that create a payment or expense. "other" is not a choice for a new row. */
export const NEW_ENTRY_PAYMENT_METHODS = ["cash", "card", "instapay", "wallet", "transfer"] as const satisfies readonly PaymentMethod[];

export function isPaymentMethod(value: string | null | undefined): value is PaymentMethod {
  return value != null && (ALL_PAYMENT_METHODS as readonly string[]).includes(value);
}

/** New rows omit "other". A payment that is already "other" may keep it. */
export function entryPaymentMethods(current?: PaymentMethod | null): readonly PaymentMethod[] {
  return current === "other" ? ALL_PAYMENT_METHODS : NEW_ENTRY_PAYMENT_METHODS;
}

export type TenantStatus = "active" | "inactive";

export type Gender = "male" | "female";

export type InventoryTransactionType = "in" | "out";

export type ToothCondition =
  | "healthy"
  | "decayed"
  | "filled"
  | "missing"
  | "crown"
  | "root_canal"
  | "needs_extraction"
  | "impacted";

export type ToothTreatmentStatus = "planned" | "in_progress" | "completed";

export type SubscriptionStatus = "trialing" | "active" | "past_due" | "cancelled" | "unpaid";
